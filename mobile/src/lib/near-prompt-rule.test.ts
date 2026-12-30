/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ASKED, shouldAskNear } from './near-prompt-rule.ts';

test('a phone that was never asked is asked', () => {
  assert.equal(shouldAskNear(null), true);
});

test('a phone that was asked before is not asked again', () => {
  assert.equal(shouldAskNear(ASKED), false);
});

test('members asked after sign-in in an earlier build are not asked again', () => {
  // the 1.1 test build kept a list of member ids under the old key; any stored value means "asked"
  assert.equal(shouldAskNear('["u1"]'), false);
});

test('an empty stored value counts as never asked', () => {
  assert.equal(shouldAskNear(''), true);
});
