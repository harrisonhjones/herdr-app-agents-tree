// The Agents list as one flat array of items, for a lazy list (v_virtual_list) that builds only the rows on
// screen. Pure: no herdr or gpui import, tested by flat.test.mjs. main.js hands in the agents (already sorted and
// ordered), how to read a space's group and an agent's sub-agents, and the fold state; it gets back the items, each
// with its exact height, in the order they're drawn.
//
// Also the geometry of an agent row's right-hand cluster, so a click on the row (a lazy list reports only which
// row: on_item_click) can be told apart into pin, fold chevron and label pill by where the pointer was.

export const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
export const SECTION = { 4: 'Needs you', 3: 'Done', 2: 'Working', 1: 'Idle' };
export const SECTION_STATUS = { 4: 'blocked', 3: 'done', 2: 'working' };

// Each kind's height in px, as drawn: a section or space header is h(30) (its pt(8) inside); a name-group heading
// is h(26) under a 6px margin; an agent row h(30); the narrow rail's row and a sub-agent row h(26).
export const HEIGHTS = { section: 30, spaceHeader: 30, groupHeader: 32, agent: 30, rail: 26, sub: 26 };
// A name group's spaces are indented under its heading.
export const INDENT = 12;

/**
 * The groups in list order: Pinned, then priority sections (by urgency) or spaces (neighbours in `rest` make one).
 * opts: { byPriority, rankOf(a), spaceOf(a) => { short, nameKey } }.
 */
export function groupsOf(pinned, rest, { byPriority, rankOf, spaceOf }) {
  const groups = pinned.length
    ? [{ id: 'pinned', label: 'Pinned', status: null, members: [...pinned], nameKey: null }]
    : [];
  for (const a of rest) {
    const r = rankOf(a) || RANK.idle;
    const id = byPriority ? `sec-${r}` : `sp-${a.space}`;
    const last = groups.at(-1);
    if (last?.id === id) last.members.push(a);
    else {
      const s = byPriority ? null : spaceOf(a);
      groups.push({
        id,
        label: byPriority ? SECTION[r] : s?.short || '',
        status: byPriority ? SECTION_STATUS[r] : null,
        members: [a],
        nameKey: byPriority ? null : (s?.nameKey ?? null),
      });
    }
  }
  return groups;
}

/** Runs of neighbouring groups of one name group: [{ key (null: ungrouped), spaces: [group] }]. */
export function byNameRuns(groups) {
  const out = [];
  for (const g of groups) {
    if (g.nameKey && out.at(-1)?.key === g.nameKey) out.at(-1).spaces.push(g);
    else out.push({ key: g.nameKey ?? null, spaces: [g] });
  }
  return out;
}

/**
 * The flat list. opts:
 *   list: every agent in display order (pinned first), for the rail
 *   pinned, rest: the same agents, split
 *   collapsed: the narrow rail (agents only, numbered)
 *   byPriority, rankOf, spaceOf: as groupsOf
 *   subsOf(a): the agent's sub-agent tree, [{ t, lines }] (depth first)
 *   folded: Set of folded group ids and agent addresses (sub-agents hidden)
 *   groupFolds: Set of folded name-group keys
 * Items: { kind, key, height, indent, ... }:
 *   section / spaceHeader: group ({ id, label, status, members }, members counted whether folded or not)
 *   groupHeader: nameKey, members (every agent of the group's spaces)
 *   agent: agent, index (rail number - 1), subs, rail
 *   sub: sub ({ t, lines }), parent (the agent row's address)
 * Keys are unique: a sub-agent can show under two rows (a pinned kept sub-agent and its parent), so its key names its row.
 */
export function flatten({ list, pinned, rest, collapsed, byPriority, rankOf, spaceOf, subsOf, folded, groupFolds }) {
  const items = [];
  if (collapsed) {
    list.forEach((a, i) =>
      items.push({
        kind: 'agent',
        key: `a:${a.address}`,
        height: HEIGHTS.rail,
        indent: 0,
        agent: a,
        index: i,
        subs: [],
        rail: true,
      }),
    );
    return items;
  }
  const agentRows = (a, i, indent) => {
    const subs = subsOf(a);
    items.push({
      kind: 'agent',
      key: `a:${a.address}`,
      height: HEIGHTS.agent,
      indent,
      agent: a,
      index: i,
      subs,
      rail: false,
    });
    if (folded.has(a.address)) return;
    for (const s of subs)
      items.push({
        kind: 'sub',
        key: `s:${a.address}>${s.t.address}`,
        height: HEIGHTS.sub,
        indent,
        sub: s,
        parent: a.address,
      });
  };
  const spaceRows = (g, indent) => {
    const kind = byPriority || g.id === 'pinned' ? 'section' : 'spaceHeader';
    items.push({ kind, key: `h:${g.id}`, height: HEIGHTS[kind], indent, group: g });
    if (folded.has(g.id)) return;
    g.members.forEach((a, i) => agentRows(a, i, indent));
  };
  for (const n of byNameRuns(groupsOf(pinned, rest, { byPriority, rankOf, spaceOf }))) {
    if (!n.key) {
      for (const g of n.spaces) spaceRows(g, 0);
      continue;
    }
    items.push({
      kind: 'groupHeader',
      key: `g:${n.key}`,
      height: HEIGHTS.groupHeader,
      indent: 0,
      nameKey: n.key,
      members: n.spaces.flatMap((g) => g.members),
    });
    if (groupFolds.has(n.key)) continue;
    for (const g of n.spaces) spaceRows(g, INDENT);
  }
  // A space split in two runs (its agents weren't neighbours) heads both: the list throws on a repeated key.
  const seen = new Map();
  for (const it of items) {
    const n = seen.get(it.key) ?? 0;
    seen.set(it.key, n + 1);
    if (n) it.key = `${it.key}#${n}`;
  }
  return items;
}

