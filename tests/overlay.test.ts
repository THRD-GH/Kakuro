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

test('a button on the panel answers from the first moment', () => {
  // The Solved box waits 480 ms after the last digit so that nothing is in
  // flight when it arrives; a Menu that has to be pressed twice is the
  // complaint that put the wait there.
  assert.equal(pressIsOurs({ ...onThePanel, guarded: true }), true);
});

test('a press beside the panel while it is guarding never reaches it', () => {
  assert.equal(pressIsOurs({ ...beside, guarded: true }), false);
});

test('when it lifts makes no difference, only when and where it began', () => {
  // The same press beside the box, held until long after the guard has gone:
  // the click it sends then is still the tail of the opening gesture.
  assert.equal(pressIsOurs({ ...beside, guarded: true }), false);
  // And the same press once the box has settled is the player.
  assert.equal(pressIsOurs(beside), true);
});

test('a press that began somewhere else does not reach the panel', () => {
  // The finger went down on a key and the panel arrived over it. However long
  // it is held, the click belongs to the key.
  assert.equal(pressIsOurs({ inside: false, onShade: false, guarded: false }), false);
  assert.equal(pressIsOurs({ inside: false, onShade: false, guarded: true }), false);
  // And a click with no press at all behind it inside the panel's life.
  assert.equal(pressIsOurs(null), false);
});

test('the guard window is the double-press window', () => {
  // A press inside it belongs to the gesture before it, which is what the
  // keypad means by a double press. Two figures that must not drift apart.
  assert.equal(TAP_GUARD_MS, DOUBLE_MS);
});
