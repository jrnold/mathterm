import { describe, expect, test } from 'claude-code/testing'

import { parseColor, withHtmlColors } from './color'

describe('parseColor', () => {
  test('names, short and long hex, and rgb() are read', () => {
    expect(parseColor('red')).toEqual([255, 0, 0])
    expect(parseColor('RoyalBlue')).toEqual([0x41, 0x69, 0xe1])
    expect(parseColor('#0071BC')).toEqual([0x00, 0x71, 0xbc])
    expect(parseColor('#f80')).toEqual([0xff, 0x88, 0x00])
    expect(parseColor('rgb(10, 20, 30)')).toEqual([10, 20, 30])
    expect(parseColor('rgb(100%, 0%, 50%)')).toEqual([255, 0, 128])
  })

  test('currentColor, none and nonsense are no colour of their own', () => {
    for (const text of [undefined, '', 'currentColor', 'none', 'notacolor', '#12345', 'rgb(1,2)']) expect(parseColor(text)).toBeUndefined()
  })
})

describe('withHtmlColors', () => {
  test("xcolor's HTML model becomes forms MathJax reads", () => {
    expect(withHtmlColors('\\color[HTML]{d62728}{x}')).toBe('\\color{#D62728}{x}')
    expect(withHtmlColors('\\textcolor[HTML]{#0072B2}{y}')).toBe('\\textcolor{#0072B2}{y}')
    expect(withHtmlColors('\\definecolor{ct-blue}{HTML}{0072B2}')).toBe('\\definecolor{ct-blue}{RGB}{0,114,178}')
  })

  test('other models, and a spec that is not six hex digits, are left alone', () => {
    for (const tex of ['\\color{red}{x}', '\\textcolor[rgb]{0.1,0.2,0.3}{x}', '\\color[HTML]{xyz}{x}']) expect(withHtmlColors(tex)).toBe(tex)
  })
})
