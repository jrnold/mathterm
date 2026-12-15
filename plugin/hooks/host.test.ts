import { describe, expect, test } from 'claude-code/testing'

import { cacheDir, followsSystem, showsImages, themeFrom, toolsCommand, toolsFrom, typstFrom, whyNoPictures, type Machine } from './host'

const mac: Machine = { home: '/Users/a', os: 'Darwin', env: {} }
const linux: Machine = { home: '/home/a', os: 'Linux', env: {} }

describe('host', () => {
  test('the cache lives where the platform keeps caches', () => {
    expect(cacheDir(mac)).toBe('/Users/a/Library/Caches/mathterm')
    expect(cacheDir(linux)).toBe('/home/a/.cache/mathterm')
    expect(cacheDir({ ...linux, env: { XDG_CACHE_HOME: '/tmp/c' } })).toBe('/tmp/c/mathterm')
  })

  test('images show in kitty and Ghostty, never through tmux', () => {
    expect(showsImages({ ...mac, env: { TERM_PROGRAM: 'ghostty' } })).toBe(true)
    expect(showsImages({ ...linux, env: { TERM: 'xterm-kitty' } })).toBe(true)
    expect(showsImages({ ...mac, env: { TERM_PROGRAM: 'iTerm.app' } })).toBe(false)
    expect(showsImages({ ...mac, env: { TERM_PROGRAM: 'ghostty', TMUX: '/tmp/tmux-1/default' } })).toBe(false)
  })

  test('pictures: always, never, or where the terminal shows them; when not, why', () => {
    const iterm = { ...mac, env: { TERM_PROGRAM: 'iTerm.app' } }
    const ghostty = { ...mac, env: { TERM_PROGRAM: 'ghostty' } }
    const tmux = { ...mac, env: { TERM_PROGRAM: 'ghostty', TMUX: '/tmp/tmux-501/default' } }
    expect([whyNoPictures('auto', ghostty), whyNoPictures('always', iterm)]).toEqual([undefined, undefined])
    expect(whyNoPictures('auto', iterm)).toContain('kitty or Ghostty')
    expect(whyNoPictures('auto', tmux)).toContain('tmux')
    expect(whyNoPictures('never', ghostty)).toContain('never')
  })

  test('typst: found and recent, found and old, or missing', () => {
    expect(typstFrom('typst 0.15.1 (unknown commit)')).toEqual({ version: '0.15.1' })
    expect(typstFrom('typst 1.0.0')).toEqual({ version: '1.0.0' })
    expect(typstFrom('typst 0.14.2')).toEqual({ unavailable: 'needs typst 0.15 or newer; this is typst 0.14.2' })
    expect(typstFrom(undefined)).toEqual({ unavailable: 'needs typst 0.15 or newer, which is not installed' })
  })

  test("Claude Code's theme decides; auto follows the system", () => {
    expect(themeFrom('light-daltonized', true)).toBe('light')
    expect(themeFrom('dark-ansi', false)).toBe('dark')
    expect(themeFrom('auto', false)).toBe('light')
    expect(themeFrom(undefined, true)).toBe('dark')
    expect([followsSystem('auto'), followsSystem(undefined), followsSystem('light'), followsSystem('dark-daltonized')]).toEqual([true, true, false, false])
  })
})

describe('tools', () => {
  test('what the command printed is read back: TeX with its packages, utftex, and folders', () => {
    expect(toolsFrom('tex\nutftex\npwd:/p/sub\nroot:/p\npkg:amsmath\npkg:physics\n')).toEqual({ tex: { packages: ['amsmath', 'physics'] }, utftex: true, folders: ['/p/sub', '/p'] })
  })

  test('nothing printed is nothing found; a root that is the working folder counts once', () => {
    expect(toolsFrom(undefined)).toEqual({ utftex: false, folders: [] })
    expect(toolsFrom('pwd:/p\nroot:/p\nroot:')).toEqual({ utftex: false, folders: ['/p'] })
  })

  test('the command passes the packages as arguments, never in its script', () => {
    const argv = toolsCommand(['amsmath', 'x;rm -rf'])
    expect(argv.slice(-2)).toEqual(['amsmath', 'x;rm -rf'])
    expect(argv[2]).not.toContain('amsmath')
  })
})
