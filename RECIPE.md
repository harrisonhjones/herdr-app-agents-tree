# Agents tree

The lower half of the left sidebar: every agent, sorted by priority or grouped by space. Grouped by space, spaces named `group/name` sit under a foldable heading for their group, then the space, then its agents, with each agent's sub-agents drawn under it as a tree. Each row shows the agent's name, its machine, how long it has been in its state and its status, and the agent's own word on what it's doing as a tooltip.

![Agents tree](preview.png)

## What you see

- **Header**, 41px: "Agents" in 11.5px medium `dim`, and a 14px sort icon (`clock` for Priority, `layers` for Grouped by space, from `mods/workspace-chrome/`) with the tooltip "Sort agents: <choice>". It opens a 200×140 popup headed "Sort agents" with the two choices, the current one checked. Unset, the sort is Priority.
- **Priority**: sections Needs you, Done, Working and Idle, each with its count. The first three are in `blocked`, `done` and `working`; Idle is `dim`. No name groups. Each row's main text is its space, followed by `· <session name>` in `dim` when there is one.
- **Grouped by space**:
  - Pinned first, then spaces without a group, then one heading per name group, in the order each group's first agent appears in `agents()`.
  - A space's header is 30px (8px of it above the text): the space name in 11px medium `dim`. A space whose agents aren't next to each other gets a header for each run.
  - A group heading is 26px under 6px of space, radius 6: `▾ work (3)` in 12px medium `muted` (`▸` folded). The number counts the group's spaces on that machine, with or without agents. After it come `!n`, `✓n` and `◐n` in 11px medium `blocked`, `done` and `working` for the group's agents, each only when nonzero. On hover it turns `hover` with `foreground` text, tooltip "Show <group>" / "Hide <group>".
  - The group's spaces are indented 12px and headed by their short name (`work/api` shows as `api`).
  - Pinned rows name their space like Priority rows.
- **A folded section or space header** shows its count, a right chevron and, in Grouped by space, the most urgent status of its agents as a small mark (unless that is idle).
- **Agent row**, 30px, radius 8, `selected` when focused, `hover` on hover, left to right:
  - the program's 16px icon from the app's program table
  - the name, in `foreground` (`muted` when idle and not focused): see How it behaves. When the agent's report has a `msg`, hovering the name shows it as a tooltip.
  - the label pill (below)
  - for a remote agent, its machine in 10px `dim` (`vps/t7` shows `vps`)
  - when its terminal has a `ctx.percent` label (a number, rounded and clamped to 0–100), its context-window use as `42%` in 10.5px: `ansi2` (green) under 50, `ansi3` (amber) from 50, `ansi1` (red) from 80; tooltip "Context window 42% used". Not on sub-agent rows or in the rail.
  - with sub-agents, an 11px fold chevron (`dim` when open); folded, the sub-agent count beside it, colored by the most urgent one
  - time in its state (`<1m`, `5m`, `3h`, `2d`) in 11px `dim`; on hover a pin button (`pin` or `pin-off`, tooltip "Pin to the top" / "Unpin") fades in over it
  - the status mark: a 12px spinning ring for working; for blocked, an 18px-tall, 64px-wide "Needs you" pill (10.5px semibold `blocked` on `blocked` at 15%), or a 14px "!" badge on Priority rows; a 7px `done` dot; a 7px ring with a 1.5px `idle` border
- **Sub-agent row**, 26px, radius 8, indented 39px, 12.5px, under its parent: 1.5px `input` tree lines (├ └ │), a 14px icon, its name (else template, program name or address) in `muted` (`foreground` and a `raised` background when it is the agent an agent block shows), its label pill and its status mark (the "!" badge in Priority, the "Needs you" pill in Grouped by space).
- **Label pill**: a row whose terminal carries an `hc` label other than the quiet ones (those matching the block prop `exclude_labels_globs`; by default `herdr.*` and `where`, which Herdr sets, and `ctx.percent`, which the row shows) shows an 18px pill with a 13px `tag.svg` in `muted`, `raised` behind it on hover, tooltip "N labels · click to show" ("1 label"). Clicking it opens a 380×460 popup "Labels · <row title>": the terminal's own labels sorted by key, then the quiet ones dimmed, each a key (11px) over its value (12px, "(empty)" when empty), tooltip "Click to copy the value". The list scrolls past 400px; "No labels any more." when none are left. Clicking a label copies its value and shows "Copied".
- **Narrow rail** (the `sidebar` column under 160px): no header, sections or sub-agents; one 26px row per agent, radius 6, inset 6px, its number right-aligned in `muted` and a compact status mark. The focused agent's row is `selected` with its number in `foreground`. A `»` (13px `dim`, in a 28px row) at the bottom widens the sidebar again.
- **No agents**: "No agent status yet. Agents show up here when they report their status. Older versions and agents inside tmux may not." (not in the rail).

## How it behaves

