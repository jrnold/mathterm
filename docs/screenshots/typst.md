```typst
#import "@preview/fletcher:0.5.8": diagram, node, edge
#let accent = rgb("#5a8fbd")
#let chip(body) = box(fill: accent.transparentize(55%), inset: (x: 0.4em, y: 0.15em), radius: 0.4em, body)

#grid(columns: (1fr, auto),
  text(size: 1.6em, weight: "bold")[mathterm 0.2 is out],
  align(right + horizon, text(size: 1.3em)[#chip[public] #chip[MIT] #chip[github.com/jrnold/mathterm]]),
)
Typeset math in Claude Code's terminal. This whole reply is a single typst block: headings, a table, a diagram and math, laid out at the terminal's width and drawn as one picture.

#grid(columns: (1.1fr, 1fr), column-gutter: 2em,
  [
    == How a reply becomes pictures
    #diagram(spacing: (1.6em, 1em), node-stroke: 0.06em, node-corner-radius: 0.2em, {
      node((0, 1), [reply]); node((1, 1), [parse]); node((2, 1), [layout])
      node((3, 0), [MathJax]); node((3, 1), [LaTeX]); node((3, 2), [typst])
      node((4, 1), [PNG], fill: accent.transparentize(40%)); node((5, 1), [terminal])
      edge((0, 1), (1, 1), "->"); edge((1, 1), (2, 1), "->")
      for r in (0, 1, 2) { edge((2, 1), (3, r), "->"); edge((3, r), (4, 1), "->") }
      edge((4, 1), (5, 1), "->")
    })

    LaTeX is typeset by MathJax inside the plugin, with your own LaTeX as a fallback; typst blocks use the `typst` you have.
  ],
  [
    == What's in the box
    #table(columns: 2, stroke: none, inset: (x: 0.3em, y: 0.25em),
      [*Inline*], [formulas on the text's baseline, $e^(i pi) + 1 = 0$],
      [*Display*], [centred, shrinking to fit narrow panes],
      [*Colour*], [the text colour, or `\color` per term],
      [*typst*], [figures, tables, diagrams, whole replies],
      [*Yours*], [prompts render too, with your macros],
      [*Unicode*], [where pictures can't go, via `utftex`],
    )
  ],
)

== And the math, of course
$ integral_(-oo)^oo e^(-x^2) dif x = sqrt(pi) wide sum_(n=1)^oo 1/n^2 = pi^2/6 wide nabla times bold(B) = mu_0 bold(J) + mu_0 epsilon_0 (partial bold(E))/(partial t) $

#block(width: 100%, fill: accent.transparentize(75%), inset: 0.6em, stroke: (left: 0.15em + accent))[
  *Install* #h(0.5em) `/plugin install mathterm --marketplace jrnold/mathterm` in Claude Code.
]
```
