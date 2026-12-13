import { describe, expect, test } from 'claude-code/testing'

import { FONTS } from './geometry'
import { DEFAULT_FIT } from './layout/fit'
import { DEFAULT_MACRO_FILES } from './macros'
import { TEX_PACKAGES } from './render/tex/document'
import { readSettings } from './settings'

describe('readSettings', () => {
  test("nothing set: the defaults, colours following the text, Ghostty's font", () => {
    expect(readSettings({})).toEqual({
      mathColor: undefined,
      typstColor: undefined,
      inlineSize: 1.2,
      fit: DEFAULT_FIT,
      font: FONTS['JetBrains Mono'],
      pixelDensity: 2,
      images: 'auto',
      typstPackages: true,
      typstMaxWidth: 120,
      typstScale: 1,
      promptNote: true,
      texFallback: true,
      texPackages: TEX_PACKAGES,
      unicode: true,
      projectMacros: DEFAULT_MACRO_FILES,
    })
  })

  test('the LaTeX fallback, Unicode math and project macros can each be set or turned off', () => {
    expect(readSettings({ texFallback: false, unicode: 'off', projectMacros: '' })).toMatchObject({ texFallback: false, unicode: false, projectMacros: [] })
    expect(readSettings({ projectMacros: 'notation.tex, tex/defs.tex' }).projectMacros).toEqual(['notation.tex', 'tex/defs.tex'])
  })

  test('a package name is a name: anything that could carry more is dropped', () => {
    expect(readSettings({ texPackages: 'amsmath, physics} \\input{x' }).texPackages).toEqual(['amsmath'])
    expect(readSettings({ texPackages: 'tikz-cd stmaryrd' }).texPackages).toEqual(['tikz-cd', 'stmaryrd'])
  })

  test('colours take six hex digits, with or without #', () => {
    expect(readSettings({ mathColor: '#B3BD5A', typstColor: 'a0a0a0' })).toMatchObject({ mathColor: 'b3bd5a', typstColor: 'a0a0a0' })
    expect(readSettings({ mathColor: 'green', typstColor: '#abc' })).toMatchObject({ mathColor: undefined, typstColor: undefined })
  })

  test('numbers are held to ranges that cannot break the layout', () => {
    const { inlineSize, fit } = readSettings({ inlineSize: 50, inlineMinScale: -1, inlineShiftUp: 'lots' })
    expect([inlineSize, fit.minScale, fit.shiftUp]).toEqual([3, 0.1, DEFAULT_FIT.shiftUp])
    expect([readSettings({ typstScale: 10 }).typstScale, readSettings({ typstScale: 0 }).typstScale, readSettings({ typstScale: 1.5 }).typstScale]).toEqual([3, 0.5, 1.5])
    expect([readSettings({ pixelDensity: 9 }).pixelDensity, readSettings({ pixelDensity: 0 }).pixelDensity, readSettings({ pixelDensity: 3 }).pixelDensity]).toEqual([4, 1, 3])
  })

  test('a field cleared, or only spaces, is its default, not its least', () => {
    const { inlineSize, fit } = readSettings({ inlineSize: '', inlineMinScale: '  ' })
    expect([inlineSize, fit.minScale]).toEqual([1.2, DEFAULT_FIT.minScale])
  })

  test('a font is a preset, or Custom with its own proportions', () => {
    expect(readSettings({ terminalFont: 'SF Mono' }).font).toEqual(FONTS['SF Mono'])
    expect(readSettings({ terminalFont: 'Custom', fontAspect: 2, fontXHeight: 0.45, fontBaseline: 0.8 }).font).toEqual({
      aspect: 2,
      xHeight: 0.45,
      baseline: 0.8,
    })
    expect(readSettings({ terminalFont: 'Comic Mono' }).font).toEqual(FONTS['JetBrains Mono'])
    expect(readSettings({ terminalFont: 'constructor' }).font).toEqual(FONTS['JetBrains Mono'])
    expect(readSettings({ terminalFont: 'sf mono' }).font).toEqual(FONTS['SF Mono'])
  })

  test('typst packages are allowed unless turned off', () => {
    expect(readSettings({ typstPackages: false }).typstPackages).toBe(false)
    expect(readSettings({ typstPackages: 'nonsense' }).typstPackages).toBe(true)
    expect(readSettings({ typstPackages: 'False', promptNote: ' off ' })).toMatchObject({ typstPackages: false, promptNote: false })
  })

  test('pictures: auto, always or never; anything else is auto', () => {
    expect(readSettings({ images: 'never' }).images).toBe('never')
    expect(readSettings({ images: 'sometimes' }).images).toBe('auto')
    expect(readSettings({ images: 'Always' }).images).toBe('always')
  })
})
