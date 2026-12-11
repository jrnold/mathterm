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

/** The most of a formula sent to LaTeX: past it, a reply is not a formula. */
export const MAX_TEX = 8000

/**
 * Why `tex` must not be compiled, if it must not: a forbidden command, a
 * name with `@` in it (LaTeX's internals), `^^` (a character spelled by its
 * code, which can spell any command), the primitive \end, or \begin{document}.
 */
export function unsafe(tex: string): string | undefined {
  if (tex.length > MAX_TEX) return `longer than ${MAX_TEX} characters`
  const forbidden = FORBIDDEN_COMMAND.exec(tex)
  if (forbidden) return `it uses \\${forbidden[1]}, which texel never sends to LaTeX`
  const internal = /\\[a-zA-Z]*@[a-zA-Z@]*/.exec(tex)
  if (internal) return `it uses ${internal[0]}, one of LaTeX's internals`
  if (tex.includes('^^')) return 'it spells a character with ^^'
  // \end ends an environment, written \end{name}; bare, it is the primitive that stops TeX.
  if (/\\end(?![a-zA-Z])(?!\s*\{)/.test(tex)) return 'it uses \\end outside an environment'
  if (/\\(?:begin|end)\s*\{\s*document\s*\}/.test(tex)) return 'it begins or ends a document'
  return undefined
}

/**
 * A macro definition (macros.ts) as it may go into the preamble: its
 * defining command is let through, its name and body are held to `unsafe`.
 */
export function unsafeDefinition(definition: string): string | undefined {
  const rest = definition.replace(/^\\(?:(?:new|renew|provide)command\*?|DeclareMathOperator\*?|def|definecolor)/, '')
  return unsafe(rest)
}
