import { describe, expect, test } from 'claude-code/testing'

import { encodePng, readPng } from './png'

// `png` with the size its header gives rewritten: the pixels it holds stay as they were.
function sized(png: Uint8Array, width: number, height: number) {
  const out = png.slice()
  const view = new DataView(out.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return out
}

describe('readPng', () => {
  test('reads the RGBA pixels mathterm writes', () => {
    const rgba = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 128])
    expect(readPng(encodePng(rgba, 2, 1))).toEqual({ rgba, width: 2, height: 1 })
  })

  test('a PNG larger than the limit is refused from its header', () => {
    const png = sized(encodePng(new Uint8Array(4), 1, 1), 70_000, 70_000)
    expect(() => readPng(png)).toThrow('too large to read: 70000 x 70000 pixels')
    expect(() => readPng(encodePng(new Uint8Array(400), 10, 10), 99)).toThrow('too large to read')
  })

  test('data past what the header promises is never inflated into', () => {
    // 100 x 100 pixels of data under a header that says 1 x 1.
    const png = sized(encodePng(new Uint8Array(100 * 100 * 4).fill(255), 100, 100), 1, 1)
    const read = readPng(png)
    expect([read.width, read.height, read.rgba.length]).toEqual([1, 1, 4])
  })
})
