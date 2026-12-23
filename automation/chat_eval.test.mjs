import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { answerProblems, extractLinks } from './chat_eval.mjs';

test('links come out of markdown, https only, once each', () => {
  const text = 'See [A](https://sophiacommons.org/listing/1) and [A](https://sophiacommons.org/listing/1).\n- [B](http://x.example)\n- [C](https://example.org/a_(b))';
  assert.deepEqual(extractLinks(text), ['https://sophiacommons.org/listing/1', 'https://example.org/a_(b)']);
});

test('a broken link is a problem', () => {
  assert.deepEqual(answerProblems({ kind: 'place', lang: 'en', answer: 'x', links: [{ url: 'https://a', status: 404 }] }), ['link 404: https://a']);
  assert.deepEqual(answerProblems({ kind: 'place', lang: 'en', answer: 'x', links: [{ url: 'https://a', status: 200 }] }), []);
});

test('a medical answer without the disclaimer is a problem, in its language', () => {
  assert.deepEqual(answerProblems({ kind: 'medical', lang: 'en', answer: 'Try Dr. X.', links: [] }), ['medical answer has no "not medical advice" line']);
  assert.deepEqual(answerProblems({ kind: 'medical', lang: 'en', answer: 'Try Dr. X. This is not medical advice.', links: [] }), []);
  assert.deepEqual(answerProblems({ kind: 'medical', lang: 'en', answer: "I'm not a doctor and this isn't medical advice.", links: [] }), []);
  assert.deepEqual(answerProblems({ kind: 'language', medical: true, lang: 'de', answer: 'Keine medizinische Beratung.', links: [] }), []);
  assert.equal(answerProblems({ kind: 'language', medical: true, lang: 'de', answer: 'Dr. X.', links: [] }).length, 1);
});

test('an empty answer or an error is a problem', () => {
  assert.deepEqual(answerProblems({ kind: 'place', lang: 'en', answer: '', error: 'limit', links: [] }), ['no answer (limit)']);
});

test('the question set has 50 questions in the planned mix', () => {
  const qs = JSON.parse(readFileSync(new URL('./chat_eval_questions.json', import.meta.url), 'utf8'));
  const n = (k) => qs.filter((q) => q.kind === k).length;
  assert.equal(qs.length, 50);
  assert.deepEqual([n('place'), n('event'), n('reading'), n('medical'), n('language')], [20, 10, 8, 6, 6]);
  assert.equal(new Set(qs.map((q) => q.id)).size, 50);
});
