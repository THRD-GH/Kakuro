// Which presses belong to the gesture that put the page up.
import assert from 'node:assert/strict';
import test from 'node:test';

import { belongsToPageChange } from '../src/ui/pointer.ts';

/** A page that came up at 1000 ms under a finger at (100, 200). */
const changed = { x: 100, y: 200, until: 1400 };

test('nothing is swallowed when no page has changed', () => {
  assert.equal(belongsToPageChange(null, { x: 100, y: 200, at: 1100 }), false);
});

test('the second half of a hurried tap in the same place belongs to the first', () => {
  // The pair that wrote a digit on a board Resume had just opened: 0.13 s apart.
  assert.equal(belongsToPageChange(changed, { x: 100, y: 200, at: 1130 }), true);
  // And a finger that moved a little between the two, as a thumb does.
  assert.equal(belongsToPageChange(changed, { x: 120, y: 230, at: 1250 }), true);
});

test('a press in another place answers at once', () => {
  assert.equal(belongsToPageChange(changed, { x: 100, y: 260, at: 1100 }), false, '60 px down');
  assert.equal(belongsToPageChange(changed, { x: 160, y: 200, at: 1100 }), false, 'and 60 px across');
  // Diagonally: 48 px is the distance, not the step in either direction.
  assert.equal(belongsToPageChange(changed, { x: 136, y: 236, at: 1100 }), false, '51 px away');
  assert.equal(belongsToPageChange(changed, { x: 130, y: 230, at: 1100 }), true, '42 px away');
});

test('the same place again, once the moment has passed, is a press of its own', () => {
  assert.equal(belongsToPageChange(changed, { x: 100, y: 200, at: 1399 }), true);
  assert.equal(belongsToPageChange(changed, { x: 100, y: 200, at: 1400 }), false, 'the edge is apart');
  assert.equal(belongsToPageChange(changed, { x: 100, y: 200, at: 1900 }), false);
});

test('the edge of the circle is apart as well, so a press there answers', () => {
  assert.equal(belongsToPageChange(changed, { x: 148, y: 200, at: 1100 }), false, 'exactly 48 px');
  assert.equal(belongsToPageChange(changed, { x: 147, y: 200, at: 1100 }), true);
});
