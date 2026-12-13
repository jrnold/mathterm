import { describe, expect, test } from 'claude-code/testing'

import type { Rendered } from '../result'
import type { TypstJob } from '../renderer'
import { createTypstBackend, TypstCache, typstBlocks, type Io } from './backend'
import type { Compiler } from './compiler'
import type { TypstStyle } from './program'

const style: TypstStyle = { grid: { cellWidth: 8, cellHeight: 17, xHeight: 7.15, baseline: 13.14, pxPerPt: 3 }, color: 'e6e6e6', scale: 1 }

// A PNG's first 24 bytes, for a picture `columns` x `rows` cells: 24 px to
// a column, 51 to a row of a cell 17pt tall and 8pt wide.
function png(columns: number, rows: number) {
  const bytes = new Uint8Array(24)
  const view = new DataView(bytes.buffer)
  view.setUint32(16, columns * 24)
  view.setUint32(20, rows * 51)
  return btoa(String.fromCharCode(...bytes))
}

/** Files in memory, and a compiler that draws every block `size` cells; `failWith` makes runs fail instead. */
function world({ id = 'test', size = [4, 2] as [number, number] } = {}) {
  const disk = new Map<string, string>()
  const calls = { compile: 0, read: 0 }
  const compiledTo: string[] = []
  let fail: (() => Promise<{ error: string }> | undefined) | undefined
  const io: Io = {
    exists: async path => disk.has(path),
    readBase64: async path => (calls.read++, disk.get(path)!),
    rename: async (from, to) => {
      disk.set(to, disk.get(from)!)
      disk.delete(from)
    },
  }
  const compiler: Compiler = {
    id,
    async compile(_, out) {
      calls.compile++
      compiledTo.push(out)
      const failure = fail?.()
      if (failure) return failure
      disk.set(out, png(...size))
      return undefined
    },
  }
  return {
    disk,
    calls,
    compiledTo,
    failWith: (f: typeof fail) => (fail = f),
    backend: (cache = new TypstCache(), c: Compiler = compiler, allowPackages = true, scale = 1) =>
      createTypstBackend({ io, compiler: c, cache, style: { ...style, scale }, cacheDir: '/cache', allowPackages }),
    compiler,
  }
}

const block = (maxColumns = 80) => ({ typst: 'figure', maxColumns }) as const

