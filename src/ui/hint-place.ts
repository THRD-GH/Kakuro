/**
 * Where the hint note stands, so that it never lies on the cells it is about.
 *
 * The note has two homes, as the table does. Beside the board, under the keys,
 * it is off the grid altogether and only needs room to stand in. Over the
 * board it goes to the top or the foot of the board's window, whichever leaves
 * the named cells clear, and `placeClear` chooses between them.
 *
 * Arithmetic only: nothing here measures the page, so all of it can be tested
 * without a browser. `play.ts` does the measuring.
 */

import { placeClear } from '../kit/keep-clear.ts';
import type { Box, Place } from '../kit/keep-clear.ts';

/**
 * The least room a note is given anywhere. A heading and two lines of print;
 * under that it says too little to be worth the space it takes, and the note
 * is better off somewhere else.
 */
export const LEAST = 72;

/**
 * Between the note and a cell it names. The same twelve pixels `placeClear`
 * leaves, which is not exported from there and is written out here so that the
 * two agree.
 */
const GAP = 12;

/**
 * Whether the column beside the board has room under the keys for the note.
 *
 * Measured against the keys and not against the note. The note is given what
 * is spare, so a test that read the note's own height would be reading a
 * height it had itself just set: squeezed to fit, the note would look too
 * small for the column, be sent over the board, leave the column roomy again,
 * and come back. What the keys take does not change when a hint opens.
 */
export function roomBeside(column: number, keys: number, gap: number): boolean {
  return column - keys - gap >= LEAST;
}

/** Which end of the board's window the table is standing at, and how tall it is. */
export interface Table {
  at: 'top' | 'bottom';
  height: number;
}

const meets = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** The band the table fills at one end of the window. */
const bandAt = (at: Table['at'], area: Box, height: number): Box =>
  at === 'top'
    ? { left: area.left, top: area.top, right: area.right, bottom: area.top + height }
    : { left: area.left, top: area.bottom - height, right: area.right, bottom: area.bottom };

/**
 * Which end the table takes while a hint is open.
 *
 * The note is not the only thing in the window that can lie on the cells a
 * hint names: the table is at one end of it. So the end that covers fewer of
 * them wins, and where they are equal the dodge's own answer stands, which
 * knows about the row being played and the cell under the cursor. A run down
 * the length of the board covers both ends alike and nothing here can help it,
 * which is the one case the table still sits on a cell it is talking about.
 */
export function clearerEnd(preferred: Table['at'], spots: Box[], area: Box, height: number): Table['at'] {
  if (spots.length === 0 || height <= 0) return preferred;
  const on = (at: Table['at']): number =>
    spots.filter((spot) => meets(bandAt(at, area, height), spot)).length;
  const other: Table['at'] = preferred === 'top' ? 'bottom' : 'top';
  return on(other) < on(preferred) ? other : preferred;
}

/**
 * Where the note goes over the board: the top or the foot of the window.
 *
 * The table's end is cut off the area first, so the note stands clear of the
 * table rather than on top of it, and what is left is the two ends that
 * `placeClear` chooses between. The cut is dropped if it would leave too
 * little to stand in: the note is what the player has just asked for, and a
 * note with nowhere to go is worse than a table with something over it.
 */
export function placeOverBoard(
  /** The cells the note is about, as they sit in the window. */
  spots: Box[],
  /** The note: its two sides, and the height it has with all of its text. */
  note: { left: number; right: number; height: number },
  /** The part of the board's window the note may use. */
  area: Box,
  table: Table,
  /** What the stylesheet leaves between the note and the table. */
  gap: number,
): Place {
  const band = table.height > 0 ? table.height + gap : 0;
  const cut = area.bottom - area.top - band >= LEAST ? band : 0;
  const room: Box = {
    left: area.left,
    right: area.right,
    top: table.at === 'top' ? area.top + cut : area.top,
    bottom: table.at === 'bottom' ? area.bottom - cut : area.bottom,
  };

  /*
   * `placeClear` is written for a game whose buttons are under the board, and
   * its panel may stand over them. Kakuro's note may not: the keys stay in use
   * while a hint is open, and a second press on Hint has to land on Hint. So
   * it is given no buttons to stand over, only the area, and a box of no
   * height at the foot of the room is how that is said. What it then chooses
   * between is exactly the two ends.
   */
  const foot: Box = { left: room.left, top: room.bottom, right: room.right, bottom: room.bottom };
  const at = placeClear(spots, note, room, foot);
  const lies = (place: Place): boolean =>
    spots.some((spot) =>
      meets({ left: note.left, top: place.top, right: note.right, bottom: place.top + place.height }, spot),
    );
  if (spots.length === 0 || !lies(at)) return at;

  /*
   * A second ask, shorter.
   *
   * `placeClear` shortens a panel to fit the clear part of a window, but only
   * down to a floor of 170px, which is a whole panel in a game whose hints
   * take a backdrop. Kakuro's note is under that floor to begin with, so none
   * of that shortening is offered to it: a window a little over twice the
   * note's height leaves a thin band in the middle that both ends reach into,
   * and a cell standing there was read through the note. So the room above the
   * first named cell, or below the last, is asked for by name. The print
   * scrolls inside it, which is a better bargain than print over the cells it
   * is about.
   */
  const first = Math.min(...spots.map((spot) => spot.top));
  const last = Math.max(...spots.map((spot) => spot.bottom));
  const clear = Math.floor(Math.max(first - GAP - room.top, room.bottom - last - GAP));
  if (clear >= LEAST && clear < note.height) {
    const shorter = placeClear(spots, { ...note, height: clear }, room, foot);
    if (!lies(shorter)) return shorter;
  }
  return at;
}
