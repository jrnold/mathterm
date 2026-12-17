# mathterm

[![version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fjrnold%2Fmathterm%2Fmain%2Fplugin%2F.claude-plugin%2Fplugin.json&query=%24.version&label=version)](plugin/.claude-plugin/plugin.json)
[![License: MIT AND Apache-2.0](https://img.shields.io/badge/license-MIT%20AND%20Apache--2.0-blue.svg)](#license)

**Status: active.** Maintained and changing.

> **Based on texel.** mathterm began as a fork of
> [arki05/texel](https://github.com/arki05/texel) by Julius Arkenberg, who
> wrote its core: the MathJax renderer, the typst backend and the layout. It
> now goes its own way and does not track upstream. It adds a LaTeX fallback
> for display math MathJax can't set, Unicode math via `utftex` where pictures
> can't go, per-term colour, project macros, math in the text colour by
> default, and a pixel-density setting; see [Additions](#additions).

## Built by Claude, for Claude.

Typeset math in Claude Code's terminal. mathterm is a Claude Code plugin that
redraws Claude's replies, and your own prompts, with LaTeX math and typst
blocks rendered as images, inline with the text around them. Inspired by
[pi-math](https://github.com/Fadouse/pi-math).

## Install

```text
/plugin marketplace add jrnold/mathterm
/plugin install mathterm@mathterm
```

mathterm is active at once. From a shell: `claude plugin install mathterm --marketplace jrnold/mathterm`.

If texel (`arki05/texel`) is also installed, disable it, so the two do not
hook the same transcript.

![Claude explaining Maxwell's equations, the Gaussian integral, a matrix diagonalisation and Bayes' theorem, with the formulas, inline and on their own, and a commutative diagram typeset in the terminal](docs/screenshot.png)

- **LaTeX, with nothing to install.** `\( … \)`, `\[ … \]`, `$ … $`,
  `$$ … $$` and ```` ```math ```` fences are typeset by MathJax, which runs
  inside the plugin. ```` ```latex ```` and ```` ```tex ```` fences stay code,
  as LaTeX source to read or copy.
- **Inline math sits in the line.** Formulas sit on the text's baseline at a
  readable size; a tall one (a fraction, a matrix) gives its line the extra
  rows it needs, as LaTeX does, and the paragraph re-wraps around it.
- **typst blocks**, if typst is installed: a ```` ```typst ```` fence is set by
  typst, as a figure (cetz diagrams, tables) or as prose laid out at the
  terminal's width, up to `typstMaxWidth`. A whole reply can be one:

  ![A reply written as one typst block announcing mathterm: headings, a diagram of its pipeline, a table and display math, typeset in the terminal](docs/screenshot-typst.png)
- **Claude knows.** A short note in the system prompt tells Claude this
  terminal typesets LaTeX, and typst blocks where typst can draw them.

## Requirements

- **Claude Code 2.1.292 or newer**, with plugin hooks (mods). They are early
  access, so mathterm may need updating as Claude Code changes.
- **A terminal that shows Claude Code's images**: kitty, Ghostty, or cmux
  (Ghostty-based). Not through tmux. Elsewhere mathterm steps aside and Claude
  Code's own rendering stays.
- **Optional: typst 0.15 or newer** (tested with 0.15), for ```` ```typst ```` blocks
  (`brew install typst`). Without it, LaTeX still renders; a typst block shows
  its source and says what it needs.

## Additions

- **LaTeX fallback.** Display math that MathJax can't set (`physics`,
  `siunitx`, `mathrsfs`, `esint`, ...) is typeset by your own LaTeX
  (`latex` + `dvipng`, e.g. MacTeX or TeX Live) in the background, and drawn
  when ready. A formula is refused before it reaches LaTeX if it uses a
  command that reads or writes files, runs programs, loads packages or builds
  command names (`\input`, `\write`, `\csname`, `\catcode`, `\def`, `^^`,
  ...), or opens an environment other than the math ones (`pmatrix`,
  `aligned`, `cases`, ...), named as written. LaTeX then runs with shell
  escape off and kpathsea's paranoid file access, each formula in a folder
  of its own inside mathterm's cache folder, its files capped in size; a picture
  too large to show is refused from its header before it is read. Only
  packages `kpsewhich` finds are loaded.
- **Unicode math.** With [utftex](https://github.com/bartp5/libtexprintf)
  installed (`brew install utftex`), a terminal that can't show pictures gets
  replies with their math written in Unicode: display math as a drawing,
  inline math on its line. In terminals that do show pictures, a formula
  that fails everywhere is shown as its Unicode drawing above the reason.
  utftex is run as a program, not bundled, so the plugin stays MIT.

  ![The same kinds of math written in Unicode by utftex, in a terminal without pictures: inline formulas on their lines, and an integral, the quadratic formula, Bayes' theorem and a matrix drawn in text](docs/screenshot-unicode.png)
- **Math in the text colour.** Math follows the theme's text colour by
  default, light or dark, as typst blocks do; texel draws it in
  `#b3bd5a`. Set `mathColor` for a colour of your own.
- **Per-term colour.** `\color` and `\textcolor` colour their own terms;
  the rest stays in the math colour. xcolor's `HTML` model works too
  (`\definecolor{ct-blue}{HTML}{0072B2}`), as written by `colorterms.sty`.
- **Project macros.** `\newcommand`, `\renewcommand`, `\providecommand`,
  `\DeclareMathOperator`, `\def` and `\definecolor` definitions are read
  from `_macros.tex`, `macros.tex`, `preamble.tex` or `.mathterm/macros.tex` in
  the working folder and the git root (nearest wins), on top of
  `~/.config/mathterm/macros.tex`. Only the definitions are taken, so a full
  preamble or a Quarto file holding a `$$ \newcommand... $$` block works.
  A file that links outside the project is not read, and the definitions
  sent to LaTeX are held to the same filter as formulas. Claude Code runs no
  programs for mathterm in a folder you haven't trusted; in one you trust but
  didn't write, set `projectMacros` to empty to keep its files out.

`/mathterm` reports each: which LaTeX packages were found, whether utftex is in
use, and which macro files were read.

## Use

Ask Claude for anything with math in it; it writes LaTeX, and mathterm draws it.
Your own prompts are rendered too.

| Command | What it does |
|---|---|
| `/mathterm` | What mathterm draws with here: pictures on or off, typst found or not. |
| `/mathterm source` | Shows every message as its source, for reading or copying, until you run it again. Selecting a rendered formula copies placeholder characters, not its LaTeX. |

The prompt's footer names mathterm among its modes: `mathterm: rendered` while messages are rendered, `mathterm: source` while they show their source. A click on it switches, as `/mathterm source` does. On a typst block or display math, the pointer shows its own controls: zoom (typst), its source, and a copy of it.

**Your own macros.** `~/.config/mathterm/macros.tex` is read before every
formula, so `\newcommand`s there work everywhere; Claude never sees the file.

```latex
\newcommand{\norm}[1]{\left\lVert #1 \right\rVert}
\newcommand{\inner}[2]{\left\langle #1, #2 \right\rangle}
```

## Settings

All in `/config`, under mathterm.

| Setting | Default | |
|---|---|---|
| `promptNote` | on | Tell Claude this terminal typesets math. |
| `mathColor` | empty | Colour of LaTeX math, as hex (`#b3bd5a`); empty follows the text colour. |
| `typstColor` | empty | Colour of typst blocks' text; empty follows the text colour. |
| `typstPackages` | on | Let typst blocks import packages (typst downloads them). Off: such a block shows its source; best effort, as an import whose path is held in a variable is not caught. |
| `typstMaxWidth` | 120 | The widest a typst block is laid out, in columns: a wider terminal centres it, a narrower one fits it. |
| `typstScale` | 1 | How large typst blocks are drawn: 1 sets their text at the terminal's size; 1.5 draws all of a block, a diagram in cm included, half as large again. Drawn at that size, so as sharp. |
| `inlineSize` | 1.2 | Inline math's size against the text's x-height. |
| `inlineMinScale` | 0.75 | How far a formula may shrink before its line gains a row. |
| `inlineMaxScale` | 1 | How far a formula smaller than its row may grow to fill it. |
| `inlineShiftUp`, `inlineShiftDown` | 0.5 | How far (in rows) a formula may sit off the baseline to save a row. |
| `terminalFont` | JetBrains Mono | Your terminal's font, so math matches its proportions: JetBrains Mono (Ghostty's default), Menlo / DejaVu Sans Mono (kitty's), SF Mono, Monaco, or Custom with `fontAspect`, `fontXHeight` and `fontBaseline`. |
| `images` | auto | Draw pictures: `auto` (in kitty and Ghostty, not tmux), `always`, `never`. |
| `texFallback` | on | Typeset display math MathJax can't set with the LaTeX installed. |
| `texPackages` | amsmath, amssymb, mathtools, bm, xcolor, physics, siunitx, mathrsfs, esint | Packages the LaTeX fallback loads, those installed. |
| `unicode` | on | Write math in Unicode with utftex where pictures can't be drawn, and for formulas that fail. |
| `projectMacros` | `_macros.tex, macros.tex, preamble.tex, .mathterm/macros.tex` | The project's macro files, looked for in the working folder and the git root; empty for none. |

## Limitations

- **No `\colorbox` backgrounds.** `\color` and `\textcolor` colour their
  terms; a `\colorbox` shows its contents without the box's background.
- **Rendered math cannot be copied.** Selecting it copies placeholder
  characters; `/mathterm source` shows the LaTeX.
- **Characters MathJax's fonts lack.** In `\text{…}`, accented Latin letters
  (ä, é, ñ, š, …) are drawn; ß, æ, ø, å, ç, Greek, Cyrillic and CJK are not,
  and a formula using them shows its source and names the character.
- **TeX packages:** base, AMS, newcommand, boldsymbol, braket, mathtools,
  cancel, color and textmacros in MathJax. Display math needing others goes
  to the LaTeX fallback where LaTeX is installed; inline math does not.
- **No equation numbers.** `\tag` and numbered environments show their
  source.
- **Not through tmux**, which does not pass the pictures through.
- **Formulas too wide for the line or the transcript** shrink to fit, and
  ones that would have to go below half their size show their source.

## How it works

mathterm hooks Claude Code's rendering of transcript rows. A reply's markdown is
split into prose, inline math, display math and typst blocks.

- **LaTeX** goes to MathJax, bundled into the plugin, whose SVG mathterm fills
  into pixels itself: a plugin has no canvas and no WebAssembly. MathJax's
  SVG is read as outlines (strokes, clipping and its stylesheet's table
  rules included; anything else is refused, not guessed at), and a small
  rasteriser fills them by exact area coverage, the technique of font-rs and
  tiny-skia; the pixels go to the terminal as a PNG (compressed by the
  bundled fflate). Development checks the drawing against resvg over a
  corpus of formulas.
- **typst blocks** go to the `typst` command line, a few at a time, and are
  cached by content in your cache folder (`~/Library/Caches/mathterm`, or
  `$XDG_CACHE_HOME/mathterm`). A block is laid out on the terminal's cells with
  its text at the terminal's size (at `typstScale`, on cells that much
  smaller), and drawn at 24 pixels to a column whatever its scale.
- **Inline formulas** are measured, then fitted into their line in whole
  terminal rows; mathterm wraps those paragraphs itself so every row lines up.
- **Nothing waits.** A picture not ready yet shows its source and is drawn
  when it is, so a resize or a long reply never holds up the transcript.

## What mathterm runs, reads and sends

mathterm draws what is already in your transcript. It sends nothing over the
network, reads no credential, and passes nothing it reads to a program but
a typst block's own markup to typst, and, in this fork, display math (with
your and the project's macro definitions) to LaTeX and math to utftex.

- **Reads:** the environment variables `HOME`, `XDG_CACHE_HOME`, `TERM`,
  `TERM_PROGRAM`, `KITTY_WINDOW_ID` and `TMUX` (where its cache lives, and
  whether the terminal shows pictures); your `~/.config/mathterm/macros.tex`,
  if you have one, which goes into MathJax inside the plugin; its own
  `mathterm.typ`; and the pictures it cached, which go to the terminal.
- **Runs**, once when it loads: `uname -s` (which system), `defaults read -g
  AppleInterfaceStyle` (macOS's light or dark appearance), `typst --version`
  (whether typst blocks can be drawn), `mkdir -p` on its cache folder, and a
  short `/bin/sh` script (`ls`, `tail`, `rm`) that keeps the newest 4,000
  cached pictures there and removes the rest. This fork adds one more
  `/bin/sh` script that checks for `latex`, `dvipng`, `utftex` and the
  fallback's packages (`kpsewhich`), and prints the working folder and git
  root, where it then reads the project's macro files. For a display formula
  MathJax can't set: `latex` and `dvipng` in the cache folder. For Unicode
  math: `utftex`, the formula on its stdin. For each typst block:
  `typst compile`, the block on its stdin and a PNG into the cache folder,
  then `mv` to put the finished file in place. These commands carry the
  cache folder's path and the block's settings as arguments, so they are
  not all fixed text. LaTeX runs inside the plugin, no program at all.
- **Sends:** no network request of mathterm's own. typst downloads a package
  from the typst registry when a block imports one (`@preview/...`); turn
  `typstPackages` off to stop that. A block's `copy` control puts its source
  on your clipboard, as `/copy` does, only when you press it.
- **Hooks:**
  - `ui.render`: redraws replies and your prompts, with a block's controls
    on hover, and adds mathterm's label to the footer's modes.
  - `prompt.compose`: adds one short section to the system prompt (the note
    above, which `promptNote` turns off); it changes nothing else there.
  - `session.start` and `command.run`: register and answer `/mathterm`; any
    other command passes by untouched.

  It keeps which way messages are shown, and each block's zoom, as session
  state; it reads Claude Code's theme as it draws, and hooks no setting.
- **Bundled code:** MathJax and fflate, in the plugin's vendor folders, as
  readable ES modules, not minified; `npm run build:vendor` rebuilds them
  byte for byte from the sources named in `scripts/`. The longest lines in
  them are MathJax's glyph outlines, one string per character. Their
  reflective code (prototypes, `defineProperty`, getters) is MathJax's and
  fflate's own.

## Develop

```sh
npm install                   # build tooling: MathJax, fflate, esbuild, TypeScript, resvg (dev only)
npm test                      # the plugin's tests (claude plugin test plugin)
npm run typecheck             # after one `claude --plugin-dir plugin` session, which writes the types Claude Code gives a plugin
npm run smoke                 # both backends for real: the drawing against resvg, a typst corpus
npm run smoke -- --packages   # the same, with the typst blocks that import packages (typst downloads them)
npm run build:vendor          # rebuild the bundled MathJax and fflate (the plugin's vendor folders)
npm run check:vendor          # the same, failing if the committed bundle differs
npm run eval                  # the eval suite (plugin/evals): what the note makes Claude write, with and without mathterm; costs a few dollars
claude plugin validate .      # marketplace, manifest and hooks
claude --plugin-dir plugin    # a session with this checkout's mathterm, reloaded on edit
```

The eval suite (`claude plugin eval`) runs Claude headless, where there is no
terminal to draw on, so mathterm leaves out its note there; each case sets
`EVAL_MATHTERM_NOTE=1` to ask for it. The cases check the delimiters Claude
uses, that it leaves math out where none is needed, and that its typst
blocks set no page size, give lengths in em and use colours that show on the
background. Arguments pass through: `npm run eval -- --runs 1 --case 'typst-*'`.

The README's screenshots are retaken with `scripts/screenshots.py` (macOS,
Ghostty, Pillow). It opens each reply in `docs/screenshots/` as a resumed
session in a Ghostty window of its own, drawn by the installed mathterm, and
captures and crops it; the terminal running it needs Screen Recording
permission.

## License

MIT, see [LICENSE](LICENSE). The bundled MathJax is Apache-2.0 and the
bundled fflate MIT, each with its licence and provenance in its vendor folder
(`plugin/hooks/render/mathjax/vendor/`, `plugin/hooks/render/vendor/`).
