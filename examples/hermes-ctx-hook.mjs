#!/usr/bin/env node
// An example Hermes Agent shell hook that tells agents-tree how full each Hermes session's context window is.
//
// Hermes fires `post_api_request` after every model call, with `usage.prompt_tokens`, `context_length` and the
// chat's model and provider in the payload's `extra`. This hook works out how far the chat is towards compaction
// and labels the session's Herdr terminal `ctx.percent=<n>`, which agents-tree shows on the agent's row.
//
// 100% is where Hermes compacts the chat, as with Claude Code: `prompt_tokens / threshold_tokens`. Hermes works out
// that threshold from its config, the model and the window (models under 512K compact at 75% or later, some Codex
// models at 85%), so the hook asks Hermes: hermes-ctx-threshold.py, next to this file, runs under Hermes's own
// Python and prints it. The answer is cached per model and window until config.yaml changes. Pass `--window` to
// measure against the whole window instead; the hook does that too when compaction is off or the helper fails.
// Hermes's Python is found under HERMES_HOME (the Windows installer's tools\python-*, else hermes-agent's venv), or
// set HERMES_PYTHON; HERMES_AGENT_DIR overrides HERMES_HOME/hermes-agent.
//
// The catch: a Hermes CLI's turns run in the shared `hermes gateway` process, so hooks run there too and have no
// HC_TERMINAL_ID. The hook finds the terminal from the session id itself:
//
//   1. Herdr's own record of each terminal's OSC 7577 resume command, which Hermes reports as
//      `hermes … --resume <session id>` (herdr-core's terminals.json; HERDR_CORE_TERMINALS names the file).
//      This is Herdr's private state, so a Herdr update may move or change it.
//   2. Else Hermes's lease file (runtime/active_sessions.json), which names the CLI process holding the session,
//      and `hc get`, which names the terminal running that process (as its foreground program, or as its child:
//      on Windows `hermes.exe` is a launcher that starts Python). This only works for a session the CLI was
//      started with (`--resume`): a fresh session's lease holds the CLI's own id, not the gateway's.
//
// Compaction can move a session to a new id, so `post_compaction` records the old id for the new one.
//
// Wire it into ~/.hermes/config.yaml (Hermes asks once to approve each hook; the gateway never asks, so approve
// them with `hermes --accept-hooks chat` or in shell-hooks-allowlist.json):
//
//   hooks:
//     post_api_request:
//       - command: "node /path/to/hermes-ctx-hook.mjs"
//         timeout: 10
//     post_compaction:
//       - command: "node /path/to/hermes-ctx-hook.mjs"
//         timeout: 10
//
// Shell hooks run inline, so the hook answers `{}` at once and does the lookup and labelling in a detached child,
// only when the number changes or every 10 minutes. Needs Node (18 or later) and `hc` (HC_BIN, else
// ~/.local/bin/hc, else PATH). HERDR_CTX_DEBUG=1 says on stderr what it did; HERDR_CTX_DRY_RUN=1 does the work
// in the foreground and prints the label instead of setting it.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KEY = 'ctx.percent';
const RESEND_MS = 10 * 60 * 1000;
const RETRY_HELPER_MS = 60 * 60 * 1000;
const STATE_DIR = path.join(os.tmpdir(), 'herdr-hermes-ctx');
const SELF = fileURLToPath(import.meta.url);
const debug = (msg) => process.env.HERDR_CTX_DEBUG && process.stderr.write(`hermes-ctx-hook: ${msg}\n`);
const dryRun = Boolean(process.env.HERDR_CTX_DRY_RUN);
const wholeWindow = process.argv.includes('--window');

if (process.argv[2] === '--label') {
  labelSession(process.argv[3], parseChat(process.argv[4]));
} else {
  hook();
}

