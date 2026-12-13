// The LaTeX document a display formula is compiled in: the packages found
// installed, the person's and the project's definitions, the ink colour, and
// the formula in the display environment it needs. Pure.

/** Packages loaded for every formula when installed; mathterm asks kpsewhich which are. */
export const TEX_PACKAGES = ['amsmath', 'amssymb', 'mathtools', 'bm', 'xcolor', 'physics', 'siunitx', 'mathrsfs', 'esint']

export type TexDocument = {
  /** The packages to load, installed ones only, in this order. */
  packages: readonly string[]
  /** Macro definitions (safe ones: safety.ts), one per entry. */
  definitions: readonly string[]
  /** The ink, six hex digits. */
  color: string
}

// The amsmath environments that are display math of their own.
const ENVIRONMENT = /^\s*\\begin\s*\{\s*(align|gather|multline|flalign|alignat|equation|eqnarray)(\*?)\s*\}/

// A definition that may meet a package's own command of the same name
// (\newcommand{\abs} under physics) made to replace it, as the person meant.
function replacing(definition: string): string {
  const m = /^\\(?:new|provide)command(\*?)\s*(\{\s*\\[a-zA-Z@]+\s*\}|\\[a-zA-Z@]+)/.exec(definition)
  if (!m) return definition
  const name = m[2]!.replace(/[{}\s]/g, '')
  return `\\providecommand${m[1]}{${name}}{}${definition.replace(/^\\(?:new|provide)command/, '\\renewcommand')}`
}

/** `body`, as it goes between \begin{document} and \end{document}: in display, unnumbered. */
export function displayed(body: string): string {
  const trimmed = body.trim()
  const env = ENVIRONMENT.exec(trimmed)
  if (env) {
    // Numbered environments, unnumbered: the terminal has no equation numbers to match.
    const name = env[1]!
    return trimmed.replace(new RegExp(String.raw`\\(begin|end)\s*\{\s*${name}\*?\s*\}`, 'g'), `\\$1{${name}*}`)
  }
  if (/(?<!\\)&/.test(trimmed)) return `\\begin{align*}\n${trimmed}\n\\end{align*}`
  if (/\\\\/.test(trimmed)) return `\\begin{gather*}\n${trimmed}\n\\end{gather*}`
  return `\\[\n${trimmed}\n\\]`
}

/** The whole document for `body`. */
export function texDocument(body: string, { packages, definitions, color }: TexDocument): string {
  return [
    '\\documentclass[10pt]{article}',
    ...packages.map(p => `\\usepackage{${p}}`),
    '\\pagestyle{empty}',
    ...definitions.map(replacing),
    '\\begin{document}',
    packages.includes('xcolor') ? `\\color[HTML]{${color.toUpperCase()}}` : '',
    displayed(body),
    '\\end{document}',
    '',
  ].join('\n')
}

/**
 * The resolution that sets TeX's math at MathJax's size: Computer Modern's
 * x-height at 10pt is 4.30554pt, and the formula's should come to
 * `xHeight` points at `pxPerPt` pixels to the point.
 */
export function dpiFor(xHeight: number, pxPerPt: number, scale = 1): number {
  return Math.max(30, Math.round((scale * xHeight * pxPerPt * 72.27) / 4.30554))
}

/**
 * LaTeX's complaint, from its log: the first `! ` line, and the line after
 * it that says where, cut short; or the log's last line when it has none.
 */
export function complaint(log: string): string {
  const lines = log.split('\n')
  const at = lines.findIndex(line => line.startsWith('! '))
  if (at < 0) return lines.map(l => l.trim()).filter(Boolean).at(-1) ?? 'LaTeX failed'
  const where = lines.slice(at + 1, at + 3).find(line => /^l\.\d+/.test(line))
  return [lines[at]!.slice(2), where?.replace(/^l\.\d+\s*/, 'at: ')].filter(Boolean).join(' ').slice(0, 300)
}
