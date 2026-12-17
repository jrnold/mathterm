// mathterm's hooks: redraw assistant replies and the person's own prompts with
// their math and typst rendered, tell the model it may write math, and answer
// /mathterm. The only module that touches `$`: it gathers facts about the
// machine and Claude Code (host.ts and settings.ts decide what they mean),
// prepares what the view draws with, and hands it each message.

import { atom, memberOf, read, update, type EngineInterface, type Register, type RenderInput } from 'claude-code'

import { cacheDir, EXTRA_PATH, followsSystem, pruneCommand, themeFrom, toolsCommand, toolsFrom, typstFrom, whyNoPictures, type Machine, type Tools, type TypstStatus } from './host'
import { extractDefinitions, isInside, macroFiles } from './macros'
import { gridFor, type Grid } from './geometry'
import { GUTTER, PROMPT_BACKGROUND, TEXT, type Theme } from './look'
import { needsRender, parse, type Segment } from './markdown/parse'
import { noteText, PROMPT_SECTION } from './prompt'
import { hash } from './render/hash'
import { Limiter } from './render/typst/limit'
import { layoutMessage, type BlockView } from './layout/message'
import { createMathBackend, MathCache } from './render/mathjax/backend'
import type { BlockRenderer } from './render/renderer'
import { createTexBackend, TexCache, withTex } from './render/tex/backend'
import { unsafeDefinition } from './render/tex/safety'
import { createUtfBackend, unicodeMessage, withUnicode, type UtfBackend } from './render/unicode'
import type { MathtermBlockView, MathtermBlockViews } from '../types'
import { createTypstBackend, TypstCache, typstBlocks, type Io } from './render/typst/backend'
import { cliCompiler, type Run } from './render/typst/cli'
import type { TypstStyle } from './render/typst/program'
import { readSettings, type Settings } from './settings'
import { drawMessage, type BlockControls } from './view/message'
import { drawModes } from './view/mode'

// The folder of mathterm.typ, within the plugin.
const LIB = 'hooks/render/typst'
// Personal LaTeX macros (`\newcommand`s), led into every formula; the model never sees them.
const MACROS = '.config/mathterm/macros.tex'

/**
 * What mathterm learns once per load: the machine, its typst, LaTeX and utftex,
 * mathterm.typ's fingerprint, and the project's macro definitions with the files
 * they came from.
 */
type Host = { machine: Machine; typst: TypstStatus; tools: Tools; libraryHash: string; project: { definitions: string[]; files: string[] } }

let host: Promise<Host> | undefined
// `/mathterm source`: every message shown as its source, for reading or copying.
// Session state, so a reload of mathterm (a change of settings) keeps it, and
// every message that read it is drawn again when it changes.
const showingSource = atom({ plugin: 'mathterm', key: 'showingSource' } as const, false)
// A message's blocks' own views, one member per message: session state too,
// so a block keeps its zoom, or its source shown, through a reload and a resize.
const blocks = atom({ plugin: 'mathterm', key: 'blocks' } as const, {})
const UNSET: MathtermBlockView = { zoom: 1, source: false }
// The least and most a block's own zoom may make it, against typstScale.
const ZOOM_RANGE = [0.25, 4] as const
const mathCache = new MathCache()
const typstCache = new TypstCache()
const texCache = new TexCache()
// utftex's drawings, kept for the load.
let utf: UtfBackend | undefined
// Typst processes at once, across every draw: a reply full of blocks queues rather than floods.
const typstSlots = new Limiter(4)

// `promise`, forgotten through `forget` should it fail, so the next draw asks
// again rather than every draw failing until a reload.
function retried<T>(promise: Promise<T>, forget: () => void) {
  promise.catch(forget)
  return promise
}

// Every promise of `named` awaited at once, each answer under its name.
async function allOf<T extends Record<string, Promise<unknown>>>(named: T): Promise<{ [K in keyof T]: Awaited<T[K]> }> {
  const entries = await Promise.all(Object.entries(named).map(async ([name, promise]) => [name, await promise] as const))
  return Object.fromEntries(entries) as { [K in keyof T]: Awaited<T[K]> }
}

// What a command printed, trimmed; undefined where it would not run.
const output = (run: Promise<{ stdout: string }>) =>
  run.then(
    result => result.stdout.trim(),
    () => undefined,
  )

// Where `path` really is, links resolved, or undefined when it is not there.
const realPath = ($: EngineInterface, path: string) =>
  $.fs.stat(path, { resolve: true }).then(
    stat => stat.realPath,
    () => undefined,
  )

