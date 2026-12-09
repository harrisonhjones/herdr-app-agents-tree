# herdr-app-agents-tree

A [herdr-app](https://herdr.dev/) mod that replaces the sidebar's Agents list with a tree: agents by priority or grouped by space, spaces named `group/name` gathered under foldable group headings, sub-agents drawn under their parent, and each agent's own name and current activity when it reports them.

![Agents tree in the sidebar](preview.png)

## What it does

- **Two views**, picked from the sort button in the header:
  - **Priority:** Needs you, Done, Working and Idle sections.
  - **Grouped by space:** Pinned first, then spaces without a `/` in their name, then one foldable heading per name group (`▾ work (3)`), with its spaces listed by their short name (`work/api` shows as `api`). A folded heading still shows how many of its agents are blocked (`!`), done (`✓`) or working (`◐`). Folds are kept across restarts.
- **Sub-agents** (terminals an agent started with `hc run`) are drawn under their parent with tree lines. The parent takes its most urgent sub-agent's place in the list, and its chevron or program icon folds them.
- **Each row** shows the program icon, the session's name, the machine for remote agents, how long it has been in its state, and its status (a spinner, "Needs you", a done dot or an idle ring). Hover a row to pin it to the top.
- **The agent's own name and activity:** a program that reports a `title` in its [OSC 7501 program status](https://www.superlogical.com/rex/docs/build/program-status) names its row (unless you named the tab), and its `msg`, what it's doing now, shows as the name's tooltip. Without a `title`, the row is named as in herdr-app's own Agents list: the tab's name, else the agent's terminal title.
- **Label pill:** a row whose terminal carries an `hc label` of its own shows a tag icon; clicking it lists all that terminal's labels, and clicking one copies its value. On by default; turn it off in **Settings > Look > Agents tree: show labels** (a layout without the option always shows it).
- **`agent.next` / `agent.prev`** walk the agents in the order shown.
- The list is lazy (only the rows on screen are built), so it stays fast with many agents.

## Based on

This is a modified copy of herdr-app's shipped `agents` mod, **as of herdr-app v0.1.20**: [`defaults/mods/agents/main.js` at v0.1.20](https://github.com/herdrdev/herdr-app/blob/v0.1.20/defaults/mods/agents/main.js). It was first copied from v0.1.16, and every change upstream made to that file through v0.1.20 has been merged in. `cloned_from` in `mod.json` records the same version. When a newer herdr-app changes its `agents` mod, those changes don't reach this copy until it is updated. (v0.1.21 left the `agents` mod unchanged.)

## Requirements

- [herdr-app](https://herdr.dev/) 0.1.20 or 0.1.21 (tested on both)

## Install

1. Copy `mods/agents-tree/` into your herdr-app home (`~/.config/herdr-app/mods/` on Linux and macOS, `%USERPROFILE%\.config\herdr-app\mods\` on Windows).

2. Either copy [`layouts/agents-tree.json`](layouts/agents-tree.json) into `~/.config/herdr-app/layouts/` (a small complete layout with the shipped Spaces list, this mod and tabs), or use it in your own layout:

   ```sh
   herdr-app do layout.clone --name main --as my-main
   ```

   In `~/.config/herdr-app/layouts/my-main.json`, find the block with `"id": "agents"` and change its `content` to `{ "mod": "agents-tree" }`:

   ```json
   {
     "id": "agents",
     "type": "block",
     "content": { "mod": "agents-tree" },
     "size": { "weight": 1 }
   }
   ```

   Keep the sidebar column's `"id": "sidebar"`: the mod switches to its narrow rail by that column's width. For the Settings > Look switch that turns the label icon off, add this at the layout's root:

   ```json
   "options": {
     "agents_tree_show_labels": { "kind": "switch", "label": "Agents tree: show labels", "default": true }
   }
   ```

3. Switch to your layout and check the mod:

   ```sh
   herdr-app do layout.switch --name my-main
   herdr-app check ~/.config/herdr-app/mods/agents-tree
   ```

### Naming rows from your own program

Any program can name its row and say what it's doing by sending an OSC 7501 report with `title` and `msg`. [`examples/program-status.sh`](examples/program-status.sh) is a small shell function that does it:

```sh
. examples/program-status.sh
status working "Fix the login bug" "Running the tests"
```

Each report replaces the program's whole record, so a program sends `state`, `app`, `title` and `msg` together every time. Only the program itself can do this: another process reporting for it would replace its record.

Coding agents report their own status, and whether they include a `title` is up to each agent (and sometimes its settings). Without one, the row falls back to the tab or terminal title; a `msg` still shows as the tooltip.
## How it works

`main.js` is a clone of herdr-app's shipped `agents` mod. It reads `agents()`, `terminals()`, `spaces()` and `panes()` and redraws when they change; it doesn't poll. `flat.js` turns the sorted agents into one flat list of rows with exact heights for a `v_virtual_list`, and works out which part of a row a click landed on (rows in a lazy list can't carry their own handlers). `grouping.js` splits `group/name` space names, and `labels.js` draws the label pill and popup. State (folds, pins waiting for their terminal, when each agent last changed) is kept in the mod's `localStorage`.

## Development

```sh
npm install
npm run check   # format check, lint, tests
```

## License

MIT