- **Statuses:** working spins; blocked says "Needs you"; done is a dot until the person looks, when Herdr turns it idle; idle is a ring. A pane-less sub-agent's `done` reads as idle (its parent reports for it) and its `error` as blocked. A sub-agent kept as a pane keeps its own status, done included.
- **Order in Priority:** by urgency, then the most recent change, then start order. A parent's urgency is the higher of its own and its sub-agents', with a finished sub-agent counting as idle, so a helper that's done doesn't pull its parent out of Working.
- **Names:** in a tab with one agent, a name someone gave the tab wins. Otherwise (and always in a tab with several agents, where the shipped mod names each row after its own terminal) the `title` in the agent's OSC 7501 report, else, as in the shipped `agents` mod, its terminal's title, with status glyphs, spinners, ✋/⏳ marks and Codex's `[ ! ]` / `[ . ]` stripped and a leading emoji kept (`clean()`, as in the shipped `agents` mod). A title that is a path, contains `@`, or is just the program's name or the address is ignored. In Grouped by space a bare tab number shows the program's name instead.
- **Age:** the mod stamps each agent when its status changes, counting done and idle as one state, and keeps the stamps across restarts. No age shows until it has seen a change. Stamps of agents gone for 30 days are dropped.
- **Clicks:** a row focuses its agent's pane (`pane.focus`). A pane-less sub-agent peeks (`terminal.peek`); a kept one focuses its pane. The program icon (when the row has sub-agents) or the chevron folds the sub-agents. The pin pins or unpins (`terminal.pin`). The pill opens the labels popup. In the rail every click focuses.
- **Folds:** a name-group heading folds its group, kept across restarts. Section headers, space headers and sub-agent trees fold for the session only.
- **Pins:** a pinned agent's row is in Pinned, including a kept sub-agent's (otherwise it shows only under its parent).
- **Keyboard order:** `setAgentOrder` gets the agents in drawn order, so `agent.next` / `agent.prev` follow the list, folded groups included.
- **Grouping is display only:** a space renamed into a group moves under its heading by itself; nothing is renamed or reordered.
- **Rail:** the `»` and the sidebar's own fold both work by width. Folding saves the width in `shared("sidebar.width")` and resizes the sidebar to 44px (76 on macOS); `»` restores the saved width (268 if none).
- **Excluded labels:** the block prop `exclude_labels_globs` is a list of globs (a single string is one glob); `*` matches any run of characters, dots included, everything else is literal, and a glob matches the whole key, case-sensitively. Labels that match never earn a pill and are listed last, dimmed, in the popup. The prop replaces the default (["herdr.*", "where", "ctx.percent"]); `[]` excludes nothing; anything that isn't a string or a list falls back to the default. The popup gets the globs in its own props (`labelsPopup.exclude`), since it's a separate instance of the mod.
- **Settings > Look > Agents tree: show labels** (on by default, the layout option `agents_tree_show_labels`): off, no row has a pill and an open labels popup closes. A layout that doesn't declare the option can set the block prop `show_labels` (a boolean) instead; a declared option wins over the prop.
- The age text refreshes every 30 seconds; everything else redraws when Herdr's data changes.

## Built from

