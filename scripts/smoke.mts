// Runs both backends for real, with the inputs mathterm produces: MathJax on
// LaTeX (inline, display, an error), its drawing and rasteriser against
// resvg as a reference over a corpus of formulas, and the typst command line
// on typst blocks. `claude plugin test` runs no processes, so this is where
// typst and mathterm.typ meet. Exits non-zero on any failure.
//
//   npm run smoke

import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Resvg } from '@resvg/resvg-js'

import { DEFAULT_FIT, fitInline } from '../plugin/hooks/layout/fit.ts'
import { FONTS, gridFor, typstPxPerColumn, type Ink } from '../plugin/hooks/geometry.ts'
import { EXTRA_PATH, toolsCommand, toolsFrom } from '../plugin/hooks/host.ts'
import { parse } from '../plugin/hooks/markdown/parse.ts'
import { hash } from '../plugin/hooks/render/hash.ts'
import { Limiter } from '../plugin/hooks/render/typst/limit.ts'
import { withHtmlColors } from '../plugin/hooks/render/color.ts'
import { createMathBackend, MathCache } from '../plugin/hooks/render/mathjax/backend.ts'
import { accented } from '../plugin/hooks/render/mathjax/accents.ts'
import { CORPUS } from '../plugin/hooks/render/mathjax/corpus.ts'
import { drawingOf } from '../plugin/hooks/render/mathjax/drawing.ts'
import { rasterize } from '../plugin/hooks/render/mathjax/raster.ts'
import { createTex, stylesheet, type SvgNode } from '../plugin/hooks/render/mathjax/vendor/mathjax-entry.js'
import { decodePng, pngSize } from '../plugin/hooks/render/png.ts'
import { isFailure } from '../plugin/hooks/render/result.ts'
import { createTexBackend, TexCache } from '../plugin/hooks/render/tex/backend.ts'
import { TEX_PACKAGES } from '../plugin/hooks/render/tex/document.ts'
import { createUtfBackend, unicodeMessage } from '../plugin/hooks/render/unicode.ts'
import { readSettings } from '../plugin/hooks/settings.ts'
import { createTypstBackend, TypstCache } from '../plugin/hooks/render/typst/backend.ts'
import { cliCompiler } from '../plugin/hooks/render/typst/cli.ts'

const lib = new URL('../plugin/hooks/render/typst', import.meta.url).pathname
const grid = gridFor(FONTS['JetBrains Mono'])

let failures = 0
function check(name: string, result: object, expectFailure = false) {
  const failed = isFailure(result) !== expectFailure
  if (failed) failures++
  const shown = isFailure(result) ? result : { ...result, picture: undefined }
  console.log(`${failed ? 'FAIL' : 'ok  '} ${name.padEnd(42)} ${JSON.stringify(shown).slice(0, 110)}`)
}

// MathJax, in this process as in the hooks module.
const math = createMathBackend(new MathCache(), { grid, color: 'b3bd5a', inlineSize: 1.2, macros: '\\newcommand{\\R}{\\mathbb{R}}' })
for (const tex of ['x', 'x_i^2', '\\frac{a}{b}', '\\R^n', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}']) {
  const ink = await math.ink(tex)
  check(`mathjax ink ${tex}`, ink)
  if (isFailure(ink)) continue
  const { placement } = fitInline(ink as Ink, grid, 80, DEFAULT_FIT)
  check(`mathjax inline ${tex}`, await math.picture(tex, placement))
}
check('mathjax display', (await math.block('\\int_0^1 x^2 \\, dx = \\frac{1}{3}', 80))!)
check('mathjax error is reported', await math.ink('\\frac{a}{'), true)

// Drawing and rasteriser against resvg, on the same MathJax SVG at the same
// size, pixel for pixel over the viewBox. MathJax's stylesheet goes in with
// the SVG, as a page would carry it, so resvg draws the table rules as a
// browser does. Backgrounds come out of the reference, as mathterm leaves them
// out. resvg shades by 4x4 supersampling, in 16 steps of coverage, so every
// edge pixel may differ by up to 8, and a small formula is mostly edges: the
// mean stays low but not near 0. A real fault (a shifted edge, a lost curve,
// a filled hole) differs by far more than 64, over many pixels.
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const serialize = (n: SvgNode): string =>
  'data-bgcolor' in n.attrs
    ? ''
    : `<${n.tag}${Object.entries(n.attrs).map(([k, v]) => ` ${k}="${escape(v)}"`).join('')}>${n.text ? escape(n.text) : ''}${n.children.map(serialize).join('')}</${n.tag}>`

