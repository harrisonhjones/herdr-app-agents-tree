// node --test mods/agents-tree/flat.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  flatten,
  heightsOf,
  groupsOf,
  HEIGHTS,
  INDENT,
  agentZones,
  subZones,
  hit,
  textWidth,
  statusWidth,
} from './flat.js';

const ag = (address, space, status = 'idle', extra = {}) => ({ address, space, status, pinned: false, ...extra });
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
const rankOf = (a) => RANK[a.status];
const kids = (map) => (a) =>
  (map[a.address] ?? []).map((addr, i, all) => ({ t: { address: addr }, lines: [i === all.length - 1 ? '└' : '├'] }));
const base = (over) => ({
  collapsed: false,
  byPriority: false,
  rankOf,
  spaceOf: (a) => ({ short: a.space, nameKey: a.group ?? null }),
  subsOf: kids({}),
  folded: new Set(),
  groupFolds: new Set(),
  ...over,
});
const keys = (items) => items.map((i) => i.key);

test('priority: sections by urgency, counts from all members', () => {
  const rest = [ag('t1', 's1', 'blocked'), ag('t2', 's1', 'working'), ag('t3', 's2', 'working'), ag('t4', 's2')];
  const items = flatten(base({ byPriority: true, list: rest, pinned: [], rest }));
  assert.deepEqual(keys(items), ['h:sec-4', 'a:t1', 'h:sec-2', 'a:t2', 'a:t3', 'h:sec-1', 'a:t4']);
  assert.equal(items[2].kind, 'section');
  assert.equal(items[2].group.label, 'Working');
  assert.equal(items[2].group.members.length, 2);
  assert.equal(items[0].group.status, 'blocked');
});

test('pinned first, as its own section', () => {
  const p = ag('t9', 's3', 'idle', { pinned: true });
  const rest = [ag('t1', 's1')];
  const items = flatten(base({ list: [p, ...rest], pinned: [p], rest }));
  assert.deepEqual(keys(items), ['h:pinned', 'a:t9', 'h:sp-s1', 'a:t1']);
  assert.equal(items[0].kind, 'section');
  assert.equal(items[2].kind, 'spaceHeader');
});

test('grouped: name groups indent their spaces; folds hide rows but keep counts', () => {
  const rest = [
    ag('t1', 'loose'),
    ag('t2', 'evals', 'done', { group: 'G' }),
    ag('t3', 'evals', 'working', { group: 'G' }),
    ag('t4', 'docs', 'idle', { group: 'G' }),
  ];
  const items = flatten(base({ list: rest, pinned: [], rest }));
  assert.deepEqual(keys(items), ['h:sp-loose', 'a:t1', 'g:G', 'h:sp-evals', 'a:t2', 'a:t3', 'h:sp-docs', 'a:t4']);
  assert.equal(items[2].kind, 'groupHeader');
  assert.equal(items[2].members.length, 3);
  assert.equal(items[3].indent, INDENT);
  assert.equal(items[4].indent, INDENT);
  assert.equal(items[0].indent, 0);

  const g = flatten(base({ list: rest, pinned: [], rest, groupFolds: new Set(['G']) }));
  assert.deepEqual(keys(g), ['h:sp-loose', 'a:t1', 'g:G']);
  assert.equal(g[2].members.length, 3);

  const s = flatten(base({ list: rest, pinned: [], rest, folded: new Set(['sp-evals']) }));
  assert.deepEqual(keys(s), ['h:sp-loose', 'a:t1', 'g:G', 'h:sp-evals', 'h:sp-docs', 'a:t4']);
  assert.equal(s[3].group.members.length, 2);
});

test("sub-agents follow their agent unless it's folded; keys stay unique", () => {
  const p = ag('t2', 's1', 'idle', { pinned: true });
  const rest = [ag('t1', 's1')];
  const subsOf = kids({ t1: ['t2', 't5'], t2: ['t5'] });
  const items = flatten(base({ list: [p, ...rest], pinned: [p], rest, subsOf }));
  assert.deepEqual(keys(items), ['h:pinned', 'a:t2', 's:t2>t5', 'h:sp-s1', 'a:t1', 's:t1>t2', 's:t1>t5']);
  assert.equal(new Set(keys(items)).size, items.length);
  assert.equal(items[4].subs.length, 2);
  const f = flatten(base({ list: [p, ...rest], pinned: [p], rest, subsOf, folded: new Set(['t1']) }));
  assert.deepEqual(keys(f), ['h:pinned', 'a:t2', 's:t2>t5', 'h:sp-s1', 'a:t1']);
  assert.equal(f[4].subs.length, 2);
});

