// The geometry mathterm lays things out in: the terminal's cell grid and font,
// a formula's ink, and the limits of a picture. Shared by layout, rendering
// and the view; it depends on nothing.

/** The terminal's grid and font, in points: what every picture is fitted to. */
export type Grid = {
  cellWidth: number
  cellHeight: number
  /** The terminal font's x-height; math is sized against it. */
  xHeight: number
  /** How far down a row its baseline sits. */
  baseline: number
  /** Pixels per point a picture is made at, full size: the `pixelDensity` setting. */
  pxPerPt: number
}

/** A formula's ink at its natural size, in points: its width, and its reach above and below the baseline. */
export type Ink = { width: number; above: number; below: number }

/**
 * Pixels per point pictures are made at unless the person says otherwise.
 * The terminal scales each picture to its cells, and terminals scale with a
 * plain linear filter: shrunk by more than about 2x, it skips pixels and the
 * ink turns jagged. At 2, a picture is about 1:1 on a Retina screen at a
 * usual font size and shrinks 2x, cleanly, on a 1x screen; 3 would shrink 3x
 * there.
 */
export const DEFAULT_PX_PER_PT = 2

/**
 * Pixels a typst picture gives each column it covers, at any scale: about
 * what `grid.pxPerPt` gives a cell. A block drawn larger is drawn at a higher
 * ppi, never stretched, so it is as sharp as one at the text's size.
 */
export const typstPxPerColumn = (grid: Grid) => 8 * grid.pxPerPt

/** The most cells a picture covers, each way: an Image's limit. */
export const MAX_CELLS = 255

/** The most picture bytes (base64 PNG) one message's drawing may carry: Claude Code refuses the whole drawing past it. */
export const MESSAGE_PICTURE_BYTES = 2 * 1024 * 1024

/**
 * The least scale a formula is drawn at, inline or on its own: one that
 * fits its width only smaller (a long formula in a narrow terminal) is too
 * small to read, and shows its source instead.
 */
export const MIN_READABLE = 0.5

/**
 * The cells a block (display math, a typst figure) takes: its ink, `width` x
 * `height` points, with a cell's width and half a row to spare, so it never
 * touches what is around it.
 */
export function blockCells(grid: Grid, width: number, height: number) {
  return {
    columns: Math.max(1, Math.ceil((width + grid.cellWidth) / grid.cellWidth)),
    rows: Math.max(1, Math.ceil((height + grid.cellHeight * 0.5) / grid.cellHeight)),
  }
}

/**
 * A terminal font's proportions, which are all the layout needs: pictures
 * are stretched to fill their cells, so only ratios matter. `aspect` is the
 * cell's height over its width; x-height and baseline are fractions of the
 * cell's height, the baseline measured from its top.
 */
export type TerminalFont = { aspect: number; xHeight: number; baseline: number }

/** The fonts terminals that show images default to, from their hhea and OS/2 tables. */
export const FONTS = {
  /** Ghostty's default. */
  'JetBrains Mono': { aspect: 2.2, xHeight: 0.4167, baseline: 0.7727 },
  /** kitty's default on macOS (Menlo) and Linux (DejaVu Sans Mono): one design. */
  'Menlo / DejaVu Sans Mono': { aspect: 1.9335, xHeight: 0.4698, baseline: 0.7974 },
  'SF Mono': { aspect: 1.9052, xHeight: 0.4465, baseline: 0.8209 },
  Monaco: { aspect: 2.1989, xHeight: 0.409, baseline: 0.7499 },
} satisfies Record<string, TerminalFont>

export type FontName = keyof typeof FONTS

// A nominal cell height, in points: it sets the pictures' resolution, not
// their size, which the terminal decides.
const CELL_HEIGHT = 17

export function gridFor({ aspect, xHeight, baseline }: TerminalFont, pxPerPt = DEFAULT_PX_PER_PT): Grid {
  return { cellWidth: CELL_HEIGHT / aspect, cellHeight: CELL_HEIGHT, xHeight: xHeight * CELL_HEIGHT, baseline: baseline * CELL_HEIGHT, pxPerPt }
}
