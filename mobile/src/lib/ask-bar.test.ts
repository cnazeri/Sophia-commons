/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { barRoute } from './ask-bar.ts';

test('a short search goes to the directory and costs no question', () => {
  assert.equal(barRoute('Boulder'), 'search');
  assert.equal(barRoute('Waldorf Boulder'), 'search');
  assert.equal(barRoute('  biodynamic farm Vermont  '), 'search');
});

test('a question mark makes it a question, however short', () => {
  assert.equal(barRoute('Eurythmy?'), 'ask');
  assert.equal(barRoute('Where is Dornach ?'), 'ask');
});

test('four or more words go to Ask', () => {
  assert.equal(barRoute('Waldorf kindergarten near Boulder'), 'ask');
  assert.equal(barRoute('which Steiner book first'), 'ask');
});

test('empty input opens the directory', () => {
  assert.equal(barRoute(''), 'search');
  assert.equal(barRoute('   '), 'search');
});

test('extra spaces do not count as words', () => {
  assert.equal(barRoute('Waldorf    school   Berlin'), 'search');
});
