/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CHAT_PLANS, FREE_QUESTIONS, perMonth, savingsPercent } from './chat-plans.ts';

test('10 free questions in total', () => {
  assert.equal(FREE_QUESTIONS, 10);
});

test('yearly $59.99 first, then monthly $6.99', () => {
  assert.deepEqual(CHAT_PLANS.map((p) => [p.id, p.price, p.period]), [['yearly', 59.99, 'year'], ['monthly', 6.99, 'month']]);
});

test('yearly saves 28%', () => {
  assert.equal(savingsPercent(6.99, 59.99), 28);
});

test('yearly works out to $4.99 a month', () => {
  assert.equal(perMonth(59.99), '$4.99');
});

test('with store prices, every line uses the store currency and the saving comes from store prices', async () => {
  const { planLines } = await import('./chat-plans.ts');
  const de = planLines({ monthly: { price: 6.99, priceString: '6,99 €' }, yearly: { price: 54.99, priceString: '54,99 €', pricePerMonthString: '4,58 €' } });
  assert.deepEqual(de, { yearly: '54,99 €', monthly: '6,99 €', perMonth: '4,58 €', save: 34 });
});

test('before the store answers, US prices show and nothing mixes currencies', async () => {
  const { planLines } = await import('./chat-plans.ts');
  assert.deepEqual(planLines({}), { yearly: '$59.99', monthly: '$6.99', perMonth: '$4.99', save: 28 });
  const half = planLines({ yearly: { price: 54.99, priceString: '54,99 €', pricePerMonthString: '4,58 €' } });
  assert.deepEqual(half, planLines({}));
});
