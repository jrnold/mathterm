// Colours as MathJax writes them into its SVG (`fill="red"`, `#0071BC`,
// `rgb(10,20,30)`), read to RGB, and LaTeX's HTML colour model, which
// MathJax's color package lacks, rewritten into forms it has. Pure.

export type Rgb = readonly [number, number, number]

// CSS's named colours: MathJax passes a name it does not know (one outside
// its dvips table, which it turns into hex itself) straight through.
const NAMED: Record<string, number> = {
  aliceblue: 0xf0f8ff, antiquewhite: 0xfaebd7, aqua: 0x00ffff, aquamarine: 0x7fffd4, azure: 0xf0ffff,
  beige: 0xf5f5dc, bisque: 0xffe4c4, black: 0x000000, blanchedalmond: 0xffebcd, blue: 0x0000ff,
  blueviolet: 0x8a2be2, brown: 0xa52a2a, burlywood: 0xdeb887, cadetblue: 0x5f9ea0, chartreuse: 0x7fff00,
  chocolate: 0xd2691e, coral: 0xff7f50, cornflowerblue: 0x6495ed, cornsilk: 0xfff8dc, crimson: 0xdc143c,
  cyan: 0x00ffff, darkblue: 0x00008b, darkcyan: 0x008b8b, darkgoldenrod: 0xb8860b, darkgray: 0xa9a9a9,
  darkgreen: 0x006400, darkgrey: 0xa9a9a9, darkkhaki: 0xbdb76b, darkmagenta: 0x8b008b, darkolivegreen: 0x556b2f,
  darkorange: 0xff8c00, darkorchid: 0x9932cc, darkred: 0x8b0000, darksalmon: 0xe9967a, darkseagreen: 0x8fbc8f,
  darkslateblue: 0x483d8b, darkslategray: 0x2f4f4f, darkslategrey: 0x2f4f4f, darkturquoise: 0x00ced1,
  darkviolet: 0x9400d3, deeppink: 0xff1493, deepskyblue: 0x00bfff, dimgray: 0x696969, dimgrey: 0x696969,
  dodgerblue: 0x1e90ff, firebrick: 0xb22222, floralwhite: 0xfffaf0, forestgreen: 0x228b22, fuchsia: 0xff00ff,
  gainsboro: 0xdcdcdc, ghostwhite: 0xf8f8ff, gold: 0xffd700, goldenrod: 0xdaa520, gray: 0x808080,
  green: 0x008000, greenyellow: 0xadff2f, grey: 0x808080, honeydew: 0xf0fff0, hotpink: 0xff69b4,
  indianred: 0xcd5c5c, indigo: 0x4b0082, ivory: 0xfffff0, khaki: 0xf0e68c, lavender: 0xe6e6fa,
  lavenderblush: 0xfff0f5, lawngreen: 0x7cfc00, lemonchiffon: 0xfffacd, lightblue: 0xadd8e6, lightcoral: 0xf08080,
  lightcyan: 0xe0ffff, lightgoldenrodyellow: 0xfafad2, lightgray: 0xd3d3d3, lightgreen: 0x90ee90, lightgrey: 0xd3d3d3,
  lightpink: 0xffb6c1, lightsalmon: 0xffa07a, lightseagreen: 0x20b2aa, lightskyblue: 0x87cefa,
  lightslategray: 0x778899, lightslategrey: 0x778899, lightsteelblue: 0xb0c4de, lightyellow: 0xffffe0,
  lime: 0x00ff00, limegreen: 0x32cd32, linen: 0xfaf0e6, magenta: 0xff00ff, maroon: 0x800000,
  mediumaquamarine: 0x66cdaa, mediumblue: 0x0000cd, mediumorchid: 0xba55d3, mediumpurple: 0x9370db,
  mediumseagreen: 0x3cb371, mediumslateblue: 0x7b68ee, mediumspringgreen: 0x00fa9a, mediumturquoise: 0x48d1cc,
  mediumvioletred: 0xc71585, midnightblue: 0x191970, mintcream: 0xf5fffa, mistyrose: 0xffe4e1, moccasin: 0xffe4b5,
  navajowhite: 0xffdead, navy: 0x000080, oldlace: 0xfdf5e6, olive: 0x808000, olivedrab: 0x6b8e23,
  orange: 0xffa500, orangered: 0xff4500, orchid: 0xda70d6, palegoldenrod: 0xeee8aa, palegreen: 0x98fb98,
  paleturquoise: 0xafeeee, palevioletred: 0xdb7093, papayawhip: 0xffefd5, peachpuff: 0xffdab9, peru: 0xcd853f,
  pink: 0xffc0cb, plum: 0xdda0dd, powderblue: 0xb0e0e6, purple: 0x800080, rebeccapurple: 0x663399,
  red: 0xff0000, rosybrown: 0xbc8f8f, royalblue: 0x4169e1, saddlebrown: 0x8b4513, salmon: 0xfa8072,
  sandybrown: 0xf4a460, seagreen: 0x2e8b57, seashell: 0xfff5ee, sienna: 0xa0522d, silver: 0xc0c0c0,
  skyblue: 0x87ceeb, slateblue: 0x6a5acd, slategray: 0x708090, slategrey: 0x708090, snow: 0xfffafa,
  springgreen: 0x00ff7f, steelblue: 0x4682b4, tan: 0xd2b48c, teal: 0x008080, thistle: 0xd8bfd8,
  tomato: 0xff6347, turquoise: 0x40e0d0, violet: 0xee82ee, wheat: 0xf5deb3, white: 0xffffff,
  whitesmoke: 0xf5f5f5, yellow: 0xffff00, yellowgreen: 0x9acd32,
}

