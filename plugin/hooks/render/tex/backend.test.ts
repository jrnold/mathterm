import { describe, expect, test } from 'claude-code/testing'

import { toBase64 } from '../base64'
import { decodePng, encodePng } from '../png'
import type { BlockRenderer } from '../renderer'
import { TOO_WIDE, type Rendered, type RenderFailure } from '../result'
import { createTexBackend, TexCache, withTex, type RunResult } from './backend'

const grid = { cellWidth: 7.727, cellHeight: 17, xHeight: 7.08, baseline: 13.136, pxPerPt: 3 }
const document = { packages: ['amsmath', 'xcolor'], definitions: [], color: '000000' }

// A picture dvipng might have made: `width` x `height`, opaque black.
function png(width: number, height: number) {
  const rgba = new Uint8Array(width * height * 4)
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255
  return toBase64(encodePng(rgba, width, height))
}

function texWith(answer: (argv: string[]) => RunResult, size: [number, number] = [90, 60]) {
  const runs: { argv: string[]; stdin: string; env: Record<string, string> }[] = []
  const backend = createTexBackend({
    run: async (argv, stdin, env) => (runs.push({ argv, stdin, env }), answer(argv)),
    readBase64: async () => png(...size),
    cache: new TexCache(),
    cacheDir: '/cache',
    grid,
    document,
  })
  return { backend, runs }
}

const ok = () => ({ exitCode: 0, stdout: '', stderr: '' })

// `png` with the size its header gives rewritten: the pixels it holds stay as they were.
function sized(png: Uint8Array, width: number, height: number) {
  const out = png.slice()
  const view = new DataView(out.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return out
}

// Lets work already under way, which waits on nothing but promises, run to its end.
async function drained() {
  for (let i = 0; i < 50; i++) await Promise.resolve()
}

describe('TeX backend', () => {
  test('a picture that cannot be read, or too large to, is a failure, not a throw', async () => {
    const huge = createTexBackend({
      run: async () => ok(),
      readBase64: async () => toBase64(sized(encodePng(new Uint8Array(4), 1, 1), 100_000, 100_000)),
      cache: new TexCache(),
      cacheDir: '/cache',
      grid,
      document,
    })
    expect(await huge.render('\\dv{f}{x}', 100)).toEqual({ error: expect.stringContaining('too large to read: 100000 x 100000 pixels') })
    const garbled = createTexBackend({ run: async () => ok(), readBase64: async () => 'AAAA', cache: new TexCache(), cacheDir: '/cache', grid, document })
    expect(await garbled.render('\\dv{f}{x}', 100)).toEqual({ error: expect.stringContaining('not a PNG') })
  })

  test('latex works in a folder of its own, its files capped in size', async () => {
    const { backend, runs } = texWith(ok)
    await backend.render('\\dv{f}{x}', 100)
    const script = runs[0]!.argv[2]!
    expect(script).toContain('mkdir "$job"')
    expect(script).toContain('cd "$job"')
    expect(script).toMatch(/ulimit -f \d+/)
    expect(script).toContain('mv -f job.png "../$key.png"')
  })

  test('a formula is compiled once, paranoid, and placed in whole cells', async () => {
    const { backend, runs } = texWith(ok)
    const drawn = (await backend.render('\\dv{f}{x}', 100)) as Rendered
    expect(runs).toHaveLength(1)
    expect(runs[0]!.stdin).toContain('\\dv{f}{x}')
    expect(runs[0]!.env).toEqual({ openin_any: 'p', openout_any: 'p', shell_escape: 'f' })
    const { width, height } = decodePng(Uint8Array.from(atob((drawn.picture as { png: string }).png), c => c.charCodeAt(0)))
    expect([width, height]).toEqual([Math.round(drawn.columns * grid.cellWidth * 3), drawn.rows * grid.cellHeight * 3])
    // Known now, without a run.
    expect(await backend.ready('\\dv{f}{x}', 100)).toEqual(drawn)
    await backend.render('\\dv{f}{x}', 100)
    expect(runs).toHaveLength(1)
  })

  test("LaTeX's error is the failure, kept, not run again", async () => {
    const { backend, runs } = texWith(() => ({ exitCode: 1, stdout: '! Undefined control sequence.\nl.5 \\nope', stderr: '' }))
    expect(await backend.render('\\nope', 100)).toEqual({ error: 'LaTeX: Undefined control sequence. at: \\nope' })
    await backend.render('\\nope', 100)
    expect(runs).toHaveLength(1)
  })

  test('an unsafe formula never reaches LaTeX', async () => {
    const { backend, runs } = texWith(ok)
    expect(await backend.render('\\input{/etc/passwd}', 100)).toMatchObject({ skipped: true, error: expect.stringContaining('\\input') })
    expect(await backend.ready('\\input{/etc/passwd}', 100)).toMatchObject({ skipped: true })
    expect(runs).toHaveLength(0)
  })

  test('too wide at its natural size, it is made again smaller; too wide to read, it fails', async () => {
    const { backend, runs } = texWith(ok, [900, 60])
    expect(await backend.render('x', 30)).toMatchObject({ columns: expect.any(Number) })
    expect(runs).toHaveLength(2)
    expect(runs[1]!.argv.at(-1)).not.toBe(runs[0]!.argv.at(-1))
    const narrow = texWith(ok, [900, 60]).backend
    expect(await narrow.render('x', 8)).toEqual(TOO_WIDE)
  })
})

describe('withTex', () => {
  const failing = (error: string): BlockRenderer => async () => ({ error })

  test("MathJax's picture is used whenever there is one; size failures are not sent on", async () => {
    const { backend, runs } = texWith(ok)
    const picture: Rendered = { picture: { png: '' }, columns: 1, rows: 1 }
    expect(await withTex(async () => picture, backend, () => {})('x', 100)).toBe(picture)
    expect(await withTex(async () => TOO_WIDE, backend, () => {})('x', 100)).toBe(TOO_WIDE)
    expect(runs).toHaveLength(0)
  })

  test('what MathJax cannot set goes to TeX in the background, drawn again when done', async () => {
    const { backend } = texWith(ok)
    let redrawn = 0
    const blocks = withTex(failing('Undefined control sequence \\dv'), backend, () => redrawn++)
    expect(await blocks('\\dv{f}{x}', 100)).toBeUndefined()
    // The compile under way, shared by the cache; then the redraw it calls.
    await backend.render('\\dv{f}{x}', 100)
    await drained()
    expect(redrawn).toBe(1)
    expect(await blocks('\\dv{f}{x}', 100)).toMatchObject({ columns: expect.any(Number) })
  })

  test('failing both, it says why for each', async () => {
    const { backend } = texWith(() => ({ exitCode: 1, stdout: '! Missing $ inserted.', stderr: '' }))
    const blocks = withTex(failing('Missing close brace'), backend, () => {})
    await backend.render('\\oops', 100)
    expect(((await blocks('\\oops', 100)) as RenderFailure).error).toBe('Missing close brace; LaTeX: Missing $ inserted.')
  })
})
