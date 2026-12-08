// node --test mods/agents-tree/labels.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isQuiet,
  labelList,
  ownCount,
  tabTerminals,
  labelled,
  pillTip,
  pill,
  popupOverlay,
  popupView,
  pillIcon,
} from './labels.js';

test('isQuiet: the herdr. prefix, and where', () => {
  assert.equal(isQuiet('where'), true);
  assert.equal(isQuiet('where.x'), false);
  assert.equal(isQuiet('herdr.space'), true);
  assert.equal(isQuiet('herdr.pinned'), true);
  assert.equal(isQuiet('herdrx'), false);
  // Other programs' labels are their own.
  assert.equal(isQuiet('tool.summary'), false);
  assert.equal(isQuiet('agent.title'), false);
  assert.equal(isQuiet('issue'), false);
});

test('labelList: own labels by key, then the quiet ones by key; values as strings', () => {
  const got = labelList({
    'herdr.tab': 't1',
    issue: 'review:7',
    'herdr.seen': 34,
    'herdr.space': 's1',
    where: 'x',
    empty: null,
  });
  assert.deepEqual(got, [
    ['empty', ''],
    ['issue', 'review:7'],
    ['herdr.seen', '34'],
    ['herdr.space', 's1'],
    ['herdr.tab', 't1'],
    ['where', 'x'],
  ]);
});

test('labelList: anything but an object is no labels', () => {
  for (const v of [undefined, null, 'a=b', 3, ['a']]) assert.deepEqual(labelList(v), []);
});

test('ownCount ignores herdr.* and where', () => {
  assert.equal(ownCount({ where: '~ / 1', 'herdr.seen': '3' }), 0);
  assert.equal(ownCount({ 'herdr.space': 's', 'herdr.tab': 't' }), 0);
  assert.equal(ownCount({ 'herdr.space': 's', 'herdr.seen': '10', 'herdr.pinned': '1' }), 0);
  assert.equal(ownCount({ 'herdr.space': 's', issue: 'ticket:9', role: 'x' }), 2);
  assert.equal(ownCount(undefined), 0);
});

test("tabTerminals: the tab's terminal panes, in order, once each; mod panes skipped", () => {
  const ps = [
    { tab: 'a', terminal: 't2' },
    { tab: 'b', terminal: 't9' },
    { tab: 'a', terminal: null, mod: 'files' },
    { tab: 'a', terminal: 'dev2/t3' },
    { tab: 'a', terminal: 't2' },
  ];
  assert.deepEqual(tabTerminals('a', ps), ['t2', 'dev2/t3']);
  assert.deepEqual(tabTerminals('z', ps), []);
  assert.deepEqual(tabTerminals('a', undefined), []);
});

const TERMS = new Map([
  ['t1', { address: 't1', name: 'agent', labels: { 'herdr.space': 's', 'herdr.seen': '10', where: 'w', role: 'x' } }],
  // A terminal with only the labels Herdr sets: no pill.
  ['t4', { address: 't4', labels: { 'herdr.space': 's', where: '~ / 1', 'herdr.seen': '10', 'herdr.tab': 'tb1' } }],
  ['t2', { address: 't2', labels: { 'herdr.space': 's', 'herdr.tab': 'x' } }],
  ['dev2/t3', { address: 'dev2/t3', program: { name: 'My Agent' }, labels: { issue: 'review:42', role: 'r' } }],
]);

test('labelled: only terminals with an own label, deduplicated, in order', () => {
  const got = labelled(['dev2/t3', 't2', 't1', 'dev2/t3', 'gone'], TERMS);
  assert.deepEqual(
    got.map((e) => [e.address, e.name, e.own]),
    [
      ['dev2/t3', 'My Agent', 2],
      ['t1', 'agent', 1],
    ],
  );
  assert.deepEqual(got[1].labels, [
    ['role', 'x'],
    ['herdr.seen', '10'],
    ['herdr.space', 's'],
    ['where', 'w'],
  ]);
  assert.deepEqual(labelled(['t2'], TERMS), []);
  assert.deepEqual(labelled(['t4'], TERMS), []);
  assert.deepEqual(labelled(undefined, TERMS), []);
});

