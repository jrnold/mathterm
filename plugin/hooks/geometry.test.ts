import { expect, test } from 'claude-code/testing'

import { DEFAULT_PX_PER_PT, FONTS, gridFor, typstPxPerColumn } from './geometry'

test('a font becomes a grid of its proportions, in points', () => {
  const grid = gridFor(FONTS['JetBrains Mono'])
  expect(grid.cellHeight / grid.cellWidth).toBe(2.2)
  expect(grid.xHeight / grid.cellHeight).toBe(0.4167)
  expect(grid.baseline / grid.cellHeight).toBe(0.7727)
})

test('pictures are made at 2 pixels per point unless another density is asked for', () => {
  expect(gridFor(FONTS['JetBrains Mono']).pxPerPt).toBe(DEFAULT_PX_PER_PT)
  expect(DEFAULT_PX_PER_PT).toBe(2)
  const dense = gridFor(FONTS['JetBrains Mono'], 3)
  expect([dense.pxPerPt, typstPxPerColumn(dense)]).toEqual([3, 24])
})
