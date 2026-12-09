import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CTX_KEY, ctxPercent, ctxColor, ctxText, ctxTip } from './ctx.js';

test('ctxPercent reads the ctx.percent label', () => {
  assert.equal(CTX_KEY, 'ctx.percent');
  assert.equal(ctxPercent({ 'ctx.percent': '42' }), 42);
  assert.equal(ctxPercent({ 'ctx.percent': 7 }), 7);
});

test('ctxPercent rounds and clamps', () => {
  assert.equal(ctxPercent({ 'ctx.percent': '41.6' }), 42);
  assert.equal(ctxPercent({ 'ctx.percent': '-3' }), 0);
  assert.equal(ctxPercent({ 'ctx.percent': '130' }), 100);
});

test('ctxPercent: null when absent, empty or not a number', () => {
  assert.equal(ctxPercent(undefined), null);
  assert.equal(ctxPercent(null), null);
  assert.equal(ctxPercent({}), null);
  assert.equal(ctxPercent({ 'ctx.percent': '' }), null);
  assert.equal(ctxPercent({ 'ctx.percent': '  ' }), null);
  assert.equal(ctxPercent({ 'ctx.percent': 'lots' }), null);
  assert.equal(ctxPercent({ 'ctx.percent': 'Infinity' }), null);
  assert.equal(ctxPercent({ 'claude.ctx': '42' }), null);
});

test('ctxColor: green, amber from 50, red from 80', () => {
  assert.equal(ctxColor(0), 'ansi2');
  assert.equal(ctxColor(49), 'ansi2');
  assert.equal(ctxColor(50), 'ansi3');
  assert.equal(ctxColor(79), 'ansi3');
  assert.equal(ctxColor(80), 'ansi1');
  assert.equal(ctxColor(100), 'ansi1');
});

test('ctxText and ctxTip', () => {
  assert.equal(ctxText(42), '42%');
  assert.equal(ctxTip(42), 'Context window 42% used');
});
