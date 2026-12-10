import { test } from 'node:test';
import assert from 'node:assert/strict';

import { memberUpdate } from './event.ts';

const UID = '0b5c8d3e-1f2a-4b6c-9d7e-8f9a0b1c2d3e';
const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);

test('a chat purchase saves the account and its expiry', () => {
  const ms = Date.UTC(2027, 0, 10);
  const out = memberUpdate({ type: 'INITIAL_PURCHASE', app_user_id: UID, entitlement_ids: ['chat'], expiration_at_ms: ms }, NOW);
  assert.deepEqual(out, { userIds: [UID], expiresAt: new Date(ms).toISOString(), lastEvent: 'INITIAL_PURCHASE', eventMs: NOW });
});

test('another entitlement is ignored', () => {
  assert.equal(memberUpdate({ type: 'RENEWAL', app_user_id: UID, entitlement_ids: ['member'], expiration_at_ms: NOW }, NOW), null);
});

test('anonymous RevenueCat ids are ignored', () => {
  assert.equal(memberUpdate({ type: 'RENEWAL', app_user_id: '$RCAnonymousID:abc', entitlement_ids: ['chat'], expiration_at_ms: NOW }, NOW), null);
});

test('upper-case ids and aliases are merged, lower-cased', () => {
  const other = '1c6d9e4f-2a3b-4c7d-8e9f-0a1b2c3d4e5f';
  const out = memberUpdate({ type: 'RENEWAL', app_user_id: UID.toUpperCase(), aliases: [other, '$RCAnonymousID:x'], entitlement_ids: ['chat'], expiration_at_ms: NOW }, NOW);
  assert.deepEqual(out?.userIds, [UID, other]);
});

test('an expiration sets the past expiry, so the next question is free again', () => {
  const past = NOW - 60_000;
  const out = memberUpdate({ type: 'EXPIRATION', app_user_id: UID, entitlement_ids: ['chat'], expiration_at_ms: past }, NOW);
  assert.equal(out?.expiresAt, new Date(past).toISOString());
});

test('a transfer ends access now for the accounts it moved from', () => {
  const out = memberUpdate({ type: 'TRANSFER', transferred_from: [UID, '$RCAnonymousID:y'], transferred_to: ['$RCAnonymousID:z'] }, NOW);
  assert.deepEqual(out, { userIds: [UID], expiresAt: new Date(NOW).toISOString(), lastEvent: 'TRANSFER', eventMs: NOW });
});

test('a subscription event without an expiry is skipped', () => {
  assert.equal(memberUpdate({ type: 'RENEWAL', app_user_id: UID, entitlement_ids: ['chat'] }, NOW), null);
});

test('junk input returns null', () => {
  assert.equal(memberUpdate(null, NOW), null);
  assert.equal(memberUpdate({ app_user_id: UID }, NOW), null);
});

test('the event time travels with the update, so older retries can be ignored', () => {
  const ev = { type: 'RENEWAL', entitlement_ids: ['chat'], app_user_id: '11111111-1111-1111-1111-111111111111', expiration_at_ms: 2e12, event_timestamp_ms: 1765000000000 };
  assert.equal(memberUpdate(ev, 5)?.eventMs, 1765000000000);
  const { event_timestamp_ms: _drop, ...noTime } = ev;
  assert.equal(memberUpdate(noTime, 5)?.eventMs, 5);
});
