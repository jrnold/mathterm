// What mathterm infers about the machine it runs on, from facts the hooks module
// gathers: where the cache lives, whether the terminal shows images, which
// typst is installed, which theme applies. Pure: facts in, decisions out.

import type { Theme } from './look'
import type { Settings } from './settings'

/** The facts the hooks module reads once per load. */
export type Machine = {
  home: string
  /** `uname -s`: `Darwin`, `Linux`, ... */
  os: string
  env: { XDG_CACHE_HOME?: string; TERM?: string; TERM_PROGRAM?: string; KITTY_WINDOW_ID?: string; TMUX?: string }
}

/** Where rendered pictures and measurements are kept: the platform's cache folder. */
export function cacheDir({ home, os, env }: Machine) {
  if (os === 'Darwin') return `${home}/Library/Caches/mathterm`
  return `${env.XDG_CACHE_HOME || `${home}/.cache`}/mathterm`
}

/** How many files the cache keeps; past it, the oldest go, to be drawn again when needed. */
const CACHE_FILES = 4000

/** The command that removes all but the newest `keep` files of the cache folder. */
export function pruneCommand(cacheDir: string, keep = CACHE_FILES) {
  const script = 'cd "$1" 2>/dev/null || exit 0; ls -t | tail -n +"$2" | while IFS= read -r f; do rm -f -- "$f"; done'
  return ['/bin/sh', '-c', script, 'prune', cacheDir, String(keep + 1)]
}

/**
 * Whether the terminal draws Claude Code's images: the kitty graphics protocol
 * with Unicode placeholders, which kitty and Ghostty (cmux included) have, and
 * which tmux does not pass through.
 */
export function showsImages({ env }: Machine) {
  if (env.TMUX) return false
  return env.TERM === 'xterm-kitty' || Boolean(env.KITTY_WINDOW_ID) || env.TERM_PROGRAM === 'ghostty'
}

/**
 * Why mathterm draws no pictures here, if it does not: the `images` setting
 * says never, or, on `auto`, the terminal shows none.
 */
export function whyNoPictures(images: Settings['images'], machine: Machine): string | undefined {
  if (images === 'never') return 'images is set to never in /config'
  if (images === 'always' || showsImages(machine)) return undefined
  return machine.env.TMUX ? 'pictures do not pass through tmux' : 'this terminal shows no pictures (mathterm needs kitty or Ghostty)'
}

/** The oldest typst mathterm works with: mathterm.typ and the command line it runs are checked against 0.15. */
const MIN_TYPST = [0, 15] as const

/** Whether typst blocks can be drawn here: with which typst, or why not, in words. */
export type TypstStatus = { version: string } | { unavailable: string }

/** From what `typst --version` printed (`typst 0.15.1 (...)`), or undefined when it would not run. */
export function typstFrom(stdout: string | undefined): TypstStatus {
  const needed = `typst ${MIN_TYPST.join('.')} or newer`
  const match = stdout && /typst (\d+)\.(\d+)\.(\d+)/.exec(stdout)
  if (!match) return { unavailable: `needs ${needed}, which is not installed` }
  const [major, minor] = [Number(match[1]), Number(match[2])]
  const version = `${match[1]}.${match[2]}.${match[3]}`
  if (major < MIN_TYPST[0] || (major === MIN_TYPST[0] && minor < MIN_TYPST[1])) return { unavailable: `needs ${needed}; this is typst ${version}` }
  return { version }
}

/** Whether Claude Code's `theme` setting (`dark`, `light-ansi`, `auto`, ...) follows the system's appearance: `auto`, or none set. */
export function followsSystem(setting: unknown): boolean {
  const value = String(setting ?? '')
  return !value.startsWith('light') && !value.startsWith('dark')
}

/** Claude Code's `theme` setting as light or dark; one that follows the system takes `systemIsDark`. */
export function themeFrom(setting: unknown, systemIsDark: boolean): Theme {
  if (followsSystem(setting)) return systemIsDark ? 'dark' : 'light'
  return String(setting).startsWith('light') ? 'light' : 'dark'
}

/**
 * Where TeX and utftex are commonly installed, past the PATH Claude Code was
 * started with: a terminal's login PATH has MacTeX's and Homebrew's folders,
 * an app's often does not.
 */
export const EXTRA_PATH = '/Library/TeX/texbin:/opt/homebrew/bin:/usr/local/bin:/usr/texbin'

/** The tools and folders mathterm looks for once per load, besides typst. */
export type Tools = {
  /** latex and dvipng both, and which of the wanted packages kpsewhich finds. */
  tex?: { packages: string[] }
  utftex: boolean
  /** The working folder, then the project's root (git's), where it differs: where project macros are looked for. */
  folders: string[]
}

/** The command that reports, a line each, what Tools are made of; `wanted` are package names. */
export function toolsCommand(wanted: readonly string[]) {
  const script = [
    `PATH="$PATH:${EXTRA_PATH}"`,
    'command -v latex >/dev/null 2>&1 && command -v dvipng >/dev/null 2>&1 && echo tex',
    'command -v utftex >/dev/null 2>&1 && echo utftex',
    'echo "pwd:$(pwd)"',
    'echo "root:$(git rev-parse --show-toplevel 2>/dev/null)"',
    // Each package kpsewhich finds, by name.
    'if [ $# -gt 0 ] && command -v kpsewhich >/dev/null 2>&1; then',
    '  for p in "$@"; do f=$(kpsewhich "$p.sty" 2>/dev/null) && [ -n "$f" ] && echo "pkg:$p"; done',
    'fi',
  ].join('\n')
  return ['/bin/sh', '-c', script, 'mathterm-tools', ...wanted]
}

/** What toolsCommand printed, read; nothing found where it printed nothing. */
export function toolsFrom(stdout: string | undefined): Tools {
  const lines = (stdout ?? '').split('\n').map(line => line.trim())
  const value = (prefix: string) => lines.find(line => line.startsWith(prefix))?.slice(prefix.length)
  const folders = [value('pwd:'), value('root:')].filter((folder): folder is string => Boolean(folder))
  const packages = lines.filter(line => line.startsWith('pkg:')).map(line => line.slice(4))
  return {
    ...(lines.includes('tex') && { tex: { packages } }),
    utftex: lines.includes('utftex'),
    folders: [...new Set(folders)],
  }
}
