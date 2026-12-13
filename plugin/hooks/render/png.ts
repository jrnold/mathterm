// PNG, as far as mathterm needs it: written from RGBA pixels (what an Image is
// sent as, compressed), read back for tests, read whole from another
// program (dvipng's palette PNGs), and sized from its header.

import { unzlib, zlib } from './vendor/fflate-entry.js'

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(bytes: Uint8Array) {
  let c = ~0
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8)
  return ~c >>> 0
}

// A chunk: its length, type, data, and the CRC of type and data.
function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

/** `width` x `height` RGBA pixels as a PNG file. */
export function encodePng(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header.set([8, 6, 0, 0, 0], 8) // 8 bits, RGBA, deflate, no filter method, no interlace
  // Each row led by its filter type, 0: none.
  const rows = new Uint8Array((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) rows.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1)
  const parts = [new Uint8Array(SIGNATURE), chunk('IHDR', header), chunk('IDAT', zlib(rows)), chunk('IEND', new Uint8Array())]
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0))
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0)
  return out
}

/** The RGBA pixels of a PNG `encodePng` wrote. */
export function decodePng(png: Uint8Array): { rgba: Uint8Array; width: number; height: number } {
  const view = new DataView(png.buffer, png.byteOffset)
  const [width, height] = [view.getUint32(16), view.getUint32(20)]
  const idat = png.subarray(41, 41 + view.getUint32(33))
  const rows = unzlib(idat)
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) rgba.set(rows.subarray(y * (width * 4 + 1) + 1, (y + 1) * (width * 4 + 1)), y * width * 4)
  return { rgba, width, height }
}

/** Width and height in pixels of the PNG whose bytes, base64, `base64` begins. */
export function pngSize(base64: string) {
  const head = atob(base64.slice(0, 44))
  const u32 = (at: number) =>
    ((head.charCodeAt(at) << 24) | (head.charCodeAt(at + 1) << 16) | (head.charCodeAt(at + 2) << 8) | head.charCodeAt(at + 3)) >>> 0
  return { width: u32(16), height: u32(20) }
}

// One filtered row of `bytesPerRow` bytes undone in place, against the row above (`prior`).
function unfilter(type: number, row: Uint8Array, prior: Uint8Array | undefined, bpp: number) {
  for (let i = 0; i < row.length; i++) {
    const left = i >= bpp ? row[i - bpp]! : 0
    const up = prior ? prior[i]! : 0
    const upLeft = prior && i >= bpp ? prior[i - bpp]! : 0
    let add = 0
    if (type === 1) add = left
    else if (type === 2) add = up
    else if (type === 3) add = (left + up) >> 1
    else if (type === 4) {
      const p = left + up - upLeft
      const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)]
      add = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft
    } else if (type !== 0) throw new Error(`PNG filter ${type} is not one PNG has`)
    row[i] = (row[i]! + add) & 0xff
  }
}

/** The most pixels readPng decodes: 64 MiB of RGBA. A PNG says its size before its data. */
export const MAX_PNG_PIXELS = 16 * 1024 * 1024

/**
 * The RGBA pixels of any non-interlaced PNG of 8 bits a channel or fewer:
 * grey, RGB, palette (with tRNS transparency), grey with alpha, RGBA. What
 * dvipng writes, which is a palette; mathterm's own PNGs read with decodePng.
 * A PNG larger than `maxPixels` is refused from its header, before anything
 * the size of its pixels is made, and its data never inflates past that size.
 */
export function readPng(png: Uint8Array, maxPixels = MAX_PNG_PIXELS): { rgba: Uint8Array; width: number; height: number } {
  if (!SIGNATURE.every((b, i) => png[i] === b)) throw new Error('not a PNG')
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  let width = 0
  let height = 0
  let depth = 8
  let colorType = 6
  let palette: Uint8Array = new Uint8Array()
  let alphas: Uint8Array = new Uint8Array()
  const idat: Uint8Array[] = []
  for (let at = 8; at + 8 <= png.length; ) {
    const length = view.getUint32(at)
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8))
    const data = png.subarray(at + 8, at + 8 + length)
    if (type === 'IHDR') {
      width = view.getUint32(at + 8)
      height = view.getUint32(at + 12)
      depth = data[8]!
      colorType = data[9]!
      if (data[12]) throw new Error('interlaced PNGs are not read')
      if (depth > 8) throw new Error('16-bit PNGs are not read')
      if (!width || !height) throw new Error('an empty PNG')
      if (width * height > maxPixels) throw new Error(`too large to read: ${width} x ${height} pixels`)
    } else if (type === 'PLTE') palette = data
    else if (type === 'tRNS') alphas = data
    else if (type === 'IDAT') idat.push(data)
    else if (type === 'IEND') break
    at += 12 + length
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType as 0 | 2 | 3 | 4 | 6]
  if (!channels) throw new Error(`PNG colour type ${colorType} is not one PNG has`)
  if (!width || !height) throw new Error('a PNG without its header')
  const joined = new Uint8Array(idat.reduce((n, d) => n + d.length, 0))
  idat.reduce((at, d) => (joined.set(d, at), at + d.length), 0)
  const bytesPerRow = Math.ceil((width * channels * depth) / 8)
  // Inflated into exactly the rows the header promises: more data is dropped, not grown into.
  const raw = unzlib(joined, new Uint8Array(height * (bytesPerRow + 1)))
  const bpp = Math.max(1, (channels * depth) >> 3)
  const rgba = new Uint8Array(width * height * 4)
  let prior: Uint8Array | undefined
  for (let y = 0; y < height; y++) {
    const start = y * (bytesPerRow + 1)
    const row = raw.slice(start + 1, start + 1 + bytesPerRow)
    unfilter(raw[start]!, row, prior, bpp)
    prior = row
    // Sample `k` of the row, of `depth` bits, as it is stored.
    const sample = (k: number) => {
      if (depth === 8) return row[k]!
      const bit = k * depth
      return (row[bit >> 3]! >> (8 - depth - (bit & 7))) & ((1 << depth) - 1)
    }
    // A grey or colour sample scaled up to 8 bits.
    const full = (v: number) => (depth === 8 ? v : Math.round((v * 255) / ((1 << depth) - 1)))
    for (let x = 0; x < width; x++) {
      const out = (y * width + x) * 4
      if (colorType === 3) {
        const i = sample(x)
        rgba.set([palette[i * 3] ?? 0, palette[i * 3 + 1] ?? 0, palette[i * 3 + 2] ?? 0, alphas[i] ?? 255], out)
      } else if (colorType === 0 || colorType === 4) {
        const g = full(sample(x * channels))
        rgba.set([g, g, g, colorType === 4 ? sample(x * channels + 1) : 255], out)
      } else {
        rgba.set([sample(x * channels), sample(x * channels + 1), sample(x * channels + 2), colorType === 6 ? sample(x * channels + 3) : 255], out)
      }
    }
  }
  return { rgba, width, height }
}
