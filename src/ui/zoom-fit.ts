/**
 * Whether a board is too small to read as it has been fitted, and so should
 * open zoomed.
 *
 * On its own and free of the document, because it is the whole of the rule and
 * the rule is worth testing: the measuring is `play.ts`'s job.
 */

/**
 * The smallest a cell may be before a big board opens zoomed.
 *
 * It used to be a question about the window: 16 and up started zoomed below
 * 520px and never above it. But what makes a board unreadable is the size of
 * its cells, and the window is only half of that sum — a 20x20 in a 1366x650
 * laptop window fits at 27px a cell, which puts its two-figure clues at 8px,
 * smaller than anything else on the screen and well under what a thumb can
 * hit. Measuring the cell catches that and leaves boards that are already
 * comfortable alone.
 */
export const ZOOM_UNDER_PX = 32;

/**
 * Only the big boards. The 9 and the 12 are drawn to be taken in whole, and
 * have opened whole on every phone since the game shipped: measured alone,
 * the rule would have zoomed a 12x12 at 360x740 (27px a cell), at 390x844
 * (29px) and sideways at 844x390 (27px), while leaving it whole at 430x932
 * (33px) — two phones side by side behaving differently, and none of it asked
 * for. Whether the 12 should ever open zoomed on a phone is a question of its
 * own.
 */
export const opensZoomed = (size: number, cellPx: number): boolean =>
  size >= 16 && cellPx > 0 && cellPx < ZOOM_UNDER_PX;