test('pillTip counts own labels across terminals', () => {
  assert.equal(pillTip(labelled(['t1'], TERMS)), '1 label · click to show');
  assert.equal(pillTip(labelled(['t1', 'dev2/t3'], TERMS)), '3 labels · click to show');
});

test('popupOverlay: a popup of the mod itself, with the addresses in props', () => {
  const o = popupOverlay('agents-tree', 'Fix login', ['t1', 't2']);
  assert.deepEqual(o, {
    mod: 'agents-tree',
    kind: 'popup',
    width: 380,
    height: 460,
    props: { labelsPopup: { title: 'Fix login', terminals: ['t1', 't2'] } },
  });
});

// A stand-in for gpui elements: records every call, and runs .when / .hover callbacks.
function fakeEl(kind) {
  const el = { kind, calls: [], kids: [] };
  return new Proxy(el, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return (...args) => {
        target.calls.push([prop, ...args]);
        if (prop === 'child') target.kids.push(args[0]);
        if (prop === 'children') target.kids.push(...args[0]);
        if (prop === 'when' && args[0]) return args[1](el.self);
        return el.self;
      };
    },
  });
}
const UI = {};
for (const k of ['div', 'v_flex', 'h_flex', 'svg'])
  UI[k] = () => {
    const p = fakeEl(k);
    p.self = p;
    return p;
  };
const T = new Proxy({}, { get: (_t, k) => `#${String(k)}` });
const texts = (el) => (typeof el === 'string' ? [el] : (el?.kids ?? []).flatMap(texts));
const call = (el, name) => el.calls.find((c) => c[0] === name);

test('pill: none without own labels; else a quiet tag icon with an id, a tooltip, and a click that stops there', () => {
  assert.equal(pillIcon('agents-tree'), 'mods/agents-tree/tag.svg');
  const ui = { ...UI, icon: 'mods/x/tag.svg' };
  assert.equal(
    pill('p', [], T, ui, () => {}),
    null,
  );
  let opened = 0;
  const p = pill('label-pill-t1', labelled(['t1'], TERMS), T, ui, () => opened++);
  const icon = p.kids[0];
  assert.equal(icon.kind, 'svg');
  assert.equal(call(icon, 'text_color')[1], '#muted');
  assert.equal(call(p, 'bg'), undefined);
  assert.equal(call(p, 'id')[1], 'label-pill-t1');
  assert.equal(call(p, 'tooltip')[1], '1 label · click to show');
  let stopped = 0;
  const cx = { stop_propagation: () => stopped++ };
  call(p, 'on_mouse_down')[2]({}, cx);
  call(p, 'on_click')[1]({}, cx);
  assert.equal(stopped, 2);
  assert.equal(opened, 1);
});

test('popupView: title, a section per terminal when several, every label, a copy click per row', () => {
  const spec = { title: 'Fix login', terminals: ['t1', 'dev2/t3'] };
  const copies = [];
  const v = popupView(spec, TERMS, T, UI, null, (e, key, value) => copies.push([e.address, key, value]));
  const all = texts(v);
  assert.equal(all[0], 'Labels · Fix login');
  for (const s of ['My Agent · dev2/t3', 'agent · t1', 'issue', 'review:42', 'role', 'herdr.seen', 'herdr.space'])
    assert.ok(all.includes(s), s);
  // The list, in the spec's order: a heading and four rows for t1, a heading and two rows for dev2/t3.
  const list = v.kids.at(-1);
  assert.equal(call(list, 'id')[1], 'labels-list');
  assert.ok(call(list, 'max_h') && call(list, 'overflow_y_scroll'));
  assert.equal(list.kids.length, 8);
  call(list.kids[6], 'on_click')[1]({}, {});
  assert.deepEqual(copies, [['dev2/t3', 'issue', 'review:42']]);
});

test('popupView: one terminal has no heading; a copied row says so; nothing left says so', () => {
  const v = popupView({ title: '', terminals: ['t1'] }, TERMS, T, UI, 't1\u0000herdr.seen', () => {});
  const all = texts(v);
  assert.equal(all[0], 'Labels');
  assert.ok(!all.includes('agent · t1'));
  assert.ok(all.includes('Copied'));
  assert.ok(texts(popupView({ terminals: ['t2'] }, TERMS, T, UI, null, () => {})).includes('No labels any more.'));
});
