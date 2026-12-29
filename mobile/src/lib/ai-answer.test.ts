/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { askOrPaywall, consentStep, splitAnswer } from './ai-answer.ts';

test('source links after the answer become cards, the text stays', () => {
  const out = splitAnswer('Two are close by.\n\n- [Sacramento Waldorf School](https://sophiacommons.org/listing/a1)\n- [Rudolf Steiner\'s works](https://sophiacommons.org/library)');
  assert.equal(out.body, 'Two are close by.');
  assert.deepEqual(out.links, [
    { title: 'Sacramento Waldorf School', url: 'https://sophiacommons.org/listing/a1' },
    { title: "Rudolf Steiner's works", url: 'https://sophiacommons.org/library' },
  ]);
});

test('a link inside a sentence keeps its words and becomes a card too', () => {
  const out = splitAnswer('See [Find a Doctor](https://sophiacommons.org/category/anthroposophic-medicine) for a practitioner.');
  assert.equal(out.body, 'See Find a Doctor for a practitioner.');
  assert.equal(out.links[0].url, 'https://sophiacommons.org/category/anthroposophic-medicine');
});

test('only https links are kept, each once', () => {
  const out = splitAnswer('- [Bad](javascript:alert(1))\n- [A](https://a.example)\n- [A again](https://a.example)');
  assert.deepEqual(out.links, [{ title: 'A', url: 'https://a.example' }]);
  assert.ok(!out.body.includes('javascript'));
});

test('bold markers are removed from the text', () => {
  assert.equal(splitAnswer('**Yes**, there is one.').body, 'Yes, there is one.');
});

test('free users see the count; paid users and unknown counts see none', () => {
  assert.equal(askOrPaywall({ paid: false, left: 7 }), 'count');
  assert.equal(askOrPaywall({ paid: false, left: 0 }), 'paywall');
  assert.equal(askOrPaywall({ paid: true, left: 0 }), 'ask');
  assert.equal(askOrPaywall({ paid: false, left: null }), 'ask');
});

test('a 429 shows the month limit, the confirming note or the paywall', async () => {
  const { limitAction } = await import('./ai-answer.ts');
  assert.equal(limitAction({ member: true, localActive: true }), 'month_limit');
  assert.equal(limitAction({ member: true, localActive: false }), 'month_limit');
  assert.equal(limitAction({ member: false, localActive: true }), 'confirming');
  assert.equal(limitAction({ member: false, localActive: false }), 'paywall');
});

test('Apple 5.1.2(i): nothing goes to the AI before the person agrees', () => {
  assert.equal(consentStep(null), 'wait', 'still reading the saved answer: show nothing yet');
  assert.equal(consentStep(false), 'ask', 'never agreed: show the permission screen');
  assert.equal(consentStep(true), 'ok');
});
