/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CHAT_PLANS, FREE_QUESTIONS, perMonth, savingsPercent } from './chat-plans.ts';

test('10 free questions in total', () => {
  assert.equal(FREE_QUESTIONS, 10);
});

test('yearly $49.99 first, then monthly $5.99', () => {
  assert.deepEqual(CHAT_PLANS.map((p) => [p.id, p.price, p.period]), [['yearly', 49.99, 'year'], ['monthly', 5.99, 'month']]);
});

test('yearly saves 30%', () => {
  assert.equal(savingsPercent(5.99, 49.99), 30);
});

test('yearly works out to $4.16 a month', () => {
  assert.equal(perMonth(49.99), '$4.16');
});
