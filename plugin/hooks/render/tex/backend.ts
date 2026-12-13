// Display math MathJax cannot set (a package it lacks: physics, siunitx, ...),
// typeset by the LaTeX installed on the machine: latex, then dvipng, in a
// process of their own. Like typst, a draw never waits on it: a formula's
// picture is made in the background and the message drawn again when it is.
//
// Every formula is held to safety.ts first, and latex runs with shell escape
// off and kpathsea's paranoid file access, in a folder of its own inside
// mathterm's cache folder, its files capped in size.

import { blockCells, MIN_READABLE, type Grid } from '../../geometry'
import { EXTRA_PATH } from '../../host'
import { toBase64 } from '../base64'
import { hash } from '../hash'
import { encodePng, readPng } from '../png'
import type { BlockRenderer } from '../renderer'
import { isFailure, TOO_WIDE, tooLarge, type Rendered, type RenderFailure } from '../result'
import { Limiter } from '../typst/limit'
import { Memo } from '../typst/memo'
import { complaint, dpiFor, texDocument, type TexDocument } from './document'
import { unsafe } from './safety'

/** What a process run answers. */
export type RunResult = { exitCode: number; stdout: string; stderr: string }

/** Runs `argv` with `stdin` and environment `env`; the hooks module builds it from `$.process.run`. */
export type TexRun = (argv: string[], stdin: string, env: Record<string, string>) => Promise<RunResult>

/** What the TeX backend keeps between draws, for as long as the module is loaded. */
export class TexCache {
  /** Every compile, by its key: the picture's pixels, or why there are none. */
  readonly runs = new Memo<Picture>()
  /** latex processes at once, across every draw. */
  readonly slots = new Limiter(2)
}

/** A compiled formula: its PNG's pixels. */
type Picture = { rgba: Uint8Array; width: number; height: number }

export type TexOptions = {
  run: TexRun
  readBase64: (path: string) => Promise<string>
  cache: TexCache
  /** Where latex works and its pictures are kept. */
  cacheDir: string
  grid: Grid
  document: TexDocument
}

// Compiles the document on stdin in the cache folder `$2` at `$3` dpi into
// `$1.png`, unless a session already made it. The work is done in a folder
// of this process's own, which kpathsea's paranoid setting keeps latex
// inside (no `..`, no absolute paths), so a job can neither touch another's
// files nor the pictures already made; the picture is moved into place
// whole. Every file a job writes is capped at FILE_BLOCKS 512-byte blocks.
// On failure, the log goes to stdout for its complaint. The job's folder is
// removed.
const FILE_BLOCKS = 40960
const COMPILE = String.raw`
set -u
PATH="$PATH:${EXTRA_PATH}"
cd "$2" || exit 3
key="$1"; dpi="$3"; job="$1.$$"
[ -s "$key.png" ] && exit 0
ulimit -f ${FILE_BLOCKS} 2>/dev/null
mkdir "$job" || exit 3
trap 'rm -rf "$job"' EXIT
cd "$job" || exit 3
cat > job.tex
if ! latex -no-shell-escape -interaction=nonstopmode -halt-on-error job.tex > /dev/null 2>&1; then
  cat job.log 2>/dev/null
  exit 1
fi
dvipng -q -T tight -D "$dpi" -bg Transparent -o job.png job.dvi > /dev/null 2>&1 || exit 2
mv -f job.png "../$key.png"
`

// kpathsea's paranoid setting: no reading or writing dotfiles, files above
// the working folder, or absolute paths outside TeX's own trees.
const PARANOID = { openin_any: 'p', openout_any: 'p', shell_escape: 'f' }

/** `rgba` placed in the middle of a fresh picture `columns` x `rows` cells, as a PNG. */
function inCells(picture: Picture, grid: Grid, columns: number, rows: number): Rendered {
  const width = Math.round(columns * grid.cellWidth * grid.pxPerPt)
  const height = Math.round(rows * grid.cellHeight * grid.pxPerPt)
  const out = new Uint8Array(width * height * 4)
  const [x0, y0] = [Math.round((width - picture.width) / 2), Math.round((height - picture.height) / 2)]
  for (let y = 0; y < picture.height; y++) {
    const to = y0 + y
    if (to < 0 || to >= height) continue
    for (let x = 0; x < picture.width; x++) {
      const at = x0 + x
      if (at < 0 || at >= width) continue
      out.set(picture.rgba.subarray((y * picture.width + x) * 4, (y * picture.width + x) * 4 + 4), (to * width + at) * 4)
    }
  }
  return { picture: { png: toBase64(encodePng(out, width, height)) }, columns, rows }
}

