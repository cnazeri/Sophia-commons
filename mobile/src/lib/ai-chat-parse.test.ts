/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseChatResponse } from './ai-chat-parse.ts';

test('an answer comes back with the questions left', () => {
  assert.deepEqual(parseChatResponse(200, { answer: 'Here.', left: 9 }), { kind: 'answer', answer: 'Here.', left: 9 });
});

test('a 200 without an answer is an error', () => {
  assert.equal(parseChatResponse(200, {}).kind, 'error');
});

test('401 asks the person to sign in', () => {
  assert.deepEqual(parseChatResponse(401, { error: 'signin' }), { kind: 'signin' });
});

test('429 is the limit, saying whether the server sees a paid plan', () => {
  assert.deepEqual(parseChatResponse(429, { error: 'limit', member: true }), { kind: 'limit', member: true });
  assert.deepEqual(parseChatResponse(429, { error: 'limit' }), { kind: 'limit', member: false });
});

test('502 and junk bodies are errors that say the question was not counted', () => {
  const r = parseChatResponse(502, { error: 'unavailable' });
  assert.equal(r.kind, 'error');
  assert.equal(parseChatResponse(500, null).kind, 'error');
});

test('errors carry a code the screen translates, not English text', () => {
  assert.deepEqual(parseChatResponse(502, { error: 'unavailable' }), { kind: 'error', code: 'unavailable' });
});
