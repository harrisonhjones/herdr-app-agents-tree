// Each agent's context-window use, from the `ctx.percent` label on its terminal (`hc label <t> ctx.percent=42`).
// Any program can set it; examples/claude-statusline.mjs does for Claude Code. The row shows it after the machine
// tag: green, amber from 50%, red from 80%.
// Pure: no herdr or gpui import, so Node tests load it.

export const CTX_KEY = 'ctx.percent';
export const CTX_TEXT_SIZE = 10.5;

/** The percent in a terminal's labels, rounded and clamped to 0..100, or null when absent or not a number. */
export function ctxPercent(labels) {
  const raw = labels && typeof labels === 'object' ? labels[CTX_KEY] : undefined;
  if (raw == null || String(raw).trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.min(100, Math.max(0, n)));
}

/** The theme color the percent is drawn in: `ansi2` (green) under 50, `ansi3` (amber) from 50, `ansi1` (red) from 80. */
export const ctxColor = (n) => (n >= 80 ? 'ansi1' : n >= 50 ? 'ansi3' : 'ansi2');

/** The badge's text and tooltip. */
export const ctxText = (n) => `${n}%`;
export const ctxTip = (n) => `Context window ${n}% used`;
