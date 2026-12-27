// Which digit a key press means, on a keyboard that is not necessarily this one.
import assert from 'node:assert/strict';
import test from 'node:test';

import type { DigitTap } from '../src/ui/keys.ts';
import { TAKE_BACK_MS, digitOf, tapsToTakeBack } from '../src/ui/keys.ts';

/** Enough of a KeyboardEvent for the reading: no DOM needed. */
const press = (key: string, code: string): KeyboardEvent => ({ key, code }) as KeyboardEvent;

test('a plain digit is its own digit', () => {
  for (let digit = 1; digit <= 9; digit++) {
    assert.equal(digitOf(press(String(digit), `Digit${digit}`)), digit);
  }
});

test('shifted digits are read from the key, whatever the country puts on it', () => {
  // British, Swiss and French: the same key, three different signs.
  assert.equal(digitOf(press('!', 'Digit1')), 1);
  assert.equal(digitOf(press('+', 'Digit1')), 1);
  assert.equal(digitOf(press('&', 'Digit1')), 1);
  assert.equal(digitOf(press('"', 'Digit2')), 2);
  assert.equal(digitOf(press('*', 'Digit8')), 8);
});

test('the number pad counts too', () => {
  assert.equal(digitOf(press('7', 'Numpad7')), 7);
  assert.equal(digitOf(press('End', 'Numpad1')), 1);
});

test('everything else is not a digit', () => {
  for (const [key, code] of [
    ['0', 'Digit0'],
    [')', 'Digit0'],
    ['h', 'KeyH'],
    ['Backspace', 'Backspace'],
    ['ArrowLeft', 'ArrowLeft'],
    ['Shift', 'ShiftLeft'],
  ] as const) {
    assert.equal(digitOf(press(key, code)), 0, `${key} is not a digit`);
  }
});

test('a layout that keeps the digits elsewhere still works by character', () => {
  assert.equal(digitOf(press('4', 'KeyR')), 4);
});

/*
 * What a double tap, or a digit pressed twice, takes back before it forces the
 * answer in. Both of its own taps have already gone into the cell by then.
 */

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