// The project's macro definitions: every file of `names` found in `folders`,
// nearest first, and only where the file really is inside them.
async function projectMacros($: EngineInterface, folders: string[], names: string[]) {
  const roots = (await Promise.all(folders.map(folder => realPath($, folder)))).filter((root): root is string => root !== undefined)
  const read = async (path: string) => {
    const real = await realPath($, path)
    return real !== undefined && isInside(real, roots) ? $.fs.read(path).catch(() => undefined) : undefined
  }
  const found = await Promise.all(macroFiles(folders, names).map(async path => ({ path, text: await read(path) })))
  const files = found.filter((file): file is { path: string; text: string } => typeof file.text === 'string')
  // Farthest first, so the nearest file's definition is the last, and the one that holds.
  return { definitions: [...files].reverse().flatMap(file => extractDefinitions(file.text!)), files: files.map(file => file.path) }
}

async function learnHost($: EngineInterface, settings: Settings): Promise<Host> {
  const { home, os, typst, tools, libraryHash, ...env } = await allOf({
    home: $.env.get('HOME'),
    XDG_CACHE_HOME: $.env.get('XDG_CACHE_HOME'),
    TERM: $.env.get('TERM'),
    TERM_PROGRAM: $.env.get('TERM_PROGRAM'),
    KITTY_WINDOW_ID: $.env.get('KITTY_WINDOW_ID'),
    TMUX: $.env.get('TMUX'),
    os: output($.process.run(['uname', '-s'])),
    typst: output($.process.run(['typst', '--version'])),
    tools: output($.process.run(toolsCommand(settings.texFallback ? settings.texPackages : []))),
    libraryHash: $.fs.read(`${$.plugin.root}/${LIB}/mathterm.typ`).then(hash),
  })
  const machine: Machine = { home: home ?? '', os: os ?? '', env }
  await $.process.run(['mkdir', '-p', cacheDir(machine)])
  // Before any draw: pruning alongside one could remove a picture it just found.
  await $.process.run(pruneCommand(cacheDir(machine)))
  const found = toolsFrom(tools)
  const project = await projectMacros($, found.folders, settings.projectMacros)
  return { machine, typst: typstFrom(typst), tools: found, libraryHash, project }
}

function hostOf($: EngineInterface, settings: Settings) {
  host ??= retried(learnHost($, settings), () => (host = undefined))
  return host
}

// utftex, where it is installed and the person has not turned it off.
function utfOf($: EngineInterface, known: Host, settings: Settings): UtfBackend | undefined {
  if (!settings.unicode || !known.tools.utftex) return undefined
  utf ??= createUtfBackend(tex =>
    $.process.run(['/bin/sh', '-c', `PATH="$PATH:${EXTRA_PATH}"; exec utftex`], { stdin: tex, timeoutMs: 5_000 }),
  )
  return utf
}

// Display math MathJax cannot set, by the LaTeX installed, where there is one and the person wants it.
function texRenderer($: EngineInterface, known: Host, first: BlockRenderer, grid: Grid, color: string, macros: string, settings: Settings): BlockRenderer {
  const { tex } = known.tools
  if (!settings.texFallback || !tex) return first
  // Every definition, the person's then the project's, that may go to LaTeX.
  const definitions = [...extractDefinitions(macros), ...known.project.definitions].filter(definition => !unsafeDefinition(definition))
  const backend = createTexBackend({
    run: (argv, stdin, env) =>
      $.process.run(argv, { stdin, env, timeoutMs: 30_000 }).catch(() => ({ exitCode: 124, stdout: '', stderr: 'timed out' })),
    readBase64: async path => (await $.fs.read(path, { as: 'bytes' })).base64,
    cache: texCache,
    cacheDir: cacheDir(known.machine),
    grid,
    document: { packages: settings.texPackages.filter(name => tex.packages.includes(name)), definitions, color },
  })
  return withTex(first, backend, () => $.ui.invalidate('ui.render'))
}

// The system's appearance, asked as it is now. Draws at once share one ask.
// Off macOS there is no system appearance to ask; dark is the terminal norm.
let asking: Promise<boolean> | undefined
function systemIsDark($: EngineInterface, machine: Machine): Promise<boolean> {
  if (machine.os !== 'Darwin') return Promise.resolve(true)
  asking ??= output($.process.run(['defaults', 'read', '-g', 'AppleInterfaceStyle']))
    .then(appearance => appearance === 'Dark')
    .finally(() => (asking = undefined))
  return asking
}

// Claude Code's theme, light or dark, as it is now: read on every draw, with
// the system's appearance where the theme follows it (`auto`), so a change of
// either is in the next one, and mathterm needs no hook on the setting itself.
async function themeOf($: EngineInterface, known: Host): Promise<Theme> {
  const rows = await $.config.list()
  const setting = rows.find(row => row.key === 'theme')?.value
  return themeFrom(setting, followsSystem(setting) && (await systemIsDark($, known.machine)))
}

