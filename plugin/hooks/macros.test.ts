import { describe, expect, test } from 'claude-code/testing'

import { DEFAULT_MACRO_FILES, extractDefinitions, isInside, macroFileNames, macroFiles } from './macros'

describe('extractDefinitions', () => {
  test('definitions are taken out of a preamble, and nothing else', () => {
    const preamble = [
      '\\documentclass{article}',
      '\\usepackage{amsmath}',
      '\\newcommand{\\R}{\\mathbb{R}}',
      '\\renewcommand*\\vec[1]{\\boldsymbol{#1}}',
      '\\newcommand{\\E}[2][X]{\\mathbb{E}_{#1}\\left[#2\\right]}',
      '\\DeclareMathOperator*{\\argmax}{arg\\,max}',
      '\\def\\given{\\mid}',
      '\\definecolor{ct-blue}{HTML}{0072B2}',
      '\\begin{document}',
      'Some prose with \\R in it.',
    ].join('\n')
    expect(extractDefinitions(preamble)).toEqual([
      '\\newcommand{\\R}{\\mathbb{R}}',
      '\\renewcommand*\\vec[1]{\\boldsymbol{#1}}',
      '\\newcommand{\\E}[2][X]{\\mathbb{E}_{#1}\\left[#2\\right]}',
      '\\DeclareMathOperator*{\\argmax}{arg\\,max}',
      '\\def\\given{\\mid}',
      '\\definecolor{ct-blue}{HTML}{0072B2}',
    ])
  })

  test('nested and escaped braces are read, and a body spanning lines is whole', () => {
    const text = '\\newcommand{\\set}[1]{\\left\\{ #1 \\right\\}}\n\\newcommand{\\long}{a +\n  {b}}'
    expect(extractDefinitions(text)).toEqual(['\\newcommand{\\set}[1]{\\left\\{ #1 \\right\\}}', '\\newcommand{\\long}{a +\n  {b}}'])
  })

  test('commented-out definitions are not taken; a percent sign is not a comment', () => {
    const text = '% \\newcommand{\\old}{x}\n\\newcommand{\\pct}{50\\%} % trailing note'
    expect(extractDefinitions(text)).toEqual(['\\newcommand{\\pct}{50\\%}'])
  })

  test('a definition inside another is part of it, not one of its own', () => {
    expect(extractDefinitions('\\newcommand{\\outer}{\\def\\inner{x}}')).toEqual(['\\newcommand{\\outer}{\\def\\inner{x}}'])
  })

  test('an unclosed definition is left out, and the rest still read', () => {
    expect(extractDefinitions('\\newcommand{\\broken}{x\n\\newcommand{\\fine}{y}')).toEqual(['\\newcommand{\\fine}{y}'])
    expect(extractDefinitions('\\newcommand{\\fine}{y}\n\\newcommand{\\broken}{x')).toEqual(['\\newcommand{\\fine}{y}'])
  })

  test('definitions inside a Quarto file, in a $$ block, are found', () => {
    const qmd = '---\ntitle: x\n---\n\n::: {.hidden}\n$$\n\\newcommand{\\Var}{\\operatorname{Var}}\n$$\n:::\n'
    expect(extractDefinitions(qmd)).toEqual(['\\newcommand{\\Var}{\\operatorname{Var}}'])
  })
})

describe('macro files', () => {
  test('the setting lists names; unset, the defaults; nothing absolute or above the project', () => {
    expect(macroFileNames(undefined)).toEqual(DEFAULT_MACRO_FILES)
    expect(macroFileNames('_macros.tex, tex/notation.tex')).toEqual(['_macros.tex', 'tex/notation.tex'])
    expect(macroFileNames('/etc/passwd ../up.tex ok.tex')).toEqual(['ok.tex'])
    expect(macroFileNames('')).toEqual([])
  })

  test('each name in the working folder, then at the root, nearest first, each once', () => {
    expect(macroFiles(['/p/sub', '/p'], ['a.tex', 'b.tex'])).toEqual(['/p/sub/a.tex', '/p/sub/b.tex', '/p/a.tex', '/p/b.tex'])
    expect(macroFiles(['/p/', '/p'], ['a.tex'])).toEqual(['/p/a.tex'])
  })
})

describe('isInside', () => {
  test('a file is inside a folder when its real path is under it, not beside it', () => {
    expect(isInside('/p/sub/a.tex', ['/p/sub', '/p'])).toBe(true)
    expect(isInside('/p/a.tex', ['/p/'])).toBe(true)
    expect(isInside('/pq/a.tex', ['/p'])).toBe(false)
    expect(isInside('/Users/x/.ssh/a.tex', ['/p'])).toBe(false)
    expect(isInside('/p/a.tex', [])).toBe(false)
  })
})