const tex = createTex('')
const css = stylesheet()
for (const source of CORPUS) {
  for (const pxPerEm of [57, 20]) {
    const svg = tex.convert(accented(source), true) as SvgNode
    const drawing = drawingOf(svg)
    const ours = isFailure(drawing) ? drawing : rasterize(drawing, pxPerEm, [0, 0, 0])
    const name = `raster vs resvg ${pxPerEm}px ${source}`.slice(0, 42).padEnd(42)
    if (isFailure(ours)) {
      failures++
      console.log(`FAIL ${name} ${ours.error}`)
      continue
    }
    // resvg rounds a canvas to whole pixels and scales the drawing to fit:
    // widen the viewBox to a whole number of pixels instead, so nothing scales.
    const [minX = 0, minY = 0, w = 0, h = 0] = svg.attrs.viewBox!.split(/\s+/).map(Number)
    const k = pxPerEm / 1000
    const [pw, ph] = [Math.ceil(w * k), Math.ceil(h * k)]
    const viewBox = `${minX} ${minY} ${pw / k} ${ph / k}`
    const root = { ...svg, attrs: { ...svg.attrs, viewBox, width: String(pw), height: String(ph), color: '#000', style: '' } }
    const markup = serialize(root).replace(/^(<svg[^>]*>)/, `$1<style>${css}</style>`)
    const reference = new Resvg(markup, { fitTo: { mode: 'original' }, font: { loadSystemFonts: false } }).render()
    const { width: refWidth, height: refHeight, pixels: refPixels } = reference
    let [worst, total, differing] = [0, 0, 0]
    for (let y = 0; y < refHeight; y++)
      for (let x = 0; x < refWidth; x++) {
        const mine = ours.rgba[((y + ours.origin.y) * ours.width + x + ours.origin.x) * 4 + 3]!
        const theirs = refPixels[(y * refWidth + x) * 4 + 3]!
        const d = Math.abs(mine - theirs)
        worst = Math.max(worst, d)
        total += d
        if (d > 64) differing++
      }
    const mean = total / (refWidth * refHeight)
    const agrees = mean < 6 && differing / (refWidth * refHeight) < 0.002
    if (!agrees) failures++
    console.log(`${agrees ? 'ok  ' : 'FAIL'} ${name} mean |Δα| ${mean.toFixed(2)}, worst ${worst}, ${differing} of ${refWidth * refHeight} px off by >64`)
  }
}

// Per-term colour (\color, \textcolor, HTML model) against resvg in RGBA.
const texColored = createTex(accented(withHtmlColors('\\definecolor{ct-blue}{HTML}{0072B2}')))
const defaultInk: readonly [number, number, number] = [0xb3, 0xbd, 0x5a]
for (const source of [
  '\\textcolor{red}{a} + b',
  '\\color[HTML]{0072B2} x^2 + \\textcolor[HTML]{D55E00}{y^2}',
  '\\color{ct-blue} \\alpha + \\beta',
]) {
  const pxPerEm = 40
  const svg = texColored.convert(accented(withHtmlColors(source)), true) as SvgNode
  const drawing = drawingOf(svg)
  const ours = isFailure(drawing) ? drawing : rasterize(drawing, pxPerEm, defaultInk)
  const name = `color vs resvg ${pxPerEm}px ${source}`.slice(0, 42).padEnd(42)
  if (isFailure(ours)) {
    failures++
    console.log(`FAIL ${name} ${ours.error}`)
    continue
  }
  const [minX = 0, minY = 0, w = 0, h = 0] = svg.attrs.viewBox!.split(/\s+/).map(Number)
  const k = pxPerEm / 1000
  const [pw, ph] = [Math.ceil(w * k), Math.ceil(h * k)]
  const viewBox = `${minX} ${minY} ${pw / k} ${ph / k}`
  const root = { ...svg, attrs: { ...svg.attrs, viewBox, width: String(pw), height: String(ph), color: '#b3bd5a', style: '' } }
  const markup = serialize(root).replace(/^(<svg[^>]*>)/, `$1<style>${css}</style>`)
  const reference = new Resvg(markup, { fitTo: { mode: 'original' }, font: { loadSystemFonts: false } }).render()
  const { width: refWidth, height: refHeight, pixels: refPixels } = reference
  let [worst, total, differing, opaque, worstRgb, badColor] = [0, 0, 0, 0, 0, 0]
  for (let y = 0; y < refHeight; y++)
    for (let x = 0; x < refWidth; x++) {
      const mAt = ((y + ours.origin.y) * ours.width + x + ours.origin.x) * 4
      const tAt = (y * refWidth + x) * 4
      const mineA = ours.rgba[mAt + 3]!
      const theirsA = refPixels[tAt + 3]!
      const d = Math.abs(mineA - theirsA)
      worst = Math.max(worst, d)
      total += d
      if (d > 64) differing++
      if (mineA >= 200 && theirsA >= 200) {
        opaque++
        // resvg's pixels buffer is premultiplied RGBA; ours is straight RGBA.
        const unpremultiply = (c: number) => Math.round((refPixels[tAt + c]! * 255) / theirsA)
        const dc = Math.max(
          Math.abs(ours.rgba[mAt]! - unpremultiply(0)),
          Math.abs(ours.rgba[mAt + 1]! - unpremultiply(1)),
          Math.abs(ours.rgba[mAt + 2]! - unpremultiply(2)),
        )
        worstRgb = Math.max(worstRgb, dc)
        if (dc > 4) badColor++
      }
    }
  const mean = total / (refWidth * refHeight)
  const agrees = mean < 6 && differing / (refWidth * refHeight) < 0.002 && opaque > 0 && badColor === 0
  if (!agrees) failures++
  console.log(`${agrees ? 'ok  ' : 'FAIL'} ${name} mean |Δα| ${mean.toFixed(2)}, worstRGB ${worstRgb}, ${badColor}/${opaque} px >4`)
}

