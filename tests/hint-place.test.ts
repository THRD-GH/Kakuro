// Where the hint note stands. The rule is one sentence long, so these tests
// are about the cases that break it: a table at either end, cells at either
// end, and a window too short to hold the lot.
import assert from 'node:assert/strict';
import test from 'node:test';

import type { Box } from '../src/kit/keep-clear.ts';
import { placeClear } from '../src/kit/keep-clear.ts';
import { LEAST, clearerEnd, placeOverBoard, roomBeside } from '../src/ui/hint-place.ts';

/** The board's window: the part of it the note may use. */
const area: Box = { left: 0, top: 100, right: 300, bottom: 500 };
const note = { left: 0, right: 300, height: 100 };
const noTable = { at: 'bottom', height: 0 } as const;

/** A cell the hint names, as it sits in the window. */
const cellAt = (top: number): Box => ({ left: 40, top, right: 80, bottom: top + 40 });

const meets = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const boxOf = (at: { top: number; height: number }): Box => ({
  left: note.left,
  top: at.top,
  right: note.right,
  bottom: at.top + at.height,
});

test('with nothing in its way the note stays at the foot, where it has always been', () => {
  const at = placeOverBoard([], note, area, noTable, 6);
  assert.equal(at.top, 400);
  assert.equal(at.height, 100);
});

test('a hint about the last rows is not read over them', () => {
  const spots = [cellAt(420), cellAt(460)];
  const at = placeOverBoard(spots, note, area, noTable, 6);
  assert.equal(at.top, 100);
  for (const spot of spots) assert.equal(meets(boxOf(at), spot), false);
});

test('a hint about the first rows leaves the foot alone', () => {
  const spots = [cellAt(110), cellAt(150)];
  const at = placeOverBoard(spots, note, area, noTable, 6);
  assert.equal(at.top, 400);
  for (const spot of spots) assert.equal(meets(boxOf(at), spot), false);
});

test('the note stands clear of the table, not on it', () => {
  const table = { at: 'bottom', height: 60 } as const;
  const at = placeOverBoard([], note, area, table, 6);
  const band: Box = { left: 0, top: area.bottom - table.height, right: 300, bottom: area.bottom };
  assert.equal(meets(boxOf(at), band), false);
  // And it is the foot of what is left, not the middle of the window.
  assert.equal(at.top, 334);
});

test('a table at the top is a ceiling, and the note goes under it', () => {
  const table = { at: 'top', height: 60 } as const;
  const spots = [cellAt(420)];
  const at = placeOverBoard(spots, note, area, table, 6);
  const band: Box = { left: 0, top: area.top, right: 300, bottom: area.top + table.height };
  assert.equal(at.top, 166);
  assert.equal(meets(boxOf(at), band), false);
  assert.equal(meets(boxOf(at), spots[0]), false);
});

test('a cell in the thin band both ends reach shortens the note instead', () => {
  /*
   * The case a phone of 320 by 568 is full of: a window a little over twice
   * the note's height, so the two ends leave 28px between them, and a cell
   * standing in it is reached from both. The note takes the clear room above
   * it and scrolls its print.
   */
  const tight: Box = { left: 0, top: 100, right: 300, bottom: 334 };
  const tall = { left: 0, right: 300, height: 110 };
  // The two ends are 100 to 210 and 224 to 334, so this cell is in both.
  const middle: Box = { left: 40, top: 200, right: 80, bottom: 236 };
  const full = placeClear([], tall, tight, { left: 0, top: 334, right: 300, bottom: 334 });
  assert.equal(full.height, 110);
  const at = placeOverBoard([middle], tall, tight, noTable, 6);
  const box: Box = { left: tall.left, top: at.top, right: tall.right, bottom: at.top + at.height };
  assert.equal(meets(box, middle), false);
  // The shorter height clears both ends, and the foot is the one it keeps to.
  assert.equal(at.height, 88);
  assert.equal(at.top, 246);
  assert.equal(at.height >= LEAST, true);
});

test('a note with nowhere clear to go keeps all of its print', () => {
  // Cells down the whole window: shortening it would hide print and still lie
  // on them, so it stays its own height and covers the fewest it can.
  const run = [cellAt(110), cellAt(160), cellAt(210), cellAt(260), cellAt(310), cellAt(360), cellAt(410)];
  const at = placeOverBoard(run, note, area, noTable, 6);
  assert.equal(at.height, 100);
});

test('both ends of a run leave the note where it covers the fewer cells', () => {
  // A down run through the whole board: there is no clear end, so it takes the
  // end that hides least of it, and never both ends at once.
  const spots = [cellAt(110), cellAt(200), cellAt(300), cellAt(430)];
  const at = placeOverBoard(spots, note, area, noTable, 6);
  const on = spots.filter((spot) => meets(boxOf(at), spot)).length;
  assert.equal(on <= 1, true);
  assert.equal(at.top === 100 || at.top === 400, true);
});

test('a window with no room to spare keeps the table and takes the whole of it', () => {
  // Three cells tall, with a table in it: cutting the table out would leave
  // nothing worth standing in, so the note is given the window as it is.
  const tight: Box = { left: 0, top: 100, right: 300, bottom: 200 };
  const at = placeOverBoard([], note, tight, { at: 'bottom', height: 60 }, 6);
  assert.equal(at.top, 100);
  assert.equal(at.height, 100);
});

test('the note is never taller than the window it is placed in', () => {
  const shallow: Box = { left: 0, top: 100, right: 300, bottom: 160 };
  const at = placeOverBoard([cellAt(120)], note, shallow, noTable, 6);
  assert.equal(at.height <= shallow.bottom - shallow.top, true);
  assert.equal(at.top >= shallow.top, true);
});

test('the table moves off the cells a hint names, and stays put otherwise', () => {
  const tall = 60;
  // Named cells at the foot: the table goes to the top, wherever it was parked.
  assert.equal(clearerEnd('bottom', [cellAt(450)], area, tall), 'top');
  // Named cells at the top: the foot is the better end, so it stays there.
  assert.equal(clearerEnd('bottom', [cellAt(110)], area, tall), 'bottom');
  assert.equal(clearerEnd('top', [cellAt(110)], area, tall), 'bottom');
  // A run down the whole board: neither end is better, so the dodge's answer
  // stands and the table is where the row being played asked for it.
  const run = [cellAt(110), cellAt(200), cellAt(300), cellAt(450)];
  assert.equal(clearerEnd('top', run, area, tall), 'top');
  assert.equal(clearerEnd('bottom', run, area, tall), 'bottom');
});

test('a folded table and a board with no hint on it leave the dodge alone', () => {
  assert.equal(clearerEnd('bottom', [cellAt(450)], area, 0), 'bottom');
  assert.equal(clearerEnd('top', [], area, 60), 'top');
});

test('the column takes the note only when there is room under the keys for it', () => {
  // A laptop window: a tall column and a keypad that leaves half of it.
  assert.equal(roomBeside(600, 400, 9), true);
  // A phone on its side: the keys have all of it.
  assert.equal(roomBeside(320, 300, 9), false);
  // Exactly enough is enough, and a pixel less is not.
  assert.equal(roomBeside(100 + LEAST, 100, 0), true);
  assert.equal(roomBeside(100 + LEAST - 1, 100, 0), false);
  // Keys taller than the column, which is a column with nothing spare.
  assert.equal(roomBeside(300, 340, 9), false);
});
