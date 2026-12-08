// Name-prefix groups for the Spaces and Agents trees.
// A named space called `group/name` belongs to `group` and is shown as `name`; the first "/" splits.
// No "/", or nothing on one side of it, is ungrouped. Pure: no herdr imports, tested by grouping.test.mjs.

// A space's group and the name to show for it. `named: false` (Herdr named it after its folder or
// repo) is never grouped: only a name someone gave it says where it belongs.
export function splitName(name, named = true) {
  const s = typeof name === 'string' ? name : '';
  const i = s.indexOf('/');
  if (named === false || i < 0) return { group: null, name: s };
  const group = s.slice(0, i).trim();
  const rest = s.slice(i + 1).trim();
  if (!group || !rest) return { group: null, name: s };
  return { group, name: rest };
}

// Where a group's fold is remembered: groups are per machine, as spaces are.
export const foldKey = (machine, group) => JSON.stringify([machine ?? null, group]);

// `items` in their order, as sections: the ungrouped ones first (one section, `key: null`), then each
// group in the order its first item appears, each keeping its items' order. `keyOf(item)`: the
// group's key, or null when ungrouped. `follows(item)`: true when the item belongs with the one
// before it whatever its own name (a worktree space drawn under its repo's), so a unit stays whole.
export function sections(items, keyOf, follows = () => false) {
  const loose = [];
  const groups = new Map();
  let last = null; // the section the previous item went into
  for (const item of items) {
    let into;
    if (last && follows(item)) into = last;
    else {
      const key = keyOf(item) ?? null;
      if (key === null) into = loose;
      else {
        if (!groups.has(key)) groups.set(key, []);
        into = groups.get(key);
      }
    }
    into.push(item);
    last = into;
  }
  const out = [];
  if (loose.length) out.push({ key: null, items: loose });
  for (const [key, list] of groups) out.push({ key, items: list });
  return out;
}

// What a heading says about its agents, most urgent first; only states with at least one.
export const BADGES = [
  { status: 'blocked', glyph: '!' },
  { status: 'done', glyph: '✓' },
  { status: 'working', glyph: '◐' },
];

export function tally(statuses) {
  const n = { blocked: 0, done: 0, working: 0 };
  for (const s of statuses) if (s in n) n[s] += 1;
  return BADGES.filter((b) => n[b.status] > 0).map((b) => ({ ...b, count: n[b.status] }));
}

// The heading's text: `▾ work (3)`, `▸` when folded.
export const heading = (group, count, folded) => `${folded ? '▸' : '▾'} ${group} (${count})`;

// Folds as stored (a JSON array of keys); anything unreadable is no folds.
export function loadFolds(raw) {
  try {
    const v = JSON.parse(raw ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((k) => typeof k === 'string') : []);
  } catch {
    return new Set();
  }
}

export const saveFolds = (folds) => JSON.stringify([...folds].sort());

export function toggleFold(folds, key) {
  const next = new Set(folds);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}
