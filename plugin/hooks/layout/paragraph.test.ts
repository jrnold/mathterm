import { describe, expect, test } from 'claude-code/testing'

import type { Ink } from '../geometry'
import type { InlineRenderer } from '../render/renderer'
import { DEFAULT_FIT } from './fit'
import { layoutParagraph } from './paragraph'

const grid = { cellWidth: 7.8, cellHeight: 17, xHeight: 7.15, baseline: 13.14, pxPerPt: 3 }

// MathJax as far as layout sees it: each formula's ink, and any placement drawn as asked.
const answers = (inks: Record<string, Ink>): InlineRenderer => ({
  ink: async tex => inks[tex] ?? { error: 'unknown' },
  picture: async (_, placement) => ({ picture: { png: '' }, columns: placement.columns, rows: 1 }),
})

const texts = (laid: Awaited<ReturnType<typeof layoutParagraph>>) =>
  laid!.flatMap(line => line.rows.flatMap(row => row.pieces.map(piece => (piece.kind === 'text' ? piece.text : `<${piece.box.source}>`))))

describe('layoutParagraph', () => {
  const line = (tex: string) => [{ prefix: '', indent: 0, atoms: [{ kind: 'text', text: 'see ' } as const, { kind: 'math', tex, source: `$${tex}$` } as const] }]

  test('a formula that fits the line is drawn', async () => {
    const laid = await layoutParagraph(answers({ x: { width: 8, above: 7.9, below: 0.2 } }), line('x'), { grid, fit: DEFAULT_FIT, columns: 40 })
    expect(texts(laid)).toContain('<$x$>')
  })

  test('one that would have to shrink past half its size shows its source instead', async () => {
    const wide = { width: 40 * 7.8 * 2.5, above: 7.9, below: 0.2 }
    const laid = await layoutParagraph(answers({ long: wide }), line('long'), { grid, fit: DEFAULT_FIT, columns: 40 })
    expect(texts(laid).join('')).toBe('see $long$ (too wide to fit at a readable size)')
  })

  test("a formula's ink keeps to the side where punctuation touches it, centred between spaces", async () => {
    const sides: Record<string, unknown> = {}
    const recording: InlineRenderer = {
      ink: async () => ({ width: 8, above: 7.9, below: 0.2 }),
      picture: async (tex, placement) => {
        sides[tex] = placement.side
        return { picture: { png: '' }, columns: 1, rows: 1 }
      },
    }
    const text = (t: string) => ({ kind: 'text', text: t }) as const
    const math = (tex: string) => ({ kind: 'math', tex, source: `\\(${tex}\\)` }) as const
    const atoms = [text('so '), math('a'), text(': then '), math('b'), text(' and ('), math('c'), text(' x ('), math('d'), text(').')]
    await layoutParagraph(recording, [{ prefix: '', indent: 0, atoms }], { grid, fit: DEFAULT_FIT, columns: 80 })
    expect(sides).toEqual({ a: 'right', b: undefined, c: 'left', d: undefined })
  })
})