// The manifest's defaults, which Claude Code fills in, read as the code's own
// fallbacks for a value left unset; colours differ by design (unset follows
// the text).
const manifest = JSON.parse(readFileSync(new URL('../plugin/.claude-plugin/plugin.json', import.meta.url), 'utf8'))
const defaults = Object.fromEntries(Object.entries(manifest.userConfig as Record<string, { default?: unknown }>).map(([key, option]) => [key, option.default]))
const uncoloured = (options: Record<string, unknown>) => ({ ...readSettings(options as never), mathColor: undefined, typstColor: undefined })
const [fromManifest, fromCode] = [uncoloured(defaults), uncoloured({})]
const agree = JSON.stringify(fromManifest) === JSON.stringify(fromCode)
if (!agree) failures++
console.log(`${agree ? 'ok  ' : 'FAIL'} ${'manifest defaults are the code\'s'.padEnd(42)} ${agree ? '' : JSON.stringify({ fromManifest, fromCode })}`)

// Typst blocks, through the typst command line.
const version = /typst (\S+)/.exec(spawnSync('typst', ['--version'], { encoding: 'utf8' }).stdout ?? '')?.[1]
if (!version) {
  console.log('skip typst blocks: typst not found')
} else {
  const libraryHash = await hash(readFileSync(join(lib, 'mathterm.typ'), 'utf8'))
  // The backend at a scale: 1 sets a block's text at the terminal's size.
  const typstAt = (scale: number) => createTypstBackend({
    io: {
      exists: async path => existsSync(path),
      readBase64: async path => readFileSync(path).toString('base64'),
      rename: async (from, to) => renameSync(from, to),
    },
    compiler: cliCompiler({
      run: async (argv, stdin) => {
        const result = spawnSync(argv[0]!, argv.slice(1), { input: stdin, encoding: 'utf8' })
        return { exitCode: result.status ?? 1, stdout: result.stdout, stderr: result.stderr }
      },
      limiter: new Limiter(4),
      libDir: lib,
      version,
      libraryHash,
    }),
    cache: new TypstCache(),
    // A fresh folder: every run happens, none is served from an earlier one.
    cacheDir: mkdtempSync(join(tmpdir(), 'mathterm-smoke-')),
    style: { grid, color: 'e6e6e6', scale },
    allowPackages: true,
  })
  const typst = typstAt(1)
  check('typst figure', await typst.render({ typst: '$ sum_(k=1)^n k $', maxColumns: 80 }))
  check('typst prose', await typst.render({ typst: 'A paragraph long enough to wrap. '.repeat(8), maxColumns: 40 }))
  check('typst block with its own page rule', await typst.render({ typst: '#set page(width: auto, margin: 8pt)\n$ a^2 + b^2 = c^2 $', maxColumns: 80 }))
  // Content that stretches to its width (a 1fr column) measures tall without one: it must not come out tall.
  const stretchy = await typst.render({ typst: '#table(columns: (auto, 1fr), [Area], [A finding long enough to wrap if its column had no width], [Parser], [fixed])', maxColumns: 120 })
  check('typst stretchy table is sized at its width', isFailure(stretchy) || stretchy.rows > 4 ? { error: `rows ${'rows' in stretchy ? stretchy.rows : '?'}` } : stretchy)
  // Blocks like the ones Claude writes, each at a narrow and a wide width:
  // drawn, on whole cells, and no taller than their content needs. Those
  // that import a package run with --packages, as typst downloads them.
  const corpus: { name: string; typst: string; packages?: true }[] = [
    { name: 'long prose', typst: 'A paragraph that goes on long enough to wrap at any width a terminal has. '.repeat(6) },
    { name: 'headings, a list and math', typst: '= Title\nSome text with $x^2$.\n- one\n- two, $integral_0^1 x dif x$\n$ sum_(k=1)^n k = n(n+1)/2 $' },
    { name: 'a table with a 1fr column', typst: '#table(columns: (auto, 1fr, auto), [*A*], [*Finding*], [*B*], [x], [A finding that wraps when its column is narrow enough to make it], [y])' },
    { name: 'two columns in a grid', typst: '#grid(columns: (1fr, 1fr), gutter: 12pt, [== Left\n' + 'Words on the left. '.repeat(8) + '], [== Right\n$ e^(i pi) + 1 = 0 $])' },
    { name: 'filled boxes and a note', typst: '#block(width: 100%, inset: 8pt, radius: 4pt, fill: rgb("#b3bd5a").transparentize(85%))[*Note* a filled box.] #box(inset: 4pt, fill: blue)[pill]' },
    { name: 'a fletcher diagram', packages: true, typst: '#import "@preview/fletcher:0.5.8" as fletcher: diagram, node, edge\n#diagram(node((0, 0), $A$), edge("->", bend: 20deg), node((1, 0), $B$), node((0, 1), [box], stroke: 0.5pt))' },
    { name: 'a cetz canvas', packages: true, typst: '#import "@preview/cetz:0.4.2"\n#cetz.canvas({ import cetz.draw: *; set-style(stroke: white); line((0, 0), (3, 1)); circle((4, 0.5), radius: 0.5) })' },
  ]
  const withPackages = process.argv.includes('--packages')
  const pixelsPerRow = (typstPxPerColumn(grid) * grid.cellHeight) / grid.cellWidth
  const whole = (pixels: number, perCell: number) => Math.abs(pixels / perCell - Math.round(pixels / perCell)) < 0.02
  for (const block of corpus) {
    if (block.packages && !withPackages) {
      console.log(`skip ${`typst ${block.name}`.padEnd(42)} (imports a package: run with --packages)`)
      continue
    }
    for (const maxColumns of [40, 120]) {
      const drawn = await typst.render({ typst: block.typst, maxColumns })
      const name = `typst ${block.name} at ${maxColumns}`
      if (isFailure(drawn) || !('file' in drawn.picture)) {
        check(name, isFailure(drawn) ? drawn : { error: 'not a file' })
        continue
      }
      const { width, height } = pngSize(readFileSync(drawn.picture.file).toString('base64'))
      const onCells = whole(width, typstPxPerColumn(grid)) && whole(height, pixelsPerRow)
      check(name, onCells && drawn.columns <= maxColumns && drawn.rows < 60 ? drawn : { error: `${width} x ${height} px, ${drawn.columns} x ${drawn.rows} cells` })
    }
  }
  // Drawn twice as large: twice the cells, at the same pixels per cell.
  const figure = '$ sum_(k=1)^n k = n(n+1)/2 $'
  const [single, double] = [await typst.render({ typst: figure, maxColumns: 80 }), await typstAt(2).render({ typst: figure, maxColumns: 80 })]
  const doubled = !isFailure(single) && !isFailure(double) && Math.abs(double.columns - 2 * single.columns) <= 2 && Math.abs(double.rows - 2 * single.rows) <= 2
  check('typst figure at scale 2 is twice the cells', doubled ? double : { error: `${JSON.stringify(single)} then ${JSON.stringify(double)}` })
  // A figure of fixed size wider than the layout width: drawn at its own
  // width up to the terminal's, shrunk to fit past it, never cut off.
  const wide = '#rect(width: 60em, height: 3em)[wide]'
  const pastLayout = await typst.render({ typst: wide, maxColumns: 40, fitColumns: 200 })
  check('typst wide figure grows past the layout width', !isFailure(pastLayout) && pastLayout.columns > 40 && pastLayout.columns <= 200 ? pastLayout : { error: JSON.stringify(pastLayout) })
  const shrunk = await typst.render({ typst: wide, maxColumns: 40, fitColumns: 60 })
  check('typst figure wider than the terminal shrinks to fit it', !isFailure(shrunk) && shrunk.columns <= 60 && shrunk.columns >= 55 ? shrunk : { error: JSON.stringify(shrunk) })
  check('typst syntax error is reported', await typst.render({ typst: '#let x = (', maxColumns: 40 }), true)
}

