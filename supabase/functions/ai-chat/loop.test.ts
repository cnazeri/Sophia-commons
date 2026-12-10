import { test } from 'node:test';
import assert from 'node:assert/strict';

import { type Reply, FINAL_NOTE, runChat } from './loop.ts';

const text = (t: string, stop = 'end_turn'): Reply => ({ stop_reason: stop, content: [{ type: 'thinking' }, { type: 'text', text: t }] });
const toolUse = (): Reply => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'search_directory', input: { q: 'x' } }] });
const deps = (replies: Reply[], clock = () => 0) => {
  const sent: unknown[][] = [];
  return {
    sent,
    d: {
      claude: async (messages: unknown[]) => { sent.push(structuredClone(messages)); const r = replies.shift(); if (!r) throw new Error('no reply'); return r; },
      tool: async () => 'result',
      now: clock,
    },
  };
};
const history = [{ role: 'user' as const, content: 'Waldorf school near Sacramento?' }];

test('a plain answer comes back as text', async () => {
  const { d } = deps([text('Two schools.')]);
  assert.deepEqual(await runChat(history, d), { kind: 'answer', text: 'Two schools.' });
});

test('tool rounds are appended, never rewritten', async () => {
  const { d, sent } = deps([toolUse(), text('Found it.')]);
  await runChat(history, d);
  assert.equal(sent[1].length, 3);
  assert.deepEqual(sent[1].slice(0, 1), sent[0]);
});

test('the last round keeps the tools and asks for an answer in the conversation', async () => {
  const replies = [toolUse(), toolUse(), text('Done.')];
  const { d, sent } = deps(replies);
  const out = await runChat(history, d, { maxRounds: 2 });
  assert.deepEqual(out, { kind: 'answer', text: 'Done.' });
  const last = sent[2].at(-1) as { content: { type: string; text?: string }[] };
  assert.equal(last.content.at(-1)?.text, FINAL_NOTE);
});

test('still asking for tools after the last round gives the fallback text', async () => {
  const { d } = deps([toolUse(), toolUse(), toolUse()]);
  const out = await runChat(history, d, { maxRounds: 2 });
  assert.equal(out.kind, 'answer');
});

test('an error from Claude is a failure (the caller refunds)', async () => {
  const { d } = deps([]);
  assert.deepEqual(await runChat(history, d), { kind: 'fail', reason: 'error' });
});

test('running out of time before a round is a failure', async () => {
  let t = 0;
  const { d } = deps([toolUse(), text('late')], () => (t += 60_000));
  assert.deepEqual(await runChat(history, d, { deadlineMs: 100_000 }), { kind: 'fail', reason: 'deadline' });
});

test('hitting max_tokens with no text is a failure, not a counted empty answer', async () => {
  const { d } = deps([{ stop_reason: 'max_tokens', content: [{ type: 'thinking' }] }]);
  assert.deepEqual(await runChat(history, d), { kind: 'fail', reason: 'empty' });
});

test('a refusal is reported so the caller can refund it', async () => {
  const { d } = deps([{ stop_reason: 'refusal', content: [] }]);
  assert.deepEqual(await runChat(history, d), { kind: 'refusal' });
});