function hook() {
  let payload = null;
  try {
    payload = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^﻿/, ''));
  } catch {
    debug('stdin is not JSON');
  }
  process.stdout.write('{}\n');
  const sid = safeId(payload?.session_id);
  const extra = payload?.extra ?? {};
  if (!sid) return;
  try {
    if (payload.hook_event_name === 'post_compaction') return remember(safeId(extra.old_session_id), sid);
    const chat = parseChat({
      tokens: extra.usage?.prompt_tokens,
      context_length: extra.context_length,
      model: extra.model,
      provider: extra.provider,
      base_url: extra.base_url,
      api_mode: extra.api_mode,
    });
    if (!chat) return debug(`no usage or context_length for ${sid}`);
    // With the threshold cached, skip the worker when the number hasn't changed.
    const cached = wholeWindow ? { threshold: null } : cachedThreshold(chat);
    if (cached && alreadySent(sid, used(chat, cached.threshold))) return debug('unchanged');
    if (dryRun) return labelSession(sid, chat);
    const args = [SELF, '--label', sid, JSON.stringify(chat), ...(wholeWindow ? ['--window'] : [])];
    const child = spawn(process.execPath, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', (e) => debug(`worker failed to start: ${e.message}`));
    child.unref();
  } catch (e) {
    debug(`failed: ${e?.message ?? e}`);
  }
}

// The chat's numbers and identity, or null without usable token counts.
function parseChat(raw) {
  let chat = raw;
  if (typeof raw === 'string') {
    try {
      chat = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const { tokens, context_length: length } = chat ?? {};
  if (!(typeof tokens === 'number' && tokens >= 0 && typeof length === 'number' && length > 0)) return null;
  return {
    tokens,
    context_length: length,
    model: text(chat.model),
    provider: text(chat.provider),
    base_url: text(chat.base_url),
    api_mode: text(chat.api_mode),
  };
}

function text(v) {
  return typeof v === 'string' ? v.slice(0, 512) : '';
}

// A whole number 0..100: tokens over the compaction threshold, else over the whole window.
function used(chat, threshold) {
  const of = threshold > 0 ? threshold : chat.context_length;
  return Math.round(Math.min(100, (chat.tokens / of) * 100));
}

function safeId(v) {
  return typeof v === 'string' && /^[A-Za-z0-9_.-]{1,128}$/.test(v) ? v : null;
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  } catch {
    return fallback;
  }
}

function writeState(name, text) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(path.join(STATE_DIR, name), text);
  } catch {
    // Best-effort: without it, the next call just does the work again.
  }
}

// post_compaction: `old` rotated to `sid`. Lets the lookup find the terminal that still knows the old id.
function remember(old, sid) {
  if (!old || old === sid) return;
  const aliases = readJson(path.join(STATE_DIR, 'aliases.json'), {});
  aliases[sid] = old;
  writeState('aliases.json', JSON.stringify(aliases));
  debug(`${old} is now ${sid}`);
}

// Whether `value` was labelled for `sid` in the last 10 minutes. Only a label that succeeded counts.
function alreadySent(sid, value) {
  const marker = path.join(STATE_DIR, `last-${sid}`);
  try {
    return Date.now() - fs.statSync(marker).mtimeMs < RESEND_MS && fs.readFileSync(marker, 'utf8') === String(value);
  } catch {
    return false;
  }
}

function labelSession(sid, chat) {
  if (!safeId(sid) || !chat) return;
  const threshold = wholeWindow ? null : compactionThreshold(chat);
  const value = used(chat, threshold);
  if (alreadySent(sid, value)) return debug(`unchanged (${value})`);
  debug(`${chat.tokens} of ${threshold > 0 ? `${threshold} (compaction)` : `${chat.context_length} (window)`}`);
  const ids = lineage(sid);
  const terminal = fromHerdrResume(ids) ?? fromHermesLease(ids);
  if (!terminal) return debug(`no Herdr terminal holds ${ids.join(' <- ')}`);
  if (hcLabel(terminal, value) && !dryRun) writeState(`last-${sid}`, String(value));
}

// --- The compaction threshold, from Hermes itself ---

