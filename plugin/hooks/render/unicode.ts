// Math as Unicode text, drawn by utftex (libtexprintf), for where a picture
// cannot go: a terminal without images, where the whole message is written
// out again with its formulas as text; and a formula neither MathJax nor
// LaTeX could set, shown as a drawing rather than its bare source. utftex is
// the one installed, run as a process: texel bundles none of it.

import type { Segment } from '../markdown/parse'
import type { BlockRenderer } from './renderer'
import { isFailure, type RenderFailure } from './result'

/** A formula as Unicode lines, or undefined where utftex cannot set it. */
export type Utf = (tex: string) => Promise<string | undefined>

/** A failure with the formula drawn in Unicode, to show in its source's place. */
export type DrawnFailure = RenderFailure & { drawing?: string }

/** Every formula set once: utftex's answer, or its refusal, kept by source. */
export function cachedUtf(run: (tex: string) => Promise<{ exitCode: number; stdout: string }>, limit = 2000): Utf {
  const known = new Map<string, Promise<string | undefined>>()
  return tex => {
    let answer = known.get(tex)
    if (!answer) {
      answer = run(tex).then(
        ({ exitCode, stdout }) => (exitCode === 0 ? drawingOf(stdout) : undefined),
        () => undefined,
      )
      // Oldest first out, so a long session's cache stays bounded.
      if (known.size >= limit) known.delete(known.keys().next().value!)
      known.set(tex, answer)
    }
    return answer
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
 * The message `segments` came from, its math written in Unicode: each display
 * formula a fenced drawing, each inline one its single line (a formula
 * utftex draws over several lines, or cannot set, is left as written).
 * Undefined when utftex set nothing, so the message is the engine's as it was.
 */
export async function unicodeMessage(segments: Segment[], utf: Utf): Promise<string | undefined> {
  let changed = false
  const parts = await Promise.all(
    segments.map(async segment => {
      if (segment.kind === 'markdown') return segment.text
      if (segment.kind === 'block') {
        if (segment.renderer !== 'math') return segment.source
        const drawing = await utf(segment.body)
        if (!drawing) return segment.source
        changed = true
        return fenced(drawing)
      }
      // Each formula's source replaced in turn, past the last replacement, so an
      // earlier formula's output is never matched for a later one's source.
      const atoms = segment.lines.flatMap(line => line.atoms).filter(atom => atom.kind === 'math')
      const drawings = await Promise.all(atoms.map(atom => utf(atom.tex)))
      let text = segment.source
      let from = 0
      atoms.forEach((atom, i) => {
        const drawing = drawings[i]
        const at = text.indexOf(atom.source, from)
        if (at < 0) return
        if (!drawing || drawing.includes('\n')) {
          from = at + atom.source.length
          return
        }
        const line = inlineText(drawing.trim())
        text = text.slice(0, at) + line + text.slice(at + atom.source.length)
        from = at + line.length
        changed = true
      })
      return text
    }),
  )
  return changed ? parts.join('\n\n') : undefined
}

/**
 * Display math whose render failed, drawn in Unicode where utftex can set it
 * within `maxColumns`: the failure keeps its reason, and carries the drawing
 * to show in the source's place.
 */
export function withUnicode(first: BlockRenderer, utf: Utf): BlockRenderer {
  return async (body, maxColumns, zoom) => {
    const drawn = await first(body, maxColumns, zoom)
    if (!drawn || !isFailure(drawn)) return drawn
    const drawing = await utf(body)
    return drawing && widthOf(drawing) <= maxColumns ? ({ ...drawn, drawing } satisfies DrawnFailure) : drawn
  }
}
