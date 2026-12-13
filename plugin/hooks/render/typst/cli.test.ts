import { describe, expect, test } from 'claude-code/testing'

import { cliCompiler, type Run } from './cli'
import { Limiter } from './limit'
import type { Program } from './program'

const block: Program = { source: '#import "/mathterm.typ": *\n#typst-block[\nhi\n]\n', inputs: { foreground: 'e6e6e6', 'max-columns': '80' }, ppi: 223.5 }

function compiler(answer: { exitCode: number; stderr?: string }) {
  const runs: { argv: string[]; stdin: string }[] = []
  const run: Run = async (argv, stdin) => {
    runs.push({ argv, stdin })
    return { stdout: '', stderr: '', ...answer }
  }
  return { typst: cliCompiler({ run, limiter: new Limiter(4), libDir: '/lib', version: '0.15.1', libraryHash: 'abc' }), runs }
}

describe('cliCompiler', () => {
  test("compile: the source on stdin, the inputs as flags, PNG at the program's ppi, named whatever the file is called", async () => {
    const { typst, runs } = compiler({ exitCode: 0 })
    expect(await typst.compile(block, '/out.png.x1.part')).toBe(undefined)
    const [{ argv, stdin }] = runs as [{ argv: string[]; stdin: string }]
    expect(stdin).toBe(block.source)
    expect(argv).toEqual([
      'typst', 'compile', '--root', '/lib',
      '--input', 'foreground=e6e6e6', '--input', 'max-columns=80',
      '--format', 'png', '--ppi', '223.5', '-', '/out.png.x1.part',
    ])
  })

  test("typst's error is its first lines, never transient", async () => {
    const { typst } = compiler({ exitCode: 1, stderr: 'error: unclosed delimiter\n  ┌─ <stdin>:1' })
    expect(await typst.compile(block, '/out.png')).toEqual({ error: 'error: unclosed delimiter\n  ┌─ <stdin>:1' })
  })

  test("the error starts at typst's `error:`, past a package's download progress", async () => {
    const stderr = 'downloading @preview/fletcher:0.5.8\nerror: unknown variable: nod\n  ┌─ <stdin>:3'
    expect(await compiler({ exitCode: 1, stderr }).typst.compile(block, '/out.png')).toEqual({ error: 'error: unknown variable: nod\n  ┌─ <stdin>:3' })
  })

  test('its id names everything of its own that changes its output; the ppi is the program\'s', () => {
    expect(compiler({ exitCode: 0 }).typst.id).toBe('typst-cli 0.15.1 mathterm.typ abc')
  })
})
