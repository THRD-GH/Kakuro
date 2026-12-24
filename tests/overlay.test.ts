// Which presses reach a panel, and which belong to the gesture that opened it.
import assert from 'node:assert/strict';
import test from 'node:test';

import { pressIsOurs, TAP_GUARD_MS } from '../src/ui/overlay.ts';
import { DOUBLE_MS } from '../src/ui/pointer.ts';

/** A finger down beside the panel, on the shade. */
const beside = { inside: true, onShade: true, guarded: false };
/** And one down on the panel itself, on a button. */
const onThePanel = { inside: true, onShade: false, guarded: false };

test('a press that begins on a settled panel reaches it', () => {
  assert.equal(pressIsOurs(beside), true);
  assert.equal(pressIsOurs(onThePanel), true);
});

test('a press that begins while the panel is guarding never reaches it', () => {
  assert.equal(pressIsOurs({ ...beside, guarded: true }), false);
  assert.equal(pressIsOurs({ ...onThePanel, guarded: true }), false);
});

test('when it lifts makes no difference, only when it began', () => {
  // The same press, held until long after the guard has gone: the click it
  // sends then is still the tail of the gesture that opened the panel.
  const held = { ...onThePanel, guarded: true };
  assert.equal(pressIsOurs(held), false);
});

test('a press that began somewhere else does not reach the panel', () => {
  // The finger went down on a key and the panel arrived over it. However long
  // it is held, the click belongs to the key.
  assert.equal(pressIsOurs({ inside: false, onShade: false, guarded: false }), false);
  // And a click with no press at all behind it inside the panel's life.
  assert.equal(pressIsOurs(null), false);
});

test('the guard window is the double-press window', () => {
  // A press inside it belongs to the gesture before it, which is what the
  // keypad means by a double press. Two figures that must not drift apart.
  assert.equal(TAP_GUARD_MS, DOUBLE_MS);
});