function thresholdKey(chat) {
  return [chat.model, chat.provider, chat.base_url, chat.api_mode, chat.context_length].join('|');
}

function configStamp() {
  try {
    return fs.statSync(path.join(hermesHome(), 'config.yaml')).mtimeMs;
  } catch {
    return 0;
  }
}

// { threshold } from the cache (null: measure against the window), or undefined when it must be asked again.
function cachedThreshold(chat) {
  const entry = readJson(path.join(STATE_DIR, 'thresholds.json'), {})[thresholdKey(chat)];
  if (!entry || entry.config !== configStamp()) return undefined;
  if (entry.threshold == null && Date.now() - entry.at > RETRY_HELPER_MS) return undefined;
  return { threshold: entry.threshold };
}

// The token count where Hermes compacts this chat, or null (compaction off, or Hermes couldn't say).
function compactionThreshold(chat) {
  const cached = cachedThreshold(chat);
  if (cached) return cached.threshold;
  const answer = askHermes(chat);
  const threshold = answer?.enabled && answer.threshold_tokens > 0 ? answer.threshold_tokens : null;
  const file = path.join(STATE_DIR, 'thresholds.json');
  const all = readJson(file, {});
  all[thresholdKey(chat)] = { threshold, config: configStamp(), at: Date.now() };
  writeState('thresholds.json', JSON.stringify(all));
  return threshold;
}

function askHermes(chat) {
  const home = hermesHome();
  const python = hermesPython(home);
  const agentDir = process.env.HERMES_AGENT_DIR || path.join(home, 'hermes-agent');
  if (!python) return (debug(`no Hermes Python under ${home}; set HERMES_PYTHON`), null);
  // How Hermes starts itself: isolated mode, hermes-agent first on sys.path, its bootstrap for the venv.
  const boot =
    'import sys, runpy; sys.path.insert(0, sys.argv[1]); import hermes_bootstrap; ' +
    "sys.argv = sys.argv[2:]; runpy.run_path(sys.argv[0], run_name='__main__')";
  const helper = path.join(path.dirname(SELF), 'hermes-ctx-threshold.py');
  const run = spawnSync(python, ['-I', '-c', boot, agentDir, helper, JSON.stringify(chat)], {
    encoding: 'utf8',
    env: { ...process.env, HERMES_HOME: home },
    timeout: 60000,
    windowsHide: true,
  });
  try {
    const answer = JSON.parse(run.stdout.trim().split('\n').pop());
    debug(`Hermes compacts ${chat.model} at ${answer.threshold_tokens} of ${chat.context_length}`);
    return answer;
  } catch {
    debug(`threshold helper failed (exit ${run.status}): ${String(run.stderr ?? run.error ?? '').slice(-300)}`);
    return null;
  }
}