function files($: EngineInterface): Io {
  return {
    exists: path => $.fs.exists(path),
    readBase64: async path => (await $.fs.read(path, { as: 'bytes' })).base64,
    rename: async (from, to) => void (await $.process.run(['mv', '-f', from, to])),
  }
}

// Typst blocks: drawn by the typst installed, or, where mathterm cannot use
// it, not rendered, saying what it needs.
function typstRenderer($: EngineInterface, known: Host, style: TypstStyle, settings: Settings): BlockRenderer {
  if ('unavailable' in known.typst) {
    const failure = { error: known.typst.unavailable, skipped: true } as const
    return async () => failure
  }
  const { version } = known.typst
  const run: Run = (argv, stdin) => $.process.run(argv, { stdin, timeoutMs: 20_000 })
  const backend = createTypstBackend({
    io: files($),
    compiler: cliCompiler({ run, limiter: typstSlots, libDir: `${$.plugin.root}/${LIB}`, version, libraryHash: known.libraryHash }),
    cache: typstCache,
    cacheDir: cacheDir(known.machine),
    style,
    allowPackages: settings.typstPackages,
  })
  return typstBlocks(backend, settings.typstMaxWidth, () => $.ui.invalidate('ui.render'))
}

// Every display block's view, by its segment's index, from the message's own.
async function blockViews(segments: Segment[], own: MathtermBlockViews) {
  const views = new Map<number, BlockView>()
  await Promise.all(
    segments.map(async (segment, i) => {
      if (segment.kind !== 'block') return
      const key = await hash(`${segment.renderer}\n${segment.body}`)
      views.set(i, { key, ...(own[key] ?? UNSET) })
    }),
  )
  return views
}

// `view` changed by `change`, the rest of the message's views as they were.
const changed = (own: MathtermBlockViews, key: string, change: (view: MathtermBlockView) => MathtermBlockView) => ({ ...own, [key]: change(own[key] ?? UNSET) })

// What a block's controls do, in the message `e` draws. A change to the
// message's views draws it again, its read having subscribed the drawing.
function blockControls($: EngineInterface, e: RenderInput<'AssistantMessage' | 'UserMessage', 'terminal'>): BlockControls {
  return {
    zoom: (key, by) =>
      void update($, memberOf(blocks, e), own =>
        changed(own, key, view => ({ ...view, zoom: by === 0 ? 1 : Math.min(ZOOM_RANGE[1], Math.max(ZOOM_RANGE[0], view.zoom * by)) })),
      ),
    toggleSource: key => void update($, memberOf(blocks, e), own => changed(own, key, view => ({ ...view, source: !view.source }))),
    copy: (text, press) =>
      void $.ui.copy({ text, surface: press.surface }).then(({ isCopied }) => $.ui.toast(isCopied ? 'copied the block\'s source' : 'could not copy it here')),
  }
}

/**
 * A message drawn, or undefined where mathterm leaves it to the engine: nothing
 * in it to render, no pictures here, or sources asked for. A prompt is
 * painted as Claude Code paints its row, with a column of padding either side.
 */
async function draw($: EngineInterface, e: RenderInput<'AssistantMessage' | 'UserMessage', 'terminal'>, settings: Settings, isPrompt: boolean) {
  const segments = parse(e.props.text)
  if (!needsRender(segments)) return undefined
  if (await read($, showingSource)) return undefined
  const known = await hostOf($, settings)
  if (whyNoPictures(settings.images, known.machine)) return undefined

  const current = await themeOf($, known)
  const grid = gridFor(settings.font, settings.pixelDensity)
  const personal = await $.fs.read(`${known.machine.home}/${MACROS}`).catch(() => '')
  // The person's macros, then the project's: a project's notation holds in it.
  const macros = [personal, ...known.project.definitions].join('\n')
  const color = settings.mathColor ?? TEXT[current]
  const math = createMathBackend(mathCache, { grid, color, inlineSize: settings.inlineSize, macros })
  const tex = texRenderer($, known, math.block, grid, color, personal, settings)
  const utfHere = utfOf($, known, settings)
  const mathBlocks = utfHere ? withUnicode(tex, utfHere, () => $.ui.invalidate('ui.render')) : tex
  const typst = typstRenderer($, known, { grid, color: settings.typstColor ?? TEXT[current], scale: settings.typstScale }, settings)
  const columns = (e.viewport?.columns ?? 100) - GUTTER - (isPrompt ? 2 : 0)
  const views = segments.some(segment => segment.kind === 'block') ? await blockViews(segments, await read($, memberOf(blocks, e))) : undefined
  const laid = await layoutMessage({ inline: math, blocks: { math: mathBlocks, typst } }, segments, { grid, fit: settings.fit, columns }, views)
  return drawMessage($.ui.resolve(e), laid, isPrompt ? PROMPT_BACKGROUND[current] : undefined, blockControls($, e))
}

