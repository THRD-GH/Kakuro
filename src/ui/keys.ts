/** What a press means, where it can be worked out without a board. */

/**
 * The digit a key stands for, or 0 for a key that is not one.
 *
 * Read from where the key sits rather than from the character it produces,
 * because with Shift held `key` is a sign and which sign depends on the
 * country: Shift and 1 is `!` on a British keyboard, `+` on a Swiss one. Help
 * promised that Shift and a digit forces the answer, and on every layout the
 * digit was looked for by character, so the press was simply not a digit and
 * nothing happened. The character is still read for layouts where the digits
 * are not in their usual places.
 */
export const digitOf = (e: KeyboardEvent): number => {
  const place = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
  if (place) return Number(place[1]);
  return /^[1-9]$/.test(e.key) ? Number(e.key) : 0;
};

/** A digit that went into a cell, and when. */
export interface DigitTap {
  digit: number;
  cell: number;
  at: number;
}

/**
 * How far back the taps a double tap has already delivered may lie. Longer than
 * the window a double tap is counted in, since the first of the pair is already
 * that old by the time the gesture is known, and longer again than the kit's
 * 900 ms for a pair the browser alone calls a double click: whichever way the
 * gesture was counted, its own two taps have to be found, or forcing the digit
 * in would fight the toggling instead of replacing it.
 */
export const TAKE_BACK_MS = 1000;

/**
 * How many of the last taps a double tap takes back before it forces the digit
 * in: the two it is made of, or none at all.
 *
 * The kit delivers a double tap after both the taps it is made of, and the
 * keyboard follows it, so both have already gone into the cell. Both have to
 * have gone into *this* cell: the same digit written into two cells one after
 * the other is two presses of one key, which is a double press as far as the
 * key can tell, but plainly not one gesture, and forcing the second would
 * strike marks off two whole runs on the strength of a misreading. A third is
 * never taken back either, the same digit tapped on and off a moment earlier
 * being the player's own doing.
 */
export function tapsToTakeBack(taps: readonly DigitTap[], digit: number, cell: number, now: number): number {
  let back = 0;
  for (let at = taps.length - 1; at >= 0 && back < 2; at--) {
    const tap = taps[at];
    if (tap.digit !== digit || tap.cell !== cell || now - tap.at > TAKE_BACK_MS) break;
    back++;
  }
  return back < 2 ? 0 : back;
}