describe('typst backend', () => {
  test('ready answers nothing before a run, and everything after one', async () => {
    const { backend, calls } = world()
    const b = backend()
    expect(await b.ready(block())).toBe(undefined)
    expect(await b.render(block())).toMatchObject({ columns: 4, rows: 2 })
    expect(await b.ready(block())).toMatchObject({ columns: 4, rows: 2 })
    expect(calls.compile).toBe(1)
  })

  test('a picture already on disk is known without a run, and read once', async () => {
    const { backend, calls } = world()
    await backend().render(block())
    const later = backend(new TypstCache())
    expect(await later.ready(block())).toMatchObject({ columns: 4 })
    expect(await later.ready(block())).toMatchObject({ columns: 4 })
    expect(calls.compile).toBe(1)
    expect(calls.read).toBe(2)
  })

  test("typst's own error is kept: the same source is not run again", async () => {
    const { backend, calls, failWith } = world()
    failWith(() => Promise.resolve({ error: 'error: unclosed delimiter' }))
    const b = backend()
    expect(await b.render(block())).toEqual({ error: 'error: unclosed delimiter' })
    expect(await b.ready(block())).toEqual({ error: 'error: unclosed delimiter' })
    await b.render(block())
    expect(calls.compile).toBe(1)
  })

  test('a run cut short is forgotten and tried again, but not forever', async () => {
    const { backend, calls, failWith } = world()
    failWith(() => Promise.reject(new Error('interrupted')) as never)
    const b = backend()
    expect(await b.render(block())).toEqual({ error: 'Error: interrupted' })
    expect(await b.ready(block())).toBe(undefined)
    expect(await b.render(block())).toEqual({ error: 'Error: interrupted' })
    expect(await b.ready(block())).toEqual({ error: 'Error: interrupted' })
    await b.render(block())
    expect(calls.compile).toBe(2)
  })

  test('a block drawn at its natural size is reused at any width it fits', async () => {
    const { backend, calls } = world({ size: [10, 3] })
    const b = backend()
    await b.render(block(80))
    expect(await b.ready(block(40))).toMatchObject({ columns: 10 })
    expect(await b.ready(block(8))).toBe(undefined)
    expect(calls.compile).toBe(1)
  })

  test('the compiler is part of every key: another typst never serves its pictures', async () => {
    const { backend, compiler, disk } = world()
    await backend().render(block())
    await backend(new TypstCache(), { ...compiler, id: 'other typst' }).render(block())
    expect([...disk.keys()].filter(path => path.endsWith('.png'))).toHaveLength(2)
  })

  test('a block at another scale is another picture, made at its own ppi', async () => {
    const { backend, disk, calls } = world()
    await backend().render(block())
    await backend(new TypstCache(), undefined, true, 1.5).render(block())
    expect(calls.compile).toBe(2)
    expect([...disk.keys()].filter(path => path.endsWith('.png'))).toHaveLength(2)
  })

  test('a picture covers the cells its pixels make, at any scale: 24 px to a column', async () => {
    const { backend } = world({ size: [30, 6] })
    expect(await backend(new TypstCache(), undefined, true, 2).render(block())).toMatchObject({ columns: 30, rows: 6 })
  })

  test('a figure wider than its layout width is reused at any terminal width it fits, not past it', async () => {
    const { backend, calls } = world({ size: [30, 3] })
    const b = backend()
    await b.render({ typst: 'figure', maxColumns: 20, fitColumns: 100 })
    expect(await b.ready({ typst: 'figure', maxColumns: 20, fitColumns: 40 })).toMatchObject({ columns: 30 })
    expect(await b.ready({ typst: 'figure', maxColumns: 20, fitColumns: 25 })).toBe(undefined)
    expect(calls.compile).toBe(1)
  })

  test('with packages off, a block importing one is skipped, never run; others are drawn', async () => {
    const { backend, calls } = world()
    const b = backend(new TypstCache(), undefined, false)
    const importing = { typst: '#import "@preview/cetz:0.4.2"', maxColumns: 80 } as const
    const skipped = { error: 'it imports a package, and typstPackages is off in /config', skipped: true }
    expect(await b.ready(importing)).toEqual(skipped)
    expect(await b.render(importing)).toEqual(skipped)
    expect(calls.compile).toBe(0)
    expect(await b.render(block())).toMatchObject({ columns: expect.any(Number) })
  })

  test('a picture is made under a name of its own and moved into place whole', async () => {
    const { backend, disk, compiledTo } = world()
    const drawn = (await backend().render(block())) as Rendered
    expect(compiledTo[0]).toMatch(/\.png\.\w+\.part$/)
    expect('file' in drawn.picture && disk.has(drawn.picture.file)).toBe(true)
    expect([...disk.keys()].some(path => path.endsWith('.part'))).toBe(false)
  })
})

describe('typstBlocks', () => {
  // The jobs a draw asks of a backend that has nothing ready.
  async function jobs(maxWidth: number, ...columns: number[]) {
    const asked: TypstJob[] = []
    const backend = { ready: async () => undefined, render: async (job: TypstJob) => (asked.push(job), { error: 'unused' }) }
    const draw = typstBlocks(backend, maxWidth, () => {})
    for (const c of columns) await draw('x', c, 1.5)
    return asked
  }

  test('laid out at most typstMaxWidth wide; a figure may use the terminal, counted past that in steps of ten', async () => {
    expect(await jobs(120, 100, 203, 209)).toEqual([
      { typst: 'x', maxColumns: 100, fitColumns: 100, zoom: 1.5 },
      { typst: 'x', maxColumns: 120, fitColumns: 200, zoom: 1.5 },
      { typst: 'x', maxColumns: 120, fitColumns: 200, zoom: 1.5 },
    ])
  })
})
