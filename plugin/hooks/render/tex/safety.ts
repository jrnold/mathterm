// What may go to the LaTeX installed on the machine. A formula comes from the
// model's reply, and LaTeX can read any file it can name and write where it
// runs, so a formula that reaches for the file system, the shell, or the
// machinery to spell such a command indirectly is never compiled. latex
// itself runs with shell escape off and kpathsea's paranoid file access
// (texDocument's caller), so this is the first of two walls, not the only one.
// Pure.

/**
 * Control sequences a formula never needs and a hostile one would: file and
 * terminal I/O, the shell, packages and document structure, and the ways to
 * build or alias a command name (\csname, \catcode, \def, \let), with which
 * any of the rest could be spelled without being written.
 */
const FORBIDDEN = [
  // Files.
  'input', 'include', 'includeonly', 'InputIfFileExists', 'IfFileExists', 'openin', 'openout', 'read', 'readline',
  'write', 'immediate', 'newread', 'newwrite', 'closein', 'closeout', 'verbatiminput', 'lstinputlisting',
  'includegraphics', 'includepdf', 'filecontents', 'jobname',
  // The shell and engines' escapes.
  'write18', 'ShellEscape', 'directlua', 'latelua', 'luaexec', 'pdfshellescape', 'special',
  // Packages and the document around the formula.
  'usepackage', 'RequirePackage', 'documentclass', 'makeatletter', 'makeatother', 'shipout', 'output',
  'batchmode', 'nonstopmode', 'scrollmode', 'errorstopmode', 'everyjob', 'everyeof', 'everypar', 'everymath', 'everydisplay',
  // Building and aliasing command names.
  'csname', 'endcsname', 'catcode', 'uccode', 'lccode', 'scantokens', 'def', 'edef', 'gdef', 'xdef', 'global',
  'let', 'futurelet', 'expandafter', 'afterassignment', 'aftergroup',
  // LaTeX's and expl3's own ways to the same: a name from text, or syntax in which one is.
  'UseName', 'ExpandArgs', 'NewCommandCopy', 'RenewCommandCopy', 'DeclareCommandCopy', 'ExplSyntaxOn', 'ExplSyntaxOff',
  'ProvidesExplPackage', 'primitive', 'pdfprimitive',
  // pdfTeX's primitives that read a file's bytes, size or date into the page.
  'pdffiledump', 'filedump', 'pdfmdfivesum', 'mdfivesum', 'pdffilesize', 'filesize', 'pdffilemoddate', 'filemoddate',
]

const FORBIDDEN_COMMAND = new RegExp(String.raw`\\(${FORBIDDEN.join('|')})(?![a-zA-Z])`)

/**
 * The environments a formula may open, each also starred: amsmath's and
 * mathtools' display and matrix environments, cases, arrays. Any other is
 * refused: an environment is a command looked up by name, so \begin{x} is
 * how a forbidden one (filecontents, which writes a file) would be reached.
 */
const ENVIRONMENTS = new Set([
  'equation', 'align', 'alignat', 'flalign', 'gather', 'multline', 'eqnarray', 'subequations',
  'split', 'aligned', 'alignedat', 'gathered', 'lgathered', 'rgathered', 'multlined',
  'cases', 'dcases', 'rcases', 'drcases',
  'matrix', 'pmatrix', 'bmatrix', 'Bmatrix', 'vmatrix', 'Vmatrix',
  'smallmatrix', 'psmallmatrix', 'bsmallmatrix', 'Bsmallmatrix', 'vsmallmatrix', 'Vsmallmatrix',
  'array', 'subarray', 'tabular', 'CD',
])

// \begin or \end, and the name written after it, if it is written as {name}.
const ENVIRONMENT_USE = /\\(begin|end)(?![a-zA-Z])(?:\s*\{\s*([a-zA-Z]+)\*?\s*\})?/g

// Why the environments `tex` opens and closes are not all ones a formula
// may: a name not written out (\begin\x, \begin{#1}), which a macro could
// spell as any, or one not on the list.
function unsafeEnvironment(tex: string): string | undefined {
  for (const [use, command, name] of tex.matchAll(ENVIRONMENT_USE)) {
    if (name === undefined) return command === 'end' ? 'it uses \\end outside an environment' : `it uses \\${command} without an environment's name`
    if (name === 'document') return 'it begins or ends a document'
    if (!ENVIRONMENTS.has(name)) return `it uses ${use.replace(/\s+/g, '')}, an environment mathterm never sends to LaTeX`
  }
  return undefined
}

/** The most of a formula sent to LaTeX: past it, a reply is not a formula. */
export const MAX_TEX = 8000

/**
 * Why `tex` must not be compiled, if it must not: a forbidden command, a
 * name with `@` in it (LaTeX's internals), `^^` (a character spelled by its
 * code, which can spell any command), or an environment not on the list
 * (the primitive \end and \begin{document} among them).
 */
export function unsafe(tex: string): string | undefined {
  if (tex.length > MAX_TEX) return `longer than ${MAX_TEX} characters`
  const forbidden = FORBIDDEN_COMMAND.exec(tex)
  if (forbidden) return `it uses \\${forbidden[1]}, which mathterm never sends to LaTeX`
  const internal = /\\[a-zA-Z]*@[a-zA-Z@]*/.exec(tex)
  if (internal) return `it uses ${internal[0]}, one of LaTeX's internals`
  if (tex.includes('^^')) return 'it spells a character with ^^'
  // \end ends an environment, written \end{name}; bare, it is the primitive that stops TeX.
  return unsafeEnvironment(tex)
}

/**
 * A macro definition (macros.ts) as it may go into the preamble: its
 * defining command is let through, its name and body are held to `unsafe`.
 */
export function unsafeDefinition(definition: string): string | undefined {
  const rest = definition.replace(/^\\(?:(?:new|renew|provide)command\*?|DeclareMathOperator\*?|def|definecolor)/, '')
  return unsafe(rest)
}
