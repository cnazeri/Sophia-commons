/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { markAsked, parseAsked, shouldAskNear } from './near-prompt-rule.ts';

test('a member who was never asked is asked', () => {
  assert.equal(shouldAskNear([], 'u1'), true);
  assert.equal(shouldAskNear(['u2'], 'u1'), true);
});

test('a member who was asked before is not asked again', () => {
  assert.equal(shouldAskNear(['u1'], 'u1'), false);
});

test('no signed-in member, no question', () => {
  assert.equal(shouldAskNear([], null), false);
  assert.equal(shouldAskNear([], ''), false);
});

test('marking adds the member once and keeps the others', () => {
  assert.deepEqual(markAsked(['u2'], 'u1'), ['u2', 'u1']);
  assert.deepEqual(markAsked(['u1'], 'u1'), ['u1']);
});

test('marking does not change the list it was given', () => {
  const before = ['u2'];
  markAsked(before, 'u1');
  assert.deepEqual(before, ['u2']);
});

test('stored text that is missing or broken reads as nobody asked', () => {
  assert.deepEqual(parseAsked(null), []);
  assert.deepEqual(parseAsked('not json'), []);
  assert.deepEqual(parseAsked('{"a":1}'), []);
  assert.deepEqual(parseAsked('["u1", 5, "u2"]'), ['u1', 'u2']);
});