- **Layout:** a `sidebar` column holding a block `{ "id": "agents", "content": { "mod": "agents-tree" } }`. `layouts/agents-tree.json` is a complete example: a 268px `chrome` sidebar (min 40, max 480) with the shipped `spaces` mod above this one, then the shipped `tabs` mod and a framed tab block. Its root declares `"options": { "agents_tree_show_labels": { "kind": "switch", "label": "Agents tree: show labels", "default": true } }`. Each mod's options are named after it, so a layout with both trees can switch their label icons separately.
- **`main.js`**, a clone of the shipped `agents` mod as of herdr-app v0.1.20 (`cloned_from` in `mod.json`):
  - reads `agents()`, `terminals()` (including each terminal's OSC 7501 `report`: `title` and `msg`), `panes()`, `spaces()`, `focused()`, `layout()`, `layoutOptions()`, `window()`, `theme()`, `settings()`, `props()`
  - runs `pane.focus`, `terminal.pin`, `terminal.peek`, `layout.resize`
  - shared keys `agents.sort`, `sidebar.width`, `sidebar.collapsed`; `setAgentOrder`
  - the sort menu and the labels popup are this mod opened with `openOverlay` and `props.sortMenu` / `props.labelsPopup`; each closes with `closeOverlay`
  - `labelsOn()` is `setting(layoutOptions().agents_tree_show_labels, props()?.show_labels, true)` (`setting.js`: the option when declared, else a boolean prop, else on), read once per render
- **The list** is a `v_virtual_list("ag-list", …)` from `gpui-base` with `Scrollbar.vertical("ag-list")` laid over it, in a `relative().flex_1().min_h(0)` box with 8px side padding (0 in the rail). Only the rows on screen are built.
- **`flat.js`** (pure, `flat.test.mjs`): `flatten()` turns the sorted agents into one flat array of `{ kind, key, height, indent, … }` items in drawing order: `section` and `spaceHeader` 30, `groupHeader` 32, `agent` 30 (26 in the rail), `sub` 26; repeated keys get a `#n` suffix. `agentZones()`, `subZones()` and `hit()` work out which part of a row a click hit, using estimated text widths (`textWidth`).
- **`grouping.js`** (pure, `grouping.test.mjs`): `splitName`, `sections`, `tally`, `heading`, `foldKey`, `loadFolds` / `saveFolds` / `toggleFold`. The same file is used by spaces-tree.
- **`setting.js`** (pure, `setting.test.mjs`): `setting(option, prop, fallback)`.
- **`ctx.js`** (pure, `ctx.test.mjs`): `CTX_KEY` (`ctx.percent`), `ctxPercent(labels)`, `ctxColor`, the badge's text and tooltip. `agentZones()` leaves room for the badge (`ctx`) left of the age.
- **`examples/claude-statusline.mjs`**: a Claude Code status-line command that sets `ctx.percent` from the status line's `context_window.used_percentage` (hooks don't get it) with `hc label $HC_TERMINAL_ID`, detached, only when the number changes or every 10 minutes, then prints its own short status line or runs the one given as arguments.
- **`examples/hermes-ctx-hook.mjs`**: a Hermes Agent shell hook (`post_api_request`, `post_compaction`) that sets `ctx.percent` to `usage.prompt_tokens / threshold_tokens`, where Hermes compacts the chat (`--window`, compaction off or no Hermes Python: `/ context_length`). `examples/hermes-ctx-threshold.py`, run under Hermes's Python with its bootstrap, gets the threshold from Hermes's compression config and `ContextCompressor`; the hook caches it per model, provider, base URL, API mode and window until `config.yaml` changes. Hooks run in the Hermes gateway without `HC_TERMINAL_ID`, so a detached child finds the session's terminal by its `--resume <id>` in Herdr's terminal state (else Hermes's lease file and `hc get`), following compaction's id changes, and labels only when the number changes or every 10 minutes.
- **`labels.js`** (pure, `labels.test.mjs`): which labels are quiet (`DEFAULT_EXCLUDE_GLOBS`, `globsFrom`, `globRegExp`, `quietFor`), the pill's tooltip and icon path, the popup. The same file is used by spaces-tree; this mod draws its own pill without handlers.
- **`tag.svg`**: Lucide's tag outline.
- **State** in the mod's `localStorage`: `groups.folded` (a sorted array of `foldKey` strings, `["machine-or-null","group"]` as JSON), `changed` (each agent's last state and when), `pins` (pins left by the shipped mod's older storage, applied once their terminal is back).
- **Shipped files it uses:** icons from `mods/workspace-chrome/` (`clock`, `layers`, `check`, `pin`, `pin-off`, `chevron-down`, `chevron-right`, `spinner`).
- **Example** `examples/program-status.sh`: a shell function that sends an OSC 7501 report with `state`, `app`, `title` and `msg` (both base64), for programs that want to name their own row.

## Watch out

- No `on_click` or other handler inside a lazy list's rows: they throw there. The list has one `on_item_click(key)`; the box's `on_mouse_down` / `on_mouse_move` record where the pointer is, divided by `settings().zoom`. `hover()` styles and `tooltip()` work in rows.
- The "Needs you" pill has a fixed width so the pin's zone is exact. A change to a row's right-hand parts needs `agentZones()` changed to match, and a change to a row's height needs `HEIGHTS` in `flat.js`, or scrolling drifts.
- The lazy list's renderer runs during layout on every frame (twice: to measure, then to place). Keep row building cheap and free of host reads: read `agents()`, `terminals()`, `spaces()`, `panes()` and `layoutOptions()` once per render.
- The pin over the age is a style hover (opacity), not state: re-rendering the list on every row hover is slow.
- An `svg()` ignores text colors set in `.hover()`, so the pill's hover changes only its background.
- A space's group comes from `spaces()` (`named`), since agents carry `space_name` but not `named`. A space Herdr named itself is never grouped.
- Reorder the list before `setAgentOrder`, so keyboard navigation matches what is drawn.
- A space with no agent (a plain shell) never appears.

## Done when

- `herdr-app check mods/agents-tree` passes and `herdr-app status` shows no errors.
- `node --test` passes.
- In Grouped by space, with agents in spaces `notes`, `personal/blog` and `work/api`: `notes`' agents come first, then the `▾ personal (n)` and `▾ work (n)` headings (in the order their first agents appear), each listing its spaces by short name. A folded heading is still folded after the mod reloads.
- Clicking a row's pin, chevron, program icon or tag pill does that part's action; clicking elsewhere focuses the agent.
- Agents tree: show labels off in Settings > Look: no row shows a tag pill and an open labels popup closes; on brings them back.
- In an unnamed tab, `. examples/program-status.sh; status working "Fix the login bug" "Running the tests"` names the row "Fix the login bug", and hovering the name shows "Running the tests". Naming the tab by hand wins over it; in a tab split between two agents, each row keeps its own reported title.
