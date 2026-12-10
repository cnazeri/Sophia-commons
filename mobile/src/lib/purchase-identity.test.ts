/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ensureStoreUser } from './purchase-identity.ts';

const UID = '11111111-1111-1111-1111-111111111111';

test('already logged in as the account: nothing to do', async () => {
  let calls = 0;
  assert.equal(await ensureStoreUser(UID, async () => UID, async () => { calls++; }), true);
  assert.equal(calls, 0);
});

test('still on the anonymous store id: log in first, then buy', async () => {
  let id = '$RCAnonymousID:abc';
  assert.equal(await ensureStoreUser(UID, async () => id, async (u) => { id = u; }), true);
  assert.equal(id, UID);
});

test('log in fails: refuse, so the purchase never lands on the anonymous id', async () => {
  assert.equal(await ensureStoreUser(UID, async () => '$RCAnonymousID:abc', async () => { throw new Error('offline'); }), false);
});

test('not signed in: refuse', async () => {
  assert.equal(await ensureStoreUser(null, async () => 'x', async () => undefined), false);
});