/** The items' heights, for v_virtual_list (one per item). */
export const heightsOf = (items) => items.map((i) => i.height);

// --- Geometry of a row's right-hand cluster (px, at zoom 1) ---

// Rough advance widths of the UI font (Geist), in ems, measured from a screenshot; anything else counts 0.6.
// Checked against the 1.5x screenshot of rows with a pill, machine tag and age: zones land within 1px.
const EM = { 1: 0.42, '%': 0.72, m: 0.72, d: 0.56, ' ': 0.28, c: 0.55, i: 0.25, l: 0.25, '<': 0.6 };
/** A short text's estimated width at `size` px. */
export const textWidth = (s, size) => [...String(s ?? '')].reduce((w, ch) => w + (EM[ch] ?? 0.6), 0) * size;

// The status mark's width (main.js `status`): spinner 12 + 2 margin, "!" 14, the "Needs you" pill (drawn at this
// fixed width), ring and dot 7 + 6 margin.
export const NEEDS_YOU_W = 64;
export function statusWidth(status, compact) {
  if (status === 'working') return 14;
  if (status === 'blocked') return compact ? 14 : NEEDS_YOU_W;
  return 13;
}

const GAP = 9; // the row's gap
const PAD = 8; // the row's px
const PIN_W = 17; // p(2) + 13
const PILL_W = 19; // px(3) + 13
const ICON_W = 16;

/**
 * Where an agent row's clickable parts are, from the row's own box: [{ part, from, to }] with x in px from the
 * row's left edge, for a row `width` wide. row: { status, compact, age (text or null), subs (count), foldedSubs,
 * machine (text or null), ctx (the context % text, or null), pill (bool), icon (bool) }.
 * Parts: "iconFold", "pin", "fold", "pill".
 */
export function agentZones(width, row) {
  const zones = [];
  if (row.icon && row.subs > 0) zones.push({ part: 'iconFold', from: PAD, to: PAD + ICON_W });
  let x = width - PAD - statusWidth(row.status, row.compact) - GAP;
  // The age box: at least 18 wide, the pin drawn over its right end.
  zones.push({ part: 'pin', from: x - PIN_W, to: x });
  x -= Math.max(18, row.age ? textWidth(row.age, 11) : 0);
  if (row.subs > 0) {
    x -= GAP;
    const w = 17 + (row.foldedSubs ? 3 + textWidth(String(row.subs), 11) : 0);
    zones.push({ part: 'fold', from: x - w, to: x });
    x -= w;
  }
  if (row.ctx) x -= GAP + textWidth(row.ctx, 10.5);
  if (row.machine) x -= GAP + textWidth(row.machine, 10);
  if (row.pill) {
    x -= GAP;
    zones.push({ part: 'pill', from: x - PILL_W, to: x });
  }
  return zones;
}

/** A sub-agent row's label pill, just before its status (gap 0). row: { status, compact, pill }. */
export function subZones(width, row) {
  if (!row.pill) return [];
  const x = width - PAD - statusWidth(row.status, row.compact);
  return [{ part: 'pill', from: x - PILL_W, to: x }];
}

// How far outside an estimated zone a click still counts: the estimates are within a few px, and every zone has a
// 9px gap or more around it. The pin is placed exactly (it hangs off the status mark), so only a pixel.
const SLACK = { pin: 1, iconFold: 2, fold: 3, pill: 3 };

/** The part at x (px from the row's left), or null: the row itself. */
export function hit(zones, x) {
  for (const z of zones) if (x >= z.from - (SLACK[z.part] ?? 0) && x <= z.to + (SLACK[z.part] ?? 0)) return z.part;
  return null;
}
