import { describe, expect, test } from 'claude-code/testing'

import { importsPackage, program, widthFree, withoutPageRules, type TypstStyle } from './program'

const style: TypstStyle = { grid: { cellWidth: 8, cellHeight: 17, xHeight: 7.15, baseline: 13.14, pxPerPt: 3 }, color: 'e6e6e6', scale: 1 }
const block = (maxColumns: number, typst = 'hi') => ({ typst, maxColumns })

describe('program', () => {
  test("the block's markup is the body of mathterm.typ's typst-block; the rest are inputs", () => {
    const { source, inputs } = program(block(80, '= Title'), style)
    expect(source).toBe('#import "/mathterm.typ": *\n#typst-block[\n= Title\n]\n')
    expect(inputs).toEqual({ 'cell-width': '8', 'cell-height': '17', 'x-height': '7.15', foreground: 'e6e6e6', 'max-columns': '80', 'fit-columns': '80' })
  })

  test('a figure may be as wide as the columns it fits in, past those it is laid out in', () => {
    expect(program({ ...block(80), fitColumns: 200 }, style).inputs).toMatchObject({ 'max-columns': '80', 'fit-columns': '200' })
  })

  test('drawn at 8 pixels to a column per pixel per point: 24 px over an 8pt cell is 216 ppi', () => {
    expect(program(block(80), style).ppi).toBe(216)
  })

  test('at a scale, laid out on cells that much smaller, its text unchanged, and drawn at that much the ppi', () => {
    const { inputs, ppi } = program(block(80), { ...style, scale: 2 })
    expect(inputs).toMatchObject({ 'cell-width': '4', 'cell-height': '8.5', 'x-height': '7.15', 'max-columns': '80' })
    expect(ppi).toBe(432)
  })

  test('a block depends on the width; width-free, its programs agree', () => {
    expect(program(block(40), style)).not.toEqual(program(block(120), style))
    expect(widthFree(program(block(40), style))).toEqual(widthFree(program(block(120), style)))
    expect(widthFree(program({ ...block(40), fitColumns: 90 }, style))).toEqual(widthFree(program(block(120), style)))
  })

  test("a job's zoom multiplies the style's scale", () => {
    expect(program({ ...block(80), zoom: 2 }, { ...style, scale: 1.5 })).toMatchObject({ inputs: { 'cell-width': String(8 / 3) }, ppi: 648 })
  })

  test('width-free, a program still depends on its scale', () => {
    expect(widthFree(program(block(40), style))).not.toEqual(widthFree(program(block(40), { ...style, scale: 1.5 })))
  })
})

describe('withoutPageRules', () => {
  test('a page rule goes, nested parentheses and strings with them, its line breaks kept', () => {
    const typst = '#set page(width: auto,\n  margin: (x: 8pt, y: calc.max(1, 2) * 1pt), header: ")")\n#set text(size: 9pt)\nhi'
    expect(withoutPageRules(typst)).toBe('\n\n#set text(size: 9pt)\nhi')
    expect(program(block(80, typst), style).source).toContain('#typst-block[\n\n\n#set text(size: 9pt)\nhi\n]')
  })

  test('a parenthesis in content, a string or a comment does not close it; prose is not a rule', () => {
    expect(withoutPageRules('#set page(width: 1cm, header: [ ) ( ])\nz')).toBe('\nz')
    expect(withoutPageRules('#set page(width: 1cm, // see (note\n  height: ")")\nz')).toBe('\n\nz')
    expect(withoutPageRules('Please set page(s) margins.')).toBe('Please set page(s) margins.')
  })

  test('inside code, too; other rules and unclosed ones stay', () => {
    expect(withoutPageRules('#{ set page(height: auto); [x] }')).toBe('#{ ; [x] }')
    expect(withoutPageRules('#set pagebreak-weak(x)\n#set page(')).toBe('#set pagebreak-weak(x)\n#set page(')
  })
})

describe('importsPackage', () => {
  test('a package import or include is one; local files and plain text are not', () => {
    expect(importsPackage('#import "@preview/cetz:0.4.2"\n#cetz.canvas({})')).toBe(true)
    expect(importsPackage('#include "@local/notes:0.1.0"')).toBe(true)
    expect(importsPackage('#import "util.typ": *')).toBe(false)
    expect(importsPackage('mail me at "@preview/x" later')).toBe(false)
    expect(importsPackage('#{ import "@preview/cetz:0.3.0": * }')).toBe(true)
    expect(importsPackage('#show: it => { import "@preview/a:1": *; it }')).toBe(true)
    expect(importsPackage('#import ("@preview/a:1.0.0")')).toBe(true)
  })
})