// Probe host tools for LaTeX fallback and Unicode math.
const toolsCmd = toolsCommand(TEX_PACKAGES)
const toolsOut = spawnSync(toolsCmd[0]!, toolsCmd.slice(1), { encoding: 'utf8' })
const tools = toolsFrom(toolsOut.stdout)

// LaTeX fallback (latex + dvipng).
if (!tools.tex) {
  console.log('skip latex fallback: latex or dvipng not found')
} else {
  const texBackend = createTexBackend({
    run: async (argv, stdin, env) => {
      const result = spawnSync(argv[0]!, argv.slice(1), { input: stdin, encoding: 'utf8', env: { ...process.env, ...env } })
      return { exitCode: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
    },
    readBase64: async path => readFileSync(path).toString('base64'),
    cache: new TexCache(),
    cacheDir: mkdtempSync(join(tmpdir(), 'mathterm-tex-smoke-')),
    grid,
    document: { packages: tools.tex.packages, definitions: ['\\newcommand{\\Expect}{\\mathbb{E}}'], color: 'b3bd5a' },
  })
  const macroResult = await texBackend.render('\\Expect[X^2] = \\int_0^1 x^2 \\, dx', 80)
  const macroOk =
    !isFailure(macroResult) &&
    'png' in macroResult.picture &&
    decodePng(Uint8Array.from(Buffer.from(macroResult.picture.png, 'base64'))).rgba.some((_, i, arr) => i % 4 === 3 && arr[i]! > 0)
  check('latex fallback custom macro', macroOk ? macroResult : isFailure(macroResult) ? macroResult : { error: 'empty png' })
  if (tools.tex.packages.includes('physics')) {
    check('latex fallback physics', await texBackend.render('\\dv{f}{x} + \\bra{\\psi}\\ket{\\phi}', 80))
  }
  if (tools.tex.packages.includes('siunitx')) {
    check('latex fallback siunitx', await texBackend.render('g = \\SI{9.81}{m/s^2}', 80))
  }
  check('latex fallback undefined command', await texBackend.render('\\definitelyundefinedcmd{x}', 80), true)
  const refused = await texBackend.render('\\input{/etc/passwd}', 80)
  check('latex fallback refuses unsafe command', isFailure(refused) && refused.skipped ? refused : { ok: true }, true)
}

// Unicode math (utftex).
if (!tools.utftex) {
  console.log('skip unicode math: utftex not found')
} else {
  const utf = createUtfBackend(async input => {
    const result = spawnSync('/bin/sh', ['-c', `PATH="$PATH:${EXTRA_PATH}"; exec utftex`], { input, encoding: 'utf8' })
    return { exitCode: result.status ?? 1, stdout: result.stdout ?? '' }
  })
  const inlineUtf = await utf.render('x^2 + \\alpha')
  check('utftex inline formula', inlineUtf && !inlineUtf.includes('\n') && (inlineUtf.includes('²') || inlineUtf.includes('α')) ? { drawing: inlineUtf } : { error: `unexpected: ${inlineUtf}` })
  const fracUtf = await utf.render('\\frac{a}{b}')
  check('utftex display fraction', fracUtf && fracUtf.includes('\n') && fracUtf.includes('a') && fracUtf.includes('b') ? { drawing: fracUtf } : { error: `unexpected: ${fracUtf}` })
  const msg = unicodeMessage(parse('Let $x^2 + \\alpha$ be.\n\n$$\\frac{a}{b}$$'), utf)
  check('utftex message rewrite', msg && msg.includes('```text\n') && msg.includes(inlineUtf!) ? { length: msg.length } : { error: `unexpected: ${msg}` })
}

console.log(failures ? `\n${failures} failed` : '\nall backends work')
process.exit(failures ? 1 : 0)
