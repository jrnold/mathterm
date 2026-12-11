import { describe, expect, test } from 'claude-code/testing'

import { unsafe, unsafeDefinition } from './safety'

describe('unsafe', () => {
  test('ordinary math, with packages MathJax lacks, is let through', () => {
    for (const tex of ['\\dv{f}{x} = \\qty(\\frac{a}{b})', '\\SI{3}{\\meter\\per\\second}', '\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}', '\\mathscr{L}', '\\text{a@b.c}'])
      expect(unsafe(tex)).toBeUndefined()
  })

  test('reading and writing files, the shell, and packages are refused', () => {
    for (const tex of ['\\input{/etc/passwd}', 'x \\include{a}', '\\openin1=x', '\\immediate\\write18{ls}', '\\usepackage{x}', '\\directlua{os.exit()}', '\\read16 to \\x'])
      expect(unsafe(tex)).toMatch(/uses \\/)
  })

  test('ways to spell a command without writing it are refused', () => {
    expect(unsafe('\\csname in\\endcsname put')).toMatch(/csname/)
    expect(unsafe('\\catcode`\\@=11')).toMatch(/catcode/)
    expect(unsafe('\\def\\x{\\y}')).toMatch(/def/)
    expect(unsafe('\\let\\x=\\relax')).toMatch(/let/)
    expect(unsafe('^^5cinput')).toMatch(/\^\^/)
    expect(unsafe('\\@@input x')).toMatch(/internals/)
    expect(unsafe('\\UseName{input}{x}')).toMatch(/UseName/)
    expect(unsafe('\\ExplSyntaxOn \\use:c{input}')).toMatch(/ExplSyntaxOn/)
    expect(unsafe('\\pdffiledump length 100 {x}')).toMatch(/pdffiledump/)
  })

  test('\\end ends an environment; bare, or the document, it is refused', () => {
    expect(unsafe('\\begin{matrix} a \\end {matrix}')).toBeUndefined()
    expect(unsafe('x \\end')).toMatch(/\\end/)
    expect(unsafe('\\end{document}')).toMatch(/document/)
  })

  test('a command that only starts like a forbidden one is fine', () => {
    expect(unsafe('\\inputs \\defn \\letter \\reader')).toBeUndefined()
  })

  test('a definition may define; its body is held to the same rules', () => {
    expect(unsafeDefinition('\\def\\given{\\mid}')).toBeUndefined()
    expect(unsafeDefinition('\\newcommand{\\R}{\\mathbb{R}}')).toBeUndefined()
    expect(unsafeDefinition('\\newcommand{\\leak}{\\input{secret}}')).toMatch(/input/)
    expect(unsafeDefinition('\\def\\x{\\def\\y{}}')).toMatch(/def/)
  })
})