function hermesPython(home) {
  if (process.env.HERMES_PYTHON) return process.env.HERMES_PYTHON;
  const candidates = [];
  try {
    const tools = path.join(home, 'tools');
    for (const name of fs
      .readdirSync(tools)
      .filter((n) => n.startsWith('python-'))
      .toSorted()
      .toReversed())
      candidates.push(path.join(tools, name, 'python.exe'), path.join(tools, name, 'bin', 'python3'));
  } catch {
    // No bundled Python (not the Windows installer's layout).
  }
  for (const venv of ['venv', '.venv']) {
    const dir = path.join(process.env.HERMES_AGENT_DIR || path.join(home, 'hermes-agent'), venv);
    candidates.push(path.join(dir, 'Scripts', 'python.exe'), path.join(dir, 'bin', 'python'));
  }
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

// --- Which Herdr terminal holds the session ---

// The session's ids, newest first: `sid` and the ids it rotated from.
function lineage(sid) {
  const aliases = readJson(path.join(STATE_DIR, 'aliases.json'), {});
  const ids = [sid];
  for (let id = aliases[sid]; id && !ids.includes(id) && ids.length < 50; id = aliases[id]) ids.push(id);
  return ids;
}

function herdrTerminalsFile() {
  if (process.env.HERDR_CORE_TERMINALS) return process.env.HERDR_CORE_TERMINALS;
  if (process.platform === 'win32' && process.env.LOCALAPPDATA)
    return path.join(process.env.LOCALAPPDATA, 'herdr-core', 'default', 'terminals.json');
  return null;
}

// The live terminal whose OSC 7577 resume command is `… --resume <one of ids>`.
function fromHerdrResume(ids) {
  const file = herdrTerminalsFile();
  const state = file && readJson(file, null);
  if (!state) return (debug(`no Herdr terminal state at ${file}`), null);
  for (const t of Object.values(state.terminals ?? {})) {
    if (t?.state !== 'live' || !safeTerminal(t.address)) continue;
    for (const word of Object.values(t.resume?.words ?? {})) {
      const argv = word?.record?.gone_since == null ? word?.record?.argv : null;
      const at = Array.isArray(argv) ? argv.indexOf('--resume') : -1;
      if (at >= 0 && ids.includes(argv[at + 1])) return (debug(`${t.address} resumes ${argv[at + 1]}`), t.address);
    }
  }
  return null;
}

function hermesHome() {
  if (process.env.HERMES_HOME) return process.env.HERMES_HOME;
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) return path.join(process.env.LOCALAPPDATA, 'hermes');
  return path.join(os.homedir(), '.hermes');
}

// The terminal running the CLI process whose lease names one of `ids`.
function fromHermesLease(ids) {
  const registry = readJson(path.join(hermesHome(), 'runtime', 'active_sessions.json'), null);
  const pids = new Set();
  for (const e of registry?.entries ?? []) {
    if (!(ids.includes(e?.session_id) || ids.includes(e?.metadata?.live_session_id))) continue;
    if (!Number.isInteger(e.pid) || e.pid <= 0) continue;
    pids.add(e.pid);
    const parent = parentPid(e.pid);
    if (parent) pids.add(parent);
  }
  if (!pids.size) return (debug(`no CLI lease for ${ids.join(' <- ')}`), null);
  for (const t of hcJson(['ls', '--json'])?.terminals ?? []) {
    if (t.state !== 'live' || !safeTerminal(t.address)) continue;
    if (pids.has(hcJson(['get', t.address, '--json'])?.foreground?.pid)) return t.address;
  }
  return null;
}

function parentPid(pid) {
  const run =
    process.platform === 'win32'
      ? spawnSync(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').ParentProcessId`,
          ],
          { encoding: 'utf8', windowsHide: true, timeout: 15000 },
        )
      : spawnSync('ps', ['-o', 'ppid=', '-p', String(pid)], { encoding: 'utf8', timeout: 5000 });
  const parent = Number.parseInt(run.stdout ?? '', 10);
  return Number.isInteger(parent) && parent > 0 ? parent : null;
}

function safeTerminal(t) {
  return typeof t === 'string' && /^[A-Za-z0-9_./-]{1,64}$/.test(t);
}

function hcJson(args) {
  const run = spawnSync(hcPath(), args, { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  try {
    return JSON.parse(run.stdout);
  } catch {
    return null;
  }
}

function hcLabel(terminal, value) {
  if (dryRun) {
    process.stderr.write(`hermes-ctx-hook: would run: hc label ${terminal} ${KEY}=${value}\n`);
    return true;
  }
  const run = spawnSync(hcPath(), ['label', terminal, `${KEY}=${value}`], { windowsHide: true, timeout: 15000 });
  debug(`hc label ${terminal} ${KEY}=${value}: exit ${run.status}`);
  return run.status === 0;
}

// hc from HC_BIN, else ~/.local/bin/hc (where herdr-core installs it on Linux and macOS), else PATH.
function hcPath() {
  if (process.env.HC_BIN) return process.env.HC_BIN;
  const local = path.join(os.homedir(), '.local', 'bin', 'hc');
  return process.platform !== 'win32' && fs.existsSync(local) ? local : 'hc';
}
