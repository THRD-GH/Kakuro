// Which boards open zoomed, measured rather than guessed at from the width of
// the window. The numbers below were taken off real screens.
import assert from 'node:assert/strict';
import test from 'node:test';

import { opensZoomed } from '../src/ui/zoom-fit.ts';

test('a big board whose cells came out too small opens zoomed', () => {
  // 20x20 in a 1366x650 laptop window: 26.9px cells, 8.37px clue type.
  assert.equal(opensZoomed(20, 26.9), true);
  // 16x16 on a 390x844 phone, and sideways at 844x390.
  assert.equal(opensZoomed(16, 20), true);
  // 16x16 on a 768x1024 tablet: 25px.
  assert.equal(opensZoomed(16, 25), true);
});

test('a big board with room enough opens whole', () => {
  // 16x16 in the same laptop window: 35px a cell.
  assert.equal(opensZoomed(16, 35), false);
  assert.equal(opensZoomed(20, 41), false);
});

test('the 9 and the 12 open whole on every screen, as they always have', () => {
  // 12x12 at 360x740, 390x844, 844x390 and 430x932; 9x9 at 320x568.
  for (const cell of [27, 29, 27, 33]) assert.equal(opensZoomed(12, cell), false);
  assert.equal(opensZoomed(9, 27), false);
  // Even a board squeezed to nothing: these two are drawn to be taken in whole.
  assert.equal(opensZoomed(12, 8), false);
});

test('a board not yet on the screen is not judged', () => {
  assert.equal(opensZoomed(20, 0), false);
});
