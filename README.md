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
- **Context window use:** a row whose terminal has a `ctx.percent` label shows it as `42%`: green, amber from 50%, red from 80%. Any program can set it (`hc label $HC_TERMINAL_ID ctx.percent=42`); [`examples/claude-statusline.mjs`](examples/claude-statusline.mjs) does it for Claude Code (see [Context % from Claude Code](#context--from-claude-code)) and [`examples/hermes-ctx-hook.mjs`](examples/hermes-ctx-hook.mjs) for Hermes Agent (see [Context % from Hermes Agent](#context--from-hermes-agent)).
- **Label pill:** a row whose terminal carries an `hc label` of its own shows a tag icon; clicking it lists all that terminal's labels, and clicking one copies its value. On by default; turn it off in **Settings > Look > Agents tree: show labels**, or fix it in the layout with the block prop `show_labels` (see Install).
- **`agent.next` / `agent.prev`** walk the agents in the order shown.
- The list is lazy (only the rows on screen are built), so it stays fast with many agents.

## Based on

This is a modified copy of herdr-app's shipped `agents` mod, **as of herdr-app v0.1.20**: [`defaults/mods/agents/main.js` at v0.1.20](https://github.com/herdrdev/herdr-app/blob/v0.1.20/defaults/mods/agents/main.js). It was first copied from v0.1.16, and every change upstream made to that file through v0.1.20 has been merged in. `cloned_from` in `mod.json` records the same version. When a newer herdr-app changes its `agents` mod, those changes don't reach this copy until it is updated. (v0.1.21 left the `agents` mod unchanged.)

## Requirements

- [herdr-app](https://herdr.dev/) 0.1.20 or 0.1.21 (tested on both)

## Install

1. Download `agents-tree.zip` from the [latest release](https://github.com/harrisonhjones/herdr-app-agents-tree/releases/latest) and unzip it into your herdr-app home (`~/.config/herdr-app/` on Linux and macOS, `%USERPROFILE%\.config\herdr-app\` on Windows). It holds `mods/agents-tree/` and the example layout `layouts/agents-tree.json`:

   ```sh
   curl -fLO https://github.com/harrisonhjones/herdr-app-agents-tree/releases/latest/download/agents-tree.zip
   unzip -o agents-tree.zip -d ~/.config/herdr-app
   ```

   ```powershell
   Invoke-WebRequest https://github.com/harrisonhjones/herdr-app-agents-tree/releases/latest/download/agents-tree.zip -OutFile agents-tree.zip
   Expand-Archive agents-tree.zip "$HOME\.config\herdr-app" -Force
   ```

   The release's `checksums.txt` has the zip's SHA-256. To update, delete `mods/agents-tree/` and unzip the new release. Unzipping also replaces `layouts/agents-tree.json`, so make your changes in a layout of your own.

2. Either switch to the example layout `agents-tree` (a small complete layout with the shipped Spaces list, this mod and tabs), or use the mod in your own layout:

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

   Or, without a Settings switch, fix it in the block's props: `"content": { "mod": "agents-tree", "props": { "show_labels": false } }`. When the layout declares the option, the option wins.

3. Switch to your layout and check the mod:

   ```sh
   herdr-app do layout.switch --name my-main
   herdr-app check ~/.config/herdr-app/mods/agents-tree
   ```

### Which labels earn the tag icon

Herdr labels the terminals it shows itself (`herdr.space`, `herdr.tab`, `herdr.seen`, `where`, …), so those don't earn a row the tag icon; they're still listed, dimmed, when you open it. To choose which labels are left out, give the block an `exclude_labels_globs` prop, a list of globs matched against the whole label key (`*` matches anything, dots included; everything else is literal). This is the default:

```json
{ "id": "agents", "type": "block", "content": { "mod": "agents-tree", "props": { "exclude_labels_globs": ["herdr.*", "where", "ctx.percent"] } } }
```

`ctx.percent` is left out because the row already shows it.

Setting the prop replaces the default, so keep `herdr.*` and `where` in your list unless you want them to count. `[]` leaves nothing out. It's a prop, not a Settings switch, because Herdr's layout options can only be switches and choices.

### Naming rows from your own program

Any program can name its row and say what it's doing by sending an OSC 7501 report with `title` and `msg`. [`examples/program-status.sh`](examples/program-status.sh) is a small shell function that does it:

```sh
. examples/program-status.sh
status working "Fix the login bug" "Running the tests"
```

Each report replaces the program's whole record, so a program sends `state`, `app`, `title` and `msg` together every time. Only the program itself can do this: another process reporting for it would replace its record.

Coding agents report their own status, and whether they include a `title` is up to each agent (and sometimes its settings). Without one, the row falls back to the tab or terminal title; a `msg` still shows as the tooltip.

### Context % from Claude Code

Claude Code's hooks aren't told how full the context window is, but its status-line command is: the JSON on its stdin has `context_window.used_percentage`. [`examples/claude-statusline.mjs`](examples/claude-statusline.mjs) is a status-line command that labels its Herdr terminal `ctx.percent=<n>` and prints a short status line (`Opus · 42% context`). It needs only Node and `hc`, labels only when the number changes, and never waits for `hc`.

Copy it somewhere and point `~/.claude/settings.json` at it:

```json
{
  "statusLine": { "type": "command", "command": "node ~/.claude/claude-statusline.mjs" }
}
```

To keep a status line you already have, pass its command as arguments: the script labels, then runs it with the same stdin and prints what it prints.

```json
{
  "statusLine": { "type": "command", "command": "node ~/.claude/claude-statusline.mjs bash ~/.claude/my-statusline.sh" }
}
```

On Windows use a full path (`node C:/Users/you/.claude/claude-statusline.mjs`). Outside Herdr (no `HC_TERMINAL_ID`) it only prints. Set `HERDR_CTX_DEBUG=1` to see on stderr why it did or didn't label. Claude Code measures `used_percentage` against its auto-compact window, so 100% is where it compacts.

### Context % from Hermes Agent

[Hermes Agent](https://github.com/NousResearch/hermes-agent) has no status-line command, but its `post_api_request` hook gets `usage.prompt_tokens`, `context_length` and the chat's model after every model call. [`examples/hermes-ctx-hook.mjs`](examples/hermes-ctx-hook.mjs) is a shell hook that labels the session's Herdr terminal `ctx.percent=<n>`.

As with Claude Code, 100% is where Hermes compacts the chat. Hermes works that point out from `compression.threshold`, per-model overrides and the window (models under 512K compact at 75% or later), so the hook asks Hermes: [`examples/hermes-ctx-threshold.py`](examples/hermes-ctx-threshold.py), kept next to the hook, runs under Hermes's own Python and prints the chat's threshold. It takes a couple of seconds, once per model and window until `config.yaml` changes. Add `--window` to the hook's command to measure against the whole window instead; it does that anyway when compaction is off or it can't run Hermes's Python (found under `HERMES_HOME`, or set `HERMES_PYTHON`). The helper uses Hermes internals, so a Hermes update may send it back to the window.

A Hermes CLI's turns run in the shared `hermes gateway` process, so its hooks have no `HC_TERMINAL_ID`. The hook finds the terminal from the session id: first in Herdr's record of each terminal's resume command (`hermes … --resume <id>`, which Hermes reports itself), else through Hermes's lease file and `hc get`, which only works for sessions started with `--resume`. Herdr's record is its private state file (on Windows `%LOCALAPPDATA%\herdr-core\default\terminals.json`; elsewhere set `HERDR_CORE_TERMINALS` to its path), so a Herdr update may break the first lookup.

Add it to `~/.hermes/config.yaml`; `post_compaction` lets it follow a session that compaction moves to a new id:

```yaml
hooks:
  post_api_request:
    - command: "node /path/to/hermes-ctx-hook.mjs"
      timeout: 10
  post_compaction:
    - command: "node /path/to/hermes-ctx-hook.mjs"
      timeout: 10
```

The gateway never asks you to approve a hook, so approve these once with `hermes --accept-hooks chat`, or list both `(event, command)` pairs in `~/.hermes/shell-hooks-allowlist.json`; `hermes hooks list` shows whether they are allowed. Use forward slashes in the path. The hook answers at once and labels from a detached process, only when the number changes. `HERDR_CTX_DEBUG=1` says on stderr what it did; `HERDR_CTX_DRY_RUN=1` prints the label instead of setting it.
## How it works

`main.js` is a clone of herdr-app's shipped `agents` mod. It reads `agents()`, `terminals()`, `spaces()` and `panes()` and redraws when they change; it doesn't poll. `flat.js` turns the sorted agents into one flat list of rows with exact heights for a `v_virtual_list`, and works out which part of a row a click landed on (rows in a lazy list can't carry their own handlers). `grouping.js` splits `group/name` space names, `labels.js` draws the label pill and popup, and `ctx.js` reads the `ctx.percent` label. State (folds, pins waiting for their terminal, when each agent last changed) is kept in the mod's `localStorage`.

## Development

```sh
npm install
npm run check   # format check, lint, tests
```

Every push to `main` cuts a release (`.github/workflows/on-push-to-main.yml`) once CI passes: the next version comes from the Conventional Commit messages since the last tag (`feat` minor, `!` or `BREAKING CHANGE` major, anything else patch). Pushing a `vX.Y.Z` tag releases that exact version; the first release, v0.1.0, comes from such a tag, and until it exists pushes to `main` release nothing.

## License

MIT
