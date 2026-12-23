/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { reportMessage } from './ask-report.ts';

test('a report names Ask and holds the question and the answer', () => {
  const m = reportMessage('Is there a Waldorf school near Austin?', 'Yes: Austin Waldorf School.');
  assert.ok(m.startsWith('[Ask report]'));
  assert.ok(m.includes('Question: Is there a Waldorf school near Austin?'));
  assert.ok(m.includes('Answer: Yes: Austin Waldorf School.'));
});

test('a report fits the 2,000 characters the feedback table allows', () => {
  const m = reportMessage('q'.repeat(3000), 'a'.repeat(3000));
  assert.ok(m.length <= 2000);
  assert.ok(m.includes('Answer: a'), 'a long question must leave room for the answer');
});

test('an empty question still reports the answer', () => {
  const m = reportMessage('', 'Some answer');
  assert.ok(m.includes('Answer: Some answer'));
});
