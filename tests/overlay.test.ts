// Which presses close a panel, and which belong to the gesture that opened it.
import assert from 'node:assert/strict';
import test from 'node:test';

import { dismissesPanel, TAP_GUARD_MS } from '../src/ui/overlay.ts';
import { DOUBLE_MS } from '../src/ui/pointer.ts';

/** A tap beside a panel that has been up long enough to have been read. */
const tap = { guarding: false, fromPointer: true, onShade: true };

test('a tap beside the panel closes it', () => {
  assert.equal(dismissesPanel(tap), true);
});

test('nothing counts while the panel is still guarding', () => {
  assert.equal(dismissesPanel({ ...tap, guarding: true }), false);
  // The hurried player's third tap is judged the same as the second.
  assert.equal(dismissesPanel({ ...tap, guarding: true, onShade: true }), false);
});

test('a press that began somewhere else does not close it', () => {
  // The last digit, held down: the finger went on a key, the box opened over
  // it, and the click arrives when the finger lifts, whenever that is.
  assert.equal(dismissesPanel({ guarding: false, fromPointer: true, onShade: false }), false);
});

test('a keyboard or screen reader press has no starting place, and is meant', () => {
  assert.equal(dismissesPanel({ guarding: false, fromPointer: false, onShade: false }), true);
  // Still not while the panel is guarding.
  assert.equal(dismissesPanel({ guarding: true, fromPointer: false, onShade: false }), false);
});

test('the guard window is the double-press window', () => {
  // A press inside it belongs to the gesture before it, which is what the
  // keypad means by a double press. Two figures that must not drift apart.
  assert.equal(TAP_GUARD_MS, DOUBLE_MS);
});
