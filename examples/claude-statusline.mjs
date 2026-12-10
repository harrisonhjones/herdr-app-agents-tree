#!/usr/bin/env node
// An example Claude Code status line that tells agents-tree how full each session's context window is.
//
// Claude Code runs the status-line command with the session's JSON on stdin; that JSON carries
// `context_window.used_percentage` (hooks don't get it). Inside a Herdr terminal (HC_TERMINAL_ID set), this
// script labels that terminal `ctx.percent=<n>`, which agents-tree shows on the agent's row: green, amber
// from 50%, red from 80%. Then it prints a status line:
//
//   - with no arguments, a short one of its own: "<model> · <n>% context";
//   - with arguments, it runs them as your own status-line command, with the same stdin, and passes its
//     output and exit code through:  node claude-statusline.mjs <command> [args...]
//
// Wire it into ~/.claude/settings.json:
//
//   "statusLine": { "type": "command", "command": "node /path/to/claude-statusline.mjs" }
//
// Needs only Node (18 or later) and `hc` (HC_BIN, else ~/.local/bin/hc, else PATH). It labels only when the
// number changes, and again every 10 minutes in case the label was lost, and never waits for `hc`, so the status
// line stays fast.
// Labelling is best-effort: anything going wrong there never stops the status line printing.
// HERDR_CTX_DEBUG=1 says on stderr why it labelled or didn't.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const KEY = 'ctx.percent';
const RESEND_MS = 10 * 60 * 1000;
const debug = (msg) => process.env.HERDR_CTX_DEBUG && process.stderr.write(`claude-statusline: ${msg}\n`);

const input = readStdin();
let payload = null;
try {
  payload = JSON.parse(input.replace(/^\uFEFF/, ''));
} catch {
  debug(`stdin is not JSON (${input.length} chars)`);
}
const used = percent(payload?.context_window?.used_percentage);

try {
  if (payload && used != null) label(payload, used);
} catch (e) {
  debug(`labelling failed: ${e?.message ?? e}`);
}

const [command, ...args] = process.argv.slice(2);
if (command) {
  const run = spawnSync(command, args, { input, stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true });
  if (run.error) debug(`${command} failed to start: ${run.error.message}`);
  process.exit(run.status ?? 1);
}
const model = payload?.model?.display_name ?? 'Claude';
process.stdout.write(used == null ? `${model}\n` : `${model} · ${used}% context\n`);

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

// A whole number 0..100, or null (the field is null early in a session).
function percent(v) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(100, Math.max(0, v))) : null;
}

function label(session, value) {
  const terminal = process.env.HC_TERMINAL_ID;
  if (!terminal || !/^[A-Za-z0-9_./-]{1,64}$/.test(terminal))
    return debug('not in a Herdr terminal (no HC_TERMINAL_ID)');
  // Terminal addresses are reused across restarts, so the marker is per terminal and session.
  const id = String(session.session_id ?? '')
    .replace(/[^A-Za-z0-9-]/g, '')
    .slice(0, 64);
  const marker = path.join(os.tmpdir(), `herdr-ctx-${terminal.replace(/[^A-Za-z0-9_.-]/g, '_')}-${id || 'none'}`);
  try {
    const fresh = Date.now() - fs.statSync(marker).mtimeMs < RESEND_MS;
    if (fresh && fs.readFileSync(marker, 'utf8') === String(value)) return debug(`unchanged (${value})`);
  } catch {
    // No marker yet.
  }
  try {
    fs.writeFileSync(marker, String(value));
  } catch {
    // Then it just labels again next time.
  }
  const hc = hcPath();
  const child = spawn(hc, ['label', terminal, `${KEY}=${value}`], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', (e) => debug(`${hc} failed to start: ${e.message}`));
  child.unref();
  debug(`labelled ${terminal} ${KEY}=${value}`);
}

// hc from HC_BIN, else ~/.local/bin/hc (where herdr-core installs it on Linux and macOS, which a status-line
// shell may not have on PATH), else PATH.
function hcPath() {
  if (process.env.HC_BIN) return process.env.HC_BIN;
  const local = path.join(os.homedir(), '.local', 'bin', 'hc');
  return process.platform !== 'win32' && fs.existsSync(local) ? local : 'hc';
}
