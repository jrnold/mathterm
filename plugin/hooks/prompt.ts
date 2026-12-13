// What mathterm tells the model, as a section of the system prompt: that this
// terminal typesets math, and typst blocks only where typst is there to
// render them, diagrams from packages only where they may be imported.
// Pure: what mathterm can draw with, the section's text out.

import type { Theme } from './look'

/** The section's id: a plugin's own is `<plugin>:<name>`. */
export const PROMPT_SECTION = 'mathterm:math'

export function noteText({ typst, packages, theme }: { typst: boolean; packages: boolean; theme: Theme }) {
  const lines = [
    'This terminal typesets LaTeX math in your replies (the mathterm plugin).',
    'Write inline math as \\( ... \\) and display math as \\[ ... \\] on lines of their own; $ ... $ and $$ ... $$ also work.',
    'Use math where it makes an explanation clearer, as you would in a written answer.',
  ]
  if (typst) {
    lines.push(
      packages
        ? 'A fenced ```typst block is typeset by typst and shown as a picture at the terminal\'s width: use one for a diagram (cetz, fletcher), a table or a typeset derivation.'
        : 'A fenced ```typst block is typeset by typst and shown as a picture at the terminal\'s width: use one for a table or a typeset derivation; it cannot import packages here.',
      'Its text cannot be selected or copied, so keep code, commands and anything to copy out of it.',
      `It is drawn on the terminal's ${theme} background, its text and lines in the text colour; give ${packages ? 'shapes and cetz drawings' : 'shapes'} colours that show on ${theme}.`,
      'Leave out page setup (#set page) and the text size (#set text(size: ...)): the picture is sized to fit the terminal, its text at the terminal\'s size.',
    )
    if (packages) lines.push('Give a diagram\'s lengths in em (fletcher\'s spacing and insets, a cetz canvas\'s length), so it is drawn in proportion to its text.')
  }
  return lines.join('\n')
}