/**
 * A reply as text, its math in Unicode, where mathterm draws no pictures here
 * and utftex can: `e` with its text rewritten, or `e` as it was.
 */
async function asUnicode($: EngineInterface, e: RenderInput<'AssistantMessage', 'terminal'>, settings: Settings) {
  if (!settings.unicode) return e
  const segments = parse(e.props.text)
  if (!needsRender(segments) || (await read($, showingSource))) return e
  const known = await hostOf($, settings)
  const here = utfOf($, known, settings)
  if (!here || !whyNoPictures(settings.images, known.machine)) return e
  const text = unicodeMessage(segments, here, () => $.ui.invalidate('ui.render'))
  return text === undefined ? e : { ...e, props: { ...e.props, text } }
}

// What `/mathterm` reports: what mathterm draws with here.
function status(settings: Settings, known: Host, sources: boolean) {
  const { typst, tools, project } = known
  const why = whyNoPictures(settings.images, known.machine)
  const tex = !settings.texFallback ? 'off' : tools.tex ? `latex + dvipng, with ${settings.texPackages.filter(p => tools.tex!.packages.includes(p)).join(', ') || 'no packages'}` : 'off, latex and dvipng are not installed'
  const unicode = !settings.unicode ? 'off' : tools.utftex ? `utftex, ${why ? 'for every formula here' : 'for formulas that fail'}` : 'off, utftex is not installed'
  const macros = project.files.length ? `${project.definitions.length} definitions from ${project.files.join(', ')}` : `none found (${settings.projectMacros.join(', ') || 'no files set'})`
  return [
    why ? `not drawing here: ${why}` : 'drawing pictures in this terminal',
    '  LaTeX math: MathJax, built in',
    `  display math MathJax cannot set: ${tex}`,
    `  Unicode math: ${unicode}`,
    `  project macros: ${macros}`,
    `  typst blocks: ${'version' in typst ? `typst ${typst.version}${settings.typstPackages ? '' : ', packages off'}` : `off, ${typst.unavailable}`}`,
    `  showing: ${sources ? 'sources; /mathterm source renders again' : 'rendered; /mathterm source shows sources'}`,
  ].join('\n')
}

export const register: Register = (on, options) => {
  const settings = readSettings(options)

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    return (await draw($, e, settings, false)) ?? next(await asUnicode($, e, settings))
  })

  // The person's own prompts, typed in the composer.
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.origin.kind !== 'composer') return next(e)
    return (await draw($, e, settings, true)) ?? next(e)
  })

  // Tell the model it may write math, and typst blocks where typst can draw them.
  // An eval run (`claude plugin eval`) is headless, with no terminal to draw
  // on, so the note it tests is asked for with EVAL_MATHTERM_NOTE=1.
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    if (!settings.promptNote) return composed
    const forEval = (await $.env.get('EVAL_MATHTERM_NOTE')) === '1'
    if (!forEval && !e.surfaces.includes('terminal')) return composed
    const known = await hostOf($, settings)
    if (!forEval && whyNoPictures(settings.images, known.machine)) return composed
    const typst = 'version' in known.typst
    const note = noteText({ typst, packages: settings.typstPackages, theme: await themeOf($, known) })
    const section = { id: PROMPT_SECTION, text: note, scope: 'session' as const }
    return { sections: [...composed.sections, section] }
  })

  // mathterm's label among the footer's mode labels, where it draws: which way
  // messages are shown, and a click to switch them.
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || whyNoPictures(settings.images, (await hostOf($, settings)).machine)) return next(e)
    const sources = await read($, showingSource)
    return drawModes($.ui.resolve(e), await next(e), e.props.modes.length > 0, sources, () => void update($, showingSource, shown => !shown))
  })

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'mathterm', description: 'What mathterm draws with; `source` shows sources instead', argumentHint: '[source]', immediate: true })
    return next(e)
  })

  on('command.run', { command: 'mathterm' }, async ($, e) => {
    if (e.args.trim().toLowerCase() === 'source') {
      const why = whyNoPictures(settings.images, (await hostOf($, settings)).machine)
      if (why) return { text: `nothing to switch: mathterm is not drawing here (${why}), so every message shows as Claude Code draws it` }
      const sources = await update($, showingSource, shown => !shown)
      return { text: sources ? 'showing sources; /mathterm source renders again' : 'rendering again' }
    }
    return { text: status(settings, await hostOf($, settings), await read($, showingSource)) }
  })
}
