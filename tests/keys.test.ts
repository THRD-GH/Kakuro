// Which digit a key press means, on a keyboard that is not necessarily this one.
import assert from 'node:assert/strict';
import test from 'node:test';

import { digitOf } from '../src/ui/keys.ts';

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