export type TexBackend = {
  /** What is already known for `body` at `maxColumns`, if anything: a picture, or why there is none. */
  ready(body: string, maxColumns: number): Promise<Rendered | RenderFailure | undefined>
  /** `body` compiled (at its natural size, then smaller if it must be) and placed. */
  render(body: string, maxColumns: number): Promise<Rendered | RenderFailure>
}

export function createTexBackend({ run, readBase64, cache, cacheDir, grid, document }: TexOptions): TexBackend {
  const { pxPerPt } = grid
  // A picture at `scale`, by the document and the resolution that make it.
  async function locate(body: string, scale: number) {
    const source = texDocument(body, document)
    const dpi = dpiFor(grid.xHeight, pxPerPt, scale)
    const key = await hash(JSON.stringify(['tex', source, dpi]))
    return { source, dpi, key }
  }

  async function compile(body: string, scale: number): Promise<Picture | RenderFailure> {
    const refused = unsafe(body)
    if (refused) return { error: `not sent to LaTeX: ${refused}`, skipped: true }
    const { source, dpi, key } = await locate(body, scale)
    return cache.runs.once(key, async () => {
      const result = await cache.slots.run(() => run(['/bin/sh', '-c', COMPILE, 'mathterm-tex', key, cacheDir, String(dpi)], source, PARANOID))
      if (result.exitCode === 1) return { error: `LaTeX: ${complaint(result.stdout)}` }
      if (result.exitCode !== 0) return { error: `LaTeX could not be run (exit ${result.exitCode})` }
      try {
        const bytes = Uint8Array.from(atob(await readBase64(`${cacheDir}/${key}.png`)), c => c.charCodeAt(0))
        return readPng(bytes)
      } catch (error) {
        return { error: `LaTeX's picture could not be read: ${error instanceof Error ? error.message : String(error)}` }
      }
    })
  }

  // The picture in whole cells, with room around it, as display math is.
  const cellsOf = (picture: Picture) => blockCells(grid, picture.width / pxPerPt, picture.height / pxPerPt)

  function placed(picture: Picture): Rendered | RenderFailure {
    const { columns, rows } = cellsOf(picture)
    return tooLarge(columns, rows) ?? inCells(picture, grid, columns, rows)
  }

  // The scale `picture`, made at its natural size, must be made at to fit `maxColumns`, or why it cannot.
  function fitting(picture: Picture, maxColumns: number): number | RenderFailure {
    if (cellsOf(picture).columns <= maxColumns) return 1
    const scale = (0.99 * (maxColumns - 1) * grid.cellWidth * pxPerPt) / picture.width
    return scale < MIN_READABLE ? TOO_WIDE : scale
  }

  return {
    async ready(body, maxColumns) {
      if (unsafe(body)) return compile(body, 1) as Promise<RenderFailure>
      const natural = cache.runs.get((await locate(body, 1)).key)
      if (!natural || isFailure(natural)) return natural
      const scale = fitting(natural, maxColumns)
      if (typeof scale !== 'number') return scale
      if (scale === 1) return placed(natural)
      const smaller = cache.runs.get((await locate(body, scale)).key)
      return smaller && (isFailure(smaller) ? smaller : placed(smaller))
    },

    async render(body, maxColumns) {
      const natural = await compile(body, 1)
      if (isFailure(natural)) return natural
      const scale = fitting(natural, maxColumns)
      if (typeof scale !== 'number') return scale
      if (scale === 1) return placed(natural)
      const smaller = await compile(body, scale)
      return isFailure(smaller) ? smaller : placed(smaller)
    },
  }
}

/**
 * Display math through `tex` when `first` (MathJax) cannot set it: MathJax's
 * answer whenever it has one, or a failure for size, which TeX would not
 * mend; otherwise TeX's, at once if it is known, else made in the
 * background, `redraw` called when it is. Where TeX fails too, MathJax's
 * complaint and TeX's are both kept.
 */
export function withTex(first: BlockRenderer, tex: TexBackend, redraw: () => void): BlockRenderer {
  return async (body, maxColumns, zoom) => {
    const drawn = await first(body, maxColumns, zoom)
    if (!drawn || !isFailure(drawn) || drawn === TOO_WIDE || drawn.error.startsWith('too large')) return drawn
    const both = (failure: RenderFailure): RenderFailure => ({ error: `${drawn.error}; ${failure.error}` })
    const ready = await tex.ready(body, maxColumns)
    if (ready) return isFailure(ready) ? both(ready) : ready
    void tex.render(body, maxColumns).then(redraw, redraw)
    return undefined
  }
}
