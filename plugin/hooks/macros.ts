// The project's own notation: macro definitions read out of the files a
// project keeps them in (a Quarto `_macros.tex`, a paper's preamble), so the
// math Claude writes in a project is set with that project's commands. Pure:
// text in, definitions out.
//
// Only definitions are taken, never the rest of a file: a preamble's
// \usepackage, \documentclass or prose would fail MathJax (and every formula
// with it), and would let a file reach further into LaTeX than a macro needs.

/** The files looked for, by default, in the project's folder and at its root. */
export const DEFAULT_MACRO_FILES = ['_macros.tex', 'macros.tex', 'preamble.tex', '.mathterm/macros.tex']

/** The definitions read: \newcommand and its kin, \DeclareMathOperator, \def and \definecolor. */
const DEFINING = /\\(?:(?:new|renew|provide)command\*?|DeclareMathOperator\*?|def|definecolor)(?![a-zA-Z])/g

// Where the group opening at `at` (a `{`) closes: the index after its `}`,
// or -1 when it never does. Escaped braces (`\{`) are not groups; comments
// are already gone.
function groupEnd(text: string, at: number): number {
  let depth = 0
  for (let i = at; i < text.length; i++) {
    const c = text[i]
    if (c === '\\') i++
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) return i + 1
  }
  return -1
}

// Past spaces (one line break at most, as TeX reads arguments) from `at`.
const skip = (text: string, at: number) => at + (/^[ \t]*\n?[ \t]*/.exec(text.slice(at))?.[0].length ?? 0)

// A control sequence at `at` (`\name` or `\@`): the index after it, or -1.
function commandEnd(text: string, at: number): number {
  const m = /^\\(?:[a-zA-Z@]+|.)/.exec(text.slice(at))
  return m ? at + m[0].length : -1
}

// One definition starting at `at` (its defining command): where it ends, or
// undefined when it is not one this reads whole.
function definitionEnd(text: string, at: number, command: string): number | undefined {
  let i = skip(text, at + command.length)
  const group = () => {
    i = skip(text, i)
    if (text[i] !== '{') return false
    const end = groupEnd(text, i)
    if (end < 0) return false
    i = end
    return true
  }
  const name = () => {
    i = skip(text, i)
    if (text[i] === '{') return group()
    const end = commandEnd(text, i)
    if (end < 0) return false
    i = end
    return true
  }
  const options = () => {
    for (i = skip(text, i); text[i] === '['; i = skip(text, i)) {
      const end = text.indexOf(']', i)
      if (end < 0) return false
      i = end + 1
    }
    return true
  }
  const bare = command.replace(/\*$/, '')
  if (bare === '\\definecolor') {
    if (!group() || !group() || !group()) return undefined
  } else if (bare === '\\def') {
    if (!name()) return undefined
    // The parameter text (#1#2, or delimited) runs up to the body's brace.
    const body = text.indexOf('{', i)
    if (body < 0 || /[\n%]/.test(text.slice(i, body))) return undefined
    i = body
    if (!group()) return undefined
  } else {
    if (!name() || !options() || !group()) return undefined
  }
  return i
}

/** Every definition in `text` that reads whole, in order, comments left out. */
export function extractDefinitions(text: string): string[] {
  // Comments first, so a commented-out definition is not one; `\%` is a percent sign.
  const uncommented = text.replace(/(?<!\\)%.*$/gm, '')
  const out: string[] = []
  let taken = 0
  for (const m of uncommented.matchAll(DEFINING)) {
    // Inside a definition already taken (a \def in a \newcommand's body): part of it.
    if (m.index < taken) continue
    const end = definitionEnd(uncommented, m.index, m[0])
    if (end === undefined) continue
    out.push(uncommented.slice(m.index, end))
    taken = end
  }
  return out
}

/** The names a `projectMacros` setting lists: comma- or space-separated, empty for none. */
export function macroFileNames(setting: string | undefined): string[] {
  if (setting === undefined) return DEFAULT_MACRO_FILES
  return setting
    .split(/[,\s]+/)
    .map(name => name.trim())
    // A name is a path inside the project: nothing absolute, nothing above it.
    .filter(name => name && !name.startsWith('/') && !name.split('/').includes('..'))
}

/** The files to read, nearest first: each name in the working folder, then at the project's root. */
export function macroFiles(folders: readonly string[], names: readonly string[]): string[] {
  const seen = new Set<string>()
  for (const folder of folders) for (const name of names) seen.add(`${folder.replace(/\/+$/, '')}/${name}`)
  return [...seen]
}

/**
 * Whether `path`, a file's real path (links resolved), lies inside one of
 * `folders`, theirs resolved too: a macro file linked from outside the
 * project (into a home folder's secrets) is not the project's.
 */
export function isInside(path: string, folders: readonly string[]): boolean {
  return folders.some(folder => path.startsWith(`${folder.replace(/\/+$/, '')}/`))
}
