import { describe, expect, test } from 'claude-code/testing'

import { parse } from '../markdown/parse'
import { cachedUtf, fenced, unicodeMessage, widthOf, withUnicode, type Utf } from './unicode'

// utftex, as far as these tests need it.
const DRAWINGS: Record<string, string> = {
  'x^2': 'x²',
  '\\alpha': 'α',
  'a_i': 'aᵢ',
  '\\frac{a}{b}': 'a\n─\nb',
  '\\sum_{i=1}^n i': ' n\n ⎲\n ⎳ i\ni=1',
}
const fake: Utf = async tex => DRAWINGS[tex]

describe('unicodeMessage', () => {
  test('inline formulas become their one line; display formulas a fenced drawing', async () => {
    const text = 'Let $x^2$ and \\(\\alpha\\) be.\n\n$$\\frac{a}{b}$$\n\nDone.'
    expect(await unicodeMessage(parse(text), fake)).toBe(`Let x² and α be.\n\n${fenced('a\n─\nb')}\n\nDone.`)
  })

  test('a formula drawn over several lines, or not set, stays as written inline', async () => {
    const text = 'see $\\frac{a}{b}$ and $\\nope$ and $x^2$'
    expect(await unicodeMessage(parse(text), fake)).toBe('see $\\frac{a}{b}$ and $\\nope$ and x²')
  })

  test('the same formula twice is replaced at each place', async () => {
    expect(await unicodeMessage(parse('$x^2$ then $x^2$'), fake)).toBe('x² then x²')
  })

  test("markdown's emphasis characters in a drawing are escaped", async () => {
    expect(await unicodeMessage(parse('so $a_i$'), async () => 'a*b_c')).toBe('so a\\*b\\_c')
  })

  test('code, typst blocks and fences are left alone; nothing set is no change', async () => {
    const text = 'use `$x^2$` in code\n\n```typst\n$x^2$\n```'
    expect(await unicodeMessage(parse(text), fake)).toBeUndefined()
  })
})

describe('cachedUtf', () => {
  test('each formula runs once; a failure or a complaint is no drawing', async () => {
    const runs: string[] = []
    const utf = cachedUtf(async tex => {
      runs.push(tex)
      if (tex === 'bad') return { exitCode: 1, stdout: '' }
      if (tex === 'warn') return { exitCode: 0, stdout: 'Error: unknown command\n' }
      return { exitCode: 0, stdout: `  ${tex}  \n\n` }
    })
    expect(await utf('x')).toBe('  x')
    expect(await utf('x')).toBe('  x')
    expect(await utf('bad')).toBeUndefined()
    expect(await utf('warn')).toBeUndefined()
    expect(runs).toEqual(['x', 'bad', 'warn'])
  })

  test('a run that throws is no drawing', async () => {
    expect(await cachedUtf(async () => Promise.reject(new Error('no utftex')))('x')).toBeUndefined()
  })
})

describe('withUnicode', () => {
  test('a failed formula carries its drawing, when it fits', async () => {
    const failing = withUnicode(async () => ({ error: 'Undefined control sequence' }), fake)
    expect(await failing('\\frac{a}{b}', 80)).toEqual({ error: 'Undefined control sequence', drawing: 'a\n─\nb' })
    expect(await failing('\\frac{a}{b}', 0)).toEqual({ error: 'Undefined control sequence' })
    expect(await failing('\\nope', 80)).toEqual({ error: 'Undefined control sequence' })
  })

  test('a picture, or one on its way, passes through untouched', async () => {
    const picture = { picture: { png: '' }, columns: 1, rows: 1 }
    expect(await withUnicode(async () => picture, fake)('x^2', 80)).toBe(picture)
    expect(await withUnicode(async () => undefined, fake)('x^2', 80)).toBeUndefined()
  })

  test('width is counted in code points', () => {
    expect(widthOf(' n\n ⎲\n ⎳ i\ni=1')).toBe(4)
  })
})
