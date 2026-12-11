import { describe, expect, test } from 'claude-code/testing'

import { complaint, displayed, dpiFor, texDocument } from './document'

describe('texDocument', () => {
  test('packages, definitions, the ink, then the formula in display', () => {
    const doc = texDocument('x^2', { packages: ['amsmath', 'xcolor'], definitions: ['\\newcommand{\\R}{\\mathbb{R}}'], color: 'b3bd5a' })
    expect(doc).toContain('\\usepackage{amsmath}\n\\usepackage{xcolor}')
    expect(doc).toContain('\\color[HTML]{B3BD5A}')
    expect(doc).toContain('\\[\nx^2\n\\]')
    // A \newcommand may meet a package's command of the same name, so it replaces it.
    expect(doc).toContain('\\providecommand{\\R}{}\\renewcommand{\\R}{\\mathbb{R}}')
  })

  test('without xcolor there is no colour command', () => {
    expect(texDocument('x', { packages: ['amsmath'], definitions: [], color: 'ffffff' })).not.toContain('\\color')
  })
})

describe('displayed', () => {
  test('alignment goes in align*, lines in gather*, the rest in \\[ \\]', () => {
    expect(displayed('a &= b \\\\ c &= d')).toBe('\\begin{align*}\na &= b \\\\ c &= d\n\\end{align*}')
    expect(displayed('a \\\\ b')).toBe('\\begin{gather*}\na \\\\ b\n\\end{gather*}')
    expect(displayed(' x ')).toBe('\\[\nx\n\\]')
    // An escaped ampersand aligns nothing.
    expect(displayed('a \\& b')).toBe('\\[\na \\& b\n\\]')
  })

  test('an environment of its own stays, unnumbered', () => {
    expect(displayed('\\begin{align} a &= b \\end{align}')).toBe('\\begin{align*} a &= b \\end{align*}')
    expect(displayed('\\begin{equation*} x \\end{equation*}')).toBe('\\begin{equation*} x \\end{equation*}')
  })
})

describe('dpiFor and complaint', () => {
  test("the resolution sets TeX's x-height at the terminal's", () => {
    // Ghostty's JetBrains Mono: 7.08pt x-height at 3px/pt is 21.24px; CM's 4.30554pt to it.
    expect(dpiFor(7.08, 3)).toBe(Math.round((7.08 * 3 * 72.27) / 4.30554))
    expect(dpiFor(7.08, 3, 0.5)).toBe(Math.round((0.5 * 7.08 * 3 * 72.27) / 4.30554))
  })

  test("LaTeX's complaint is its ! line and where", () => {
    const log = 'This is pdfTeX\n! Undefined control sequence.\nl.7 \\foo\n          {x}\nmore'
    expect(complaint(log)).toBe('Undefined control sequence. at: \\foo')
    expect(complaint('no errors here\nlast line\n')).toBe('last line')
  })
})