const channel = (text: string) => {
  const t = text.trim()
  const value = t.endsWith('%') ? (Number(t.slice(0, -1)) * 255) / 100 : Number(t)
  return Number.isFinite(value) ? Math.round(Math.min(255, Math.max(0, value))) : undefined
}

/**
 * A CSS colour as RGB: a name, `#rgb`, `#rrggbb` or `rgb(r, g, b)`; undefined
 * for anything else, `currentColor` and `none` included, which draw in the
 * formula's own ink.
 */
export function parseColor(text: string | undefined): Rgb | undefined {
  if (!text) return undefined
  const value = text.trim().toLowerCase()
  const named = NAMED[value]
  if (named !== undefined) return [named >> 16, (named >> 8) & 0xff, named & 0xff]
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value)?.[1]
  if (hex) {
    const full = hex.length === 3 ? [...hex].map(c => c + c).join('') : hex
    return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16)) as unknown as Rgb
  }
  const rgb = /^rgba?\(([^)]*)\)$/.exec(value)?.[1]?.split(',')
  if (rgb && rgb.length >= 3) {
    const channels = rgb.slice(0, 3).map(channel)
    if (channels.every(c => c !== undefined)) return channels as unknown as Rgb
  }
  return undefined
}

// A six-digit hex colour, `#` or not, as LaTeX's RGB model writes it: `r,g,b`.
const rgbTriple = (hex: string) => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',')

/**
 * LaTeX's `HTML` colour model, which xcolor has and MathJax's color package
 * does not, rewritten into what MathJax reads: `\color[HTML]{D62728}` and
 * `\textcolor[HTML]{…}` as a CSS hex colour, `\definecolor{n}{HTML}{…}` in
 * the RGB model. A spec that is not six hex digits is left for MathJax to
 * refuse, so the formula fails rather than shows a wrong colour.
 */
export function withHtmlColors(tex: string): string {
  return tex
    .replace(/\\(color|textcolor)\s*\[\s*HTML\s*\]\s*\{\s*#?([0-9a-fA-F]{6})\s*\}/g, (_, command: string, hex: string) => `\\${command}{#${hex.toUpperCase()}}`)
    .replace(/\\definecolor\s*\{([^{}]*)\}\s*\{\s*HTML\s*\}\s*\{\s*#?([0-9a-fA-F]{6})\s*\}/g, (_, name: string, hex: string) => `\\definecolor{${name}}{RGB}{${rgbTriple(hex)}}`)
}