test('collapsed rail: numbered agents only', () => {
  const list = [ag('t1', 's1'), ag('t2', 's2')];
  const items = flatten(base({ collapsed: true, list, pinned: [], rest: list, subsOf: kids({ t1: ['t3'] }) }));
  assert.deepEqual(keys(items), ['a:t1', 'a:t2']);
  assert.deepEqual(
    items.map((i) => i.index),
    [0, 1],
  );
  assert.ok(items.every((i) => i.rail && i.height === HEIGHTS.rail));
});

test('heights per kind', () => {
  const rest = [ag('t1', 'loose'), ag('t2', 'evals', 'idle', { group: 'G' })];
  const items = flatten(base({ list: rest, pinned: [], rest, subsOf: kids({ t2: ['t3'] }) }));
  assert.deepEqual(
    items.map((i) => i.kind),
    ['spaceHeader', 'agent', 'groupHeader', 'spaceHeader', 'agent', 'sub'],
  );
  assert.deepEqual(heightsOf(items), [30, 30, 32, 30, 30, 26]);
});

test('groupsOf: a space that comes back later starts a new group, as neighbours make groups', () => {
  const rest = [ag('t1', 'a'), ag('t2', 'b'), ag('t3', 'a')];
  const g = groupsOf([], rest, { byPriority: false, rankOf, spaceOf: (a) => ({ short: a.space, nameKey: null }) });
  assert.deepEqual(
    g.map((x) => x.id),
    ['sp-a', 'sp-b', 'sp-a'],
  );
  const items = flatten(base({ list: rest, pinned: [], rest }));
  assert.deepEqual(keys(items), ['h:sp-a', 'a:t1', 'h:sp-b', 'a:t2', 'h:sp-a#1', 'a:t3']);
});

test('agent row zones: pin hangs off the status; fold and pill in order to the left', () => {
  const w = 440;
  const z = agentZones(w, {
    status: 'idle',
    compact: true,
    age: '17m',
    subs: 2,
    foldedSubs: false,
    machine: 'dev2',
    pill: true,
    icon: true,
  });
  const at = Object.fromEntries(z.map((x) => [x.part, x]));
  // status 13, gap 9: the pin's right edge.
  assert.equal(at.pin.to, w - 8 - 13 - 9);
  assert.equal(at.pin.to - at.pin.from, 17);
  assert.ok(at.fold.to < at.pin.from - 9);
  assert.ok(at.pill.to < at.fold.from - 9);
  assert.deepEqual([at.iconFold.from, at.iconFold.to], [8, 24]);
  assert.equal(hit(z, 12), 'iconFold');
  assert.equal(hit(z, at.pin.from + 3), 'pin');
  assert.equal(hit(z, (at.fold.from + at.fold.to) / 2), 'fold');
  assert.equal(hit(z, (at.pill.from + at.pill.to) / 2), 'pill');
  assert.equal(hit(z, 200), null);
  assert.equal(hit(z, w - 10), null);
  // No sub-agents: no fold zone and no icon fold.
  const plain = agentZones(w, {
    status: 'working',
    compact: false,
    age: '2m',
    subs: 0,
    machine: null,
    pill: false,
    icon: true,
  });
  assert.deepEqual(
    plain.map((x) => x.part),
    ['pin'],
  );
});

test('agent row zones: a context % moves the pill left by its width and a gap', () => {
  const row = { status: 'idle', compact: true, age: '3m', subs: 0, machine: 'dev2', pill: true, icon: true };
  const without = agentZones(400, row).find((z) => z.part === 'pill');
  const withCtx = agentZones(400, { ...row, ctx: '12%' }).find((z) => z.part === 'pill');
  assert.ok(Math.abs(without.from - withCtx.from - (9 + textWidth('12%', 10.5))) < 1e-9);
  // The pin and the age don't move.
  assert.deepEqual(
    agentZones(400, { ...row, ctx: '12%' }).find((z) => z.part === 'pin'),
    agentZones(400, row).find((z) => z.part === 'pin'),
  );
});

test('estimated widths match the screenshot within a couple of px', () => {
  // Measured at zoom 1: "dev2" at 10px ~23, "12%" at 10.5px ~19, "21m" at 11px ~19.
  assert.ok(Math.abs(textWidth('dev2', 10) - 23) <= 2);
  assert.ok(Math.abs(textWidth('12%', 10.5) - 19) <= 2);
  assert.ok(Math.abs(textWidth('21m', 11) - 19.5) <= 2);
  assert.equal(statusWidth('blocked', true), 14);
});

test('sub row zone: the pill just before the status', () => {
  const z = subZones(300, { status: 'working', compact: true, pill: true });
  assert.deepEqual(z, [{ part: 'pill', from: 300 - 8 - 14 - 19, to: 300 - 8 - 14 }]);
  assert.deepEqual(subZones(300, { status: 'idle', pill: false }), []);
});
