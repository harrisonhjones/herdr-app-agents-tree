// node --test mods/agents-tree/grouping.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitName, sections, tally, heading, foldKey, loadFolds, saveFolds, toggleFold } from './grouping.js';

test('splitName splits on the first slash', () => {
  assert.deepEqual(splitName('work/api'), { group: 'work', name: 'api' });
  assert.deepEqual(splitName('a/b/c'), { group: 'a', name: 'b/c' });
  assert.deepEqual(splitName(' personal / shadow '), { group: 'personal', name: 'shadow' });
});

test('splitName leaves ungrouped names alone', () => {
  assert.deepEqual(splitName('Scratch'), { group: null, name: 'Scratch' });
  assert.deepEqual(splitName('/x'), { group: null, name: '/x' });
  assert.deepEqual(splitName('x/'), { group: null, name: 'x/' });
  assert.deepEqual(splitName(''), { group: null, name: '' });
  assert.deepEqual(splitName(undefined), { group: null, name: '' });
  // Herdr's own name (a folder) is never a group.
  assert.deepEqual(splitName('~/code', false), { group: null, name: '~/code' });
});

// Some spaces on one machine, in the layout's order.
const SPACES = [
  'home',
  'personal/dashboard',
  'personal/notes',
  'personal/migration',
  'Scratch',
  'work/api',
  'work/evals',
  'work/docs',
  'work-side/website',
].map((name, i) => ({ id: `s${i}`, name, named: name !== 'home' }));
const keyOf = (s) => {
  const g = splitName(s.name, s.named).group;
  return g === null ? null : foldKey('dev2', g);
};

test('sections: ungrouped first, then groups by first appearance, order kept', () => {
  const out = sections(SPACES, keyOf).map((s) => [s.key && JSON.parse(s.key)[1], s.items.map((x) => x.name)]);
  assert.deepEqual(out, [
    [null, ['home', 'Scratch']],
    ['personal', ['personal/dashboard', 'personal/notes', 'personal/migration']],
    ['work', ['work/api', 'work/evals', 'work/docs']],
    ['work-side', ['work-side/website']],
  ]);
});

test('sections: a new space work/test joins work, at its end', () => {
  const more = [...SPACES, { id: 'new', name: 'work/test', named: true }];
  const wm = sections(more, keyOf).find((s) => s.key === foldKey('dev2', 'work'));
  assert.deepEqual(
    wm.items.map((x) => x.name),
    ['work/api', 'work/evals', 'work/docs', 'work/test'],
  );
});

test('sections: groups that are split up in the list are put together', () => {
  const items = ['a/1', 'b/1', 'a/2', 'x', 'b/2'].map((name) => ({ name, named: true }));
  const out = sections(items, keyOf).map((s) => s.items.map((x) => x.name));
  assert.deepEqual(out, [['x'], ['a/1', 'a/2'], ['b/1', 'b/2']]);
});

test('sections: a follower stays with the item before it', () => {
  const items = [{ name: 'work/repo' }, { name: 'feature-x', tree: '└─' }, { name: 'other' }].map((x) => ({
    named: true,
    ...x,
  }));
  const out = sections(items, keyOf, (x) => Boolean(x.tree)).map((s) => s.items.map((x) => x.name));
  assert.deepEqual(out, [['other'], ['work/repo', 'feature-x']]);
});

test('sections of nothing is nothing', () => {
  assert.deepEqual(sections([], keyOf), []);
});

test('tally counts blocked, done and working, most urgent first', () => {
  assert.deepEqual(tally(['idle', 'working', 'blocked', 'working', 'done', null, 'unknown']), [
    { status: 'blocked', glyph: '!', count: 1 },
    { status: 'done', glyph: '✓', count: 1 },
    { status: 'working', glyph: '◐', count: 2 },
  ]);
  assert.deepEqual(tally(['idle', 'idle']), []);
});

test('heading', () => {
  assert.equal(heading('work', 3, false), '▾ work (3)');
  assert.equal(heading('personal', 3, true), '▸ personal (3)');
});

test('folds round-trip and survive bad input', () => {
  const k = foldKey('dev2', 'personal');
  assert.equal(k, '["dev2","personal"]');
  assert.equal(foldKey(undefined, 'x'), '[null,"x"]');
  let f = toggleFold(new Set(), k);
  assert.ok(f.has(k));
  assert.deepEqual(loadFolds(saveFolds(f)), f);
  f = toggleFold(f, k);
  assert.equal(f.size, 0);
  assert.equal(loadFolds('not json').size, 0);
  assert.equal(loadFolds('{"a":1}').size, 0);
  assert.equal(loadFolds(null).size, 0);
  assert.deepEqual([...loadFolds('["a", 3, "b"]')], ['a', 'b']);
});
