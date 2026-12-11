import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setting } from './setting.js';

test('setting: a declared layout option wins over the prop', () => {
  assert.equal(setting(false, true, true), false);
  assert.equal(setting(true, false, false), true);
});

test('setting: without the option, a boolean prop', () => {
  assert.equal(setting(undefined, false, true), false);
  assert.equal(setting(undefined, true, false), true);
});

test('setting: neither, or values that are not booleans, give the fallback', () => {
  assert.equal(setting(undefined, undefined, true), true);
  assert.equal(setting(undefined, undefined, false), false);
  assert.equal(setting('yes', 'no', true), true);
  assert.equal(setting(null, 0, false), false);
});
