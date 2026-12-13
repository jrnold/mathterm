import { describe, expect, test } from 'claude-code/testing'

import { parse } from '../markdown/parse'
import { createUtfBackend, fenced, unicodeMessage, widthOf, withUnicode, type UtfBackend } from './unicode'

// utftex, as far as these tests need it.
const DRAWINGS: Record<string, string> = {
  'x^2': 'x²',
  '\\alpha': 'α',
  'a_i': 'aᵢ',
  '\\frac{a}{b}': 'a\n─\nb',
  '\\sum_{i=1}^n i': ' n\n ⎲\n ⎳ i\ni=1',
}

// Lets work already under way, which waits on nothing but promises, run to its end.
async function drained() {
  for (let i = 0; i < 50; i++) await Promise.resolve()
}

function settledUtf(map: Record<string, string | undefined>): UtfBackend {
  return {
    ready: tex => ({ drawing: map[tex] }),
    render: async tex => map[tex],
  }
}

const fake = settledUtf(DRAWINGS)

describe('unicodeMessage', () => {
  test('inline formulas become their one line; display formulas a fenced drawing', () => {
    const text = 'Let $x^2$ and \\(\\alpha\\) be.\n\n$$\\frac{a}{b}$$\n\nDone.'
    expect(unicodeMessage(parse(text), fake)).toBe(`Let x² and α be.\n\n${fenced('a\n─\nb')}\n\nDone.`)
  })

  test('a formula drawn over several lines, or not set, stays as written inline', () => {
    const text = 'see $\\frac{a}{b}$ and $\\nope$ and $x^2$'
    expect(unicodeMessage(parse(text), fake)).toBe('see $\\frac{a}{b}$ and $\\nope$ and x²')
  })

  test('the same formula twice is replaced at each place', () => {
    expect(unicodeMessage(parse('$x^2$ then $x^2$'), fake)).toBe('x² then x²')
  })

  test("markdown's emphasis characters in a drawing are escaped", () => {
    expect(unicodeMessage(parse('so $a_i$'), settledUtf({ a_i: 'a*b_c' }))).toBe('so a\\*b\\_c')
  })

  test('code, typst blocks and fences are left alone; nothing set is no change', () => {
    const text = 'use `$x^2$` in code\n\n```typst\n$x^2$\n```'
    expect(unicodeMessage(parse(text), fake)).toBeUndefined()
  })

  test('unsettled formulas render in the background and trigger redraw once settled', async () => {
    const utf = createUtfBackend(async tex => ({ exitCode: 0, stdout: `${DRAWINGS[tex] ?? tex}\n` }))
    let redraws = 0
    const segments = parse('Let $x^2$ and \\(\\alpha\\) be.')
    expect(unicodeMessage(segments, utf, () => redraws++)).toBeUndefined()
    await drained()
    expect(redraws).toBe(1)
    expect(unicodeMessage(segments, utf, () => redraws++)).toBe('Let x² and α be.')
    expect(redraws).toBe(1)
  })
})

describe('createUtfBackend', () => {
  test('each formula runs once; ready is undefined until settled; failure or complaint is no drawing', async () => {
    const runs: string[] = []
    const utf = createUtfBackend(async tex => {
      runs.push(tex)
      if (tex === 'bad') return { exitCode: 1, stdout: '' }
      if (tex === 'warn') return { exitCode: 0, stdout: 'Error: unknown command\n' }
      return { exitCode: 0, stdout: `  ${tex}  \n\n` }
    })
    expect(utf.ready('x')).toBeUndefined()
    const [a, b] = await Promise.all([utf.render('x'), utf.render('x')])
    expect(a).toBe('  x')
    expect(b).toBe('  x')
    expect(utf.ready('x')).toEqual({ drawing: '  x' })
    expect(await utf.render('bad')).toBeUndefined()
    expect(utf.ready('bad')).toEqual({ drawing: undefined })
    expect(await utf.render('warn')).toBeUndefined()
    expect(utf.ready('warn')).toEqual({ drawing: undefined })
    expect(runs).toEqual(['x', 'bad', 'warn'])
  })

  test('a run that throws is no drawing', async () => {
    const utf = createUtfBackend(async () => Promise.reject(new Error('no utftex')))
    expect(await utf.render('x')).toBeUndefined()
    expect(utf.ready('x')).toEqual({ drawing: undefined })
  })

  test('bounds concurrent runs to the configured concurrency', async () => {
    let inFlight = 0
    let peak = 0
    const utf = createUtfBackend(
      async tex => {
        inFlight++
        peak = Math.max(peak, inFlight)
        // Held over a few turns of the event loop, so the others start meanwhile if they may.
        for (let i = 0; i < 5; i++) await Promise.resolve()
        inFlight--
        return { exitCode: 0, stdout: `${tex}\n` }
      },
      { concurrency: 2 },
    )
    const formulas = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    expect(await Promise.all(formulas.map(f => utf.render(f)))).toEqual(formulas)
    expect(peak).toBe(2)
  })
})

describe('withUnicode', () => {
  test('a failed formula carries its drawing, when it fits', async () => {
    const failing = withUnicode(async () => ({ error: 'Undefined control sequence' }), fake, () => {})
    expect(await failing('\\frac{a}{b}', 80)).toEqual({ error: 'Undefined control sequence', drawing: 'a\n─\nb' })
    expect(await failing('\\frac{a}{b}', 0)).toEqual({ error: 'Undefined control sequence' })
    expect(await failing('\\nope', 80)).toEqual({ error: 'Undefined control sequence' })
  })

  test('an unsettled failed formula returns immediately and triggers redraw when settled', async () => {
    const utf = createUtfBackend(async tex => ({ exitCode: 0, stdout: `${DRAWINGS[tex] ?? ''}\n` }))
    let redraws = 0
    const failing = withUnicode(async () => ({ error: 'Undefined control sequence' }), utf, () => redraws++)
    expect(await failing('\\frac{a}{b}', 80)).toEqual({ error: 'Undefined control sequence' })
    await drained()
    expect(redraws).toBe(1)
    expect(await failing('\\frac{a}{b}', 80)).toEqual({ error: 'Undefined control sequence', drawing: 'a\n─\nb' })
  })

  test('a picture, or one on its way, passes through untouched', async () => {
    const picture = { picture: { png: '' }, columns: 1, rows: 1 }
    expect(await withUnicode(async () => picture, fake, () => {})('x^2', 80)).toBe(picture)
    expect(await withUnicode(async () => undefined, fake, () => {})('x^2', 80)).toBeUndefined()
  })

  test('width is counted in code points', () => {
    expect(widthOf(' n\n ⎲\n ⎳ i\ni=1')).toBe(4)
  })
})
