// What a digit pressed twice takes back before it forces the answer in: both of
// its own taps have already gone into the cell by then.
import assert from 'node:assert/strict';
import test from 'node:test';

import type { DigitTap } from '../src/ui/keys.ts';
import { TAKE_BACK_MS, tapsToTakeBack } from '../src/ui/keys.ts';

/** Taps on one cell, the oldest first, each `apart` ms before the one after it. */
const run = (cell: number, digits: number[], apart = 150): DigitTap[] =>
  digits.map((digit, at) => ({ digit, cell, at: (digits.length - 1 - at) * -apart }));

test('a pair of taps on the same cell comes back', () => {
  assert.equal(tapsToTakeBack(run(12, [5, 5]), 5, 12, 0), 2);
});

test('a single tap is no gesture, so nothing comes back', () => {
  assert.equal(tapsToTakeBack(run(12, [5]), 5, 12, 0), 0);
  assert.equal(tapsToTakeBack([], 5, 12, 0), 0);
});

test('the same digit in two cells is two taps on one key and not a gesture', () => {
  const taps: DigitTap[] = [
    { digit: 5, cell: 11, at: -150 },
    { digit: 5, cell: 12, at: 0 },
  ];
  assert.equal(tapsToTakeBack(taps, 5, 12, 0), 0);
});

test('another digit in between ends the pair', () => {
  assert.equal(tapsToTakeBack(run(12, [5, 7, 5]), 5, 12, 0), 0);
});

test('a third tap of the same digit stays: it was the player toggling', () => {
  assert.equal(tapsToTakeBack(run(12, [5, 5, 5, 5]), 5, 12, 0), 2);
});

test('a tap older than the window is not part of the gesture', () => {
  const taps: DigitTap[] = [
    { digit: 5, cell: 12, at: -TAKE_BACK_MS - 1 },
    { digit: 5, cell: 12, at: 0 },
  ];
  assert.equal(tapsToTakeBack(taps, 5, 12, 0), 0);
  // And at the edge of it, it still is.
  taps[0].at = -TAKE_BACK_MS;
  assert.equal(tapsToTakeBack(taps, 5, 12, 0), 2);
});

test('a double of a digit that was never tapped takes nothing back', () => {
  assert.equal(tapsToTakeBack(run(12, [5, 5]), 7, 12, 0), 0);
});
