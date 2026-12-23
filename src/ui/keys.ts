/** What the keyboard means, where it can be worked out without a board. */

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
