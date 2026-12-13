// Math as Unicode text, drawn by utftex (libtexprintf), for where a picture
// cannot go: a terminal without images, where the whole message is written
// out again with its formulas as text; and a formula neither MathJax nor
// LaTeX could set, shown as a drawing rather than its bare source. utftex is
// the one installed, run as a process: mathterm bundles none of it.

import type { Segment } from '../markdown/parse'
import type { BlockRenderer } from './renderer'
import { isFailure, type RenderFailure } from './result'
import { Limiter } from './typst/limit'

/** What utftex settled to for a formula: its Unicode lines, or undefined where it could not set it. */
export type UtfSettled = { drawing: string | undefined }

/** utftex in a process of its own: what has already settled, if anything, or a bounded run. */
export type UtfBackend = {
  ready(tex: string): UtfSettled | undefined
  render(tex: string): Promise<string | undefined>
}

/** A failure with the formula drawn in Unicode, to show in its source's place. */
export type DrawnFailure = RenderFailure & { drawing?: string }

/** Every formula set once behind a concurrency bound, kept by source. */
export function createUtfBackend(
  run: (tex: string) => Promise<{ exitCode: number; stdout: string }>,
  { limit = 2000, concurrency = 4 }: { limit?: number; concurrency?: number } = {},
): UtfBackend {
  const settled = new Map<string, UtfSettled>()
  const running = new Map<string, Promise<string | undefined>>()
  const slots = new Limiter(concurrency)
  return {
    ready: tex => settled.get(tex),
    render(tex) {
      const hit = settled.get(tex)
      if (hit) return Promise.resolve(hit.drawing)
      const inFlight = running.get(tex)
      if (inFlight) return inFlight
      const work = slots
        .run(() => run(tex))
        .then(
          ({ exitCode, stdout }) => (exitCode === 0 ? drawingOf(stdout) : undefined),
          () => undefined,
        )
        .then(drawing => {
          running.delete(tex)
          if (settled.size >= limit) {
            const oldest = settled.keys().next().value
            if (oldest !== undefined) settled.delete(oldest)
          }
          settled.set(tex, { drawing })
          return drawing
        })
      running.set(tex, work)
      return work
    },
  }
}

// utftex's output without its trailing blank lines and spaces; undefined if
// nothing is left, or it is utftex's complaint rather than a drawing.
function drawingOf(stdout: string): string | undefined {
  const lines = stdout.replace(/\s+$/, '').split('\n').map(line => line.replace(/\s+$/, ''))
  const text = lines.join('\n')
  if (!text.trim() || /^(?:error|warning)\b/im.test(text)) return undefined
  return text
}

/** The widest line of `drawing`, in terminal columns (one a code point: utftex draws in single-width characters). */
export const widthOf = (drawing: string) => Math.max(...drawing.split('\n').map(line => [...line].length))

/** `drawing` as a fenced block, so the engine keeps its spacing. */
export const fenced = (drawing: string) => `\`\`\`text\n${drawing}\n\`\`\``

// One line of Unicode as it may sit in markdown: its emphasis characters escaped.
const inlineText = (line: string) => line.replace(/([\\`*_[\]])/g, '\\$1')

/**
 * The message `segments` came from, its math written in Unicode where settled:
 * each display formula a fenced drawing, each inline one its single line (a
 * formula utftex draws over several lines, or cannot set, is left as written).
 * Unsettled formulas start rendering in the background and call `redraw` once
 * all pending formulas settle; returns undefined when nothing changed yet.
 */
export function unicodeMessage(segments: Segment[], utf: UtfBackend, redraw?: () => void): string | undefined {
  let changed = false
  const pending: Promise<string | undefined>[] = []
  const parts = segments.map(segment => {
    if (segment.kind === 'markdown') return segment.text
    if (segment.kind === 'block') {
      if (segment.renderer !== 'math') return segment.source
      const hit = utf.ready(segment.body)
      if (!hit) {
        pending.push(utf.render(segment.body))
        return segment.source
      }
      if (!hit.drawing) return segment.source
      changed = true
      return fenced(hit.drawing)
    }
    // Each formula's source replaced in turn, past the last replacement, so an
    // earlier formula's output is never matched for a later one's source.
    const atoms = segment.lines.flatMap(line => line.atoms).filter(atom => atom.kind === 'math')
    let text = segment.source
    let from = 0
    for (const atom of atoms) {
      const at = text.indexOf(atom.source, from)
      if (at < 0) continue
      const hit = utf.ready(atom.tex)
      if (!hit) {
        pending.push(utf.render(atom.tex))
        from = at + atom.source.length
        continue
      }
      if (!hit.drawing || hit.drawing.includes('\n')) {
        from = at + atom.source.length
        continue
      }
      const line = inlineText(hit.drawing.trim())
      text = text.slice(0, at) + line + text.slice(at + atom.source.length)
      from = at + line.length
      changed = true
    }
    return text
  })
  if (pending.length > 0 && redraw) void Promise.all(pending).then(redraw, redraw)
  return changed ? parts.join('\n\n') : undefined
}

/**
 * Display math whose render failed, drawn in Unicode where utftex can set it
 * within `maxColumns`: the failure keeps its reason, and carries the drawing
 * to show in the source's place. Never waits: an unsettled formula renders in
 * the background and triggers `redraw` when done.
 */
export function withUnicode(first: BlockRenderer, utf: UtfBackend, redraw: () => void): BlockRenderer {
  return async (body, maxColumns, zoom) => {
    const drawn = await first(body, maxColumns, zoom)
    if (!drawn || !isFailure(drawn)) return drawn
    const hit = utf.ready(body)
    if (!hit) {
      void utf.render(body).then(redraw, redraw)
      return drawn
    }
    return hit.drawing && widthOf(hit.drawing) <= maxColumns ? ({ ...drawn, drawing: hit.drawing } satisfies DrawnFailure) : drawn
  }
}
