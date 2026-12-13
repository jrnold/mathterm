// mathterm's contract: the session state it keeps in `$.state`, which outlives
// a reload of its code (a change of settings reloads it).

/** Whether `/mathterm source` shows every message as its source. */
export type MathtermShowingSource = boolean

/**
 * One display block's own view: drawn `zoom` times as large as `typstScale`
 * makes it (typst blocks), or as its source.
 */
export type MathtermBlockView = { zoom: number; source: boolean }

/** A message's blocks' views, by each block's kind and body's hash; a block not in it is drawn as its settings say. */
export type MathtermBlockViews = Record<string, MathtermBlockView>

declare module 'claude-code' {
  interface PluginState {
    mathterm: { showingSource: MathtermShowingSource; blocks: StateFamily<MathtermBlockViews> }
  }
}
