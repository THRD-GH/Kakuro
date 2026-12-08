import { bit, digitsOf, popcount } from './bits.ts';

/**
 * Every set of distinct digits 1..9, indexed by [size][sum] as 9-bit masks —
 * the combination table every kakuro player ends up half-memorising. Computed
 * on first import rather than shipped: 502 entries is a few hundred
 * microseconds of work and no bytes over the wire.
 */
const TABLE: number[][][] = (() => {
  const t: number[][][] = Array.from({ length: 10 }, () =>
    Array.from({ length: 46 }, () => [] as number[]),
  );
  for (let mask = 1; mask < 512; mask++) {
    let sum = 0;
    for (let d = 1; d <= 9; d++) if (mask & (1 << (d - 1))) sum += d;
    t[popcount(mask)][sum].push(mask);
  }

  /*
   * Ordered the way anyone writes these out by hand: 1+6, then 2+5, then 3+4.
   * Bit order will not do it — a mask's value is dominated by its *highest*
   * digit, so sorting on that puts 2 3 7 ahead of 1 5 6. Reading the digits as
   * a number does compare left to right, and every combination in a bucket has
   * the same number of them, so it is well defined.
   */
  const asDigits = (mask: number): number => {
    let n = 0;
    for (let d = 1; d <= 9; d++) if (mask & (1 << (d - 1))) n = n * 10 + d;
    return n;
  };
  for (const bySum of t) for (const bucket of bySum) bucket.sort((a, b) => asDigits(a) - asDigits(b));

  return t;
})();

const EMPTY: number[] = [];

/** Smallest total reachable with `size` distinct digits: 1+2+...+size. */
export const minSum = (size: number): number => (size * (size + 1)) / 2;

/** Largest total reachable with `size` distinct digits: 9+8+...  */
export const maxSum = (size: number): number => (size * (19 - size)) / 2;

/** How a run stands against its clue: still reachable, or past it, or short. */
export type Reach = { kind: 'open' } | { kind: 'over'; by: number } | { kind: 'under'; by: number };

/**
 * Which way a run has gone wrong, and by how much.
 *
 * `left` is what the cells still empty have to come to and `open` is how many
 * of them there are, each holding a different digit — so the least they can
 * make is `minSum(open)` and the most is `maxSum(open)`. Below the first the
 * run must overshoot its clue whatever is dealt into it; above the second it
 * can never reach it. Between them the arithmetic is still open, and if
 * nothing is on offer there it is the board refusing the digits rather than
 * the sum.
 *
 * A full run is the same question with both bounds at nought, which is the
 * case that was wrong: the strip took the size of the gap and called it `over
 * by 2` whether the run was two past its clue or two short of it.
 */
export function reach(left: number, open: number): Reach {
  const over = minSum(open) - left;
  if (over > 0) return { kind: 'over', by: over };
  const under = left - maxSum(open);
  if (under > 0) return { kind: 'under', by: under };
  return { kind: 'open' };
}

/** Digit-set masks of `size` distinct digits summing to `sum`. Never null. */
export function combosFor(size: number, sum: number): number[] {
  if (size < 1 || size > 9 || sum < 1 || sum > 45) return EMPTY;
  return TABLE[size][sum];
}

/**
 * Combinations for the on-board table, narrowed by digits the player has
 * pinned in or ruled out. Keeps the table's order, so the ones starting with a
 * 1 come first.
 */
export function findCombos(size: number, sum: number, include: number, exclude: number): number[] {
  return combosFor(size, sum).filter((m) => (m & include) === include && (m & exclude) === 0);
}

/**
 * A perfect matching between a run's cells and a combination's digits. This is
 * the difference between "these digits add up" and "these digits can actually
 * be written in": 8+9 makes 17, but not if both cells have ruled out the 9.
 *
 * Kuhn's algorithm. Runs are at most nine cells, so the simple version is
 * comfortably fast enough.
 */
export function hasMatching(cellMasks: number[], combo: number): boolean {
  const digits = digitsOf(combo);
  const n = digits.length;
  if (n !== cellMasks.length) return false;

  const owner = new Int8Array(n).fill(-1);
  const seen = new Uint8Array(n);

  const augment = (cell: number): boolean => {
    for (let d = 0; d < n; d++) {
      if (seen[d]) continue;
      if (!(cellMasks[cell] & bit(digits[d]))) continue;
      seen[d] = 1;
      if (owner[d] === -1 || augment(owner[d])) {
        owner[d] = cell;
        return true;
      }
    }
    return false;
  };

  for (let cell = 0; cell < n; cell++) {
    seen.fill(0);
    if (!augment(cell)) return false;
  }
  return true;
}

/**
 * The combinations that can actually be written into a run, given what each of
 * its empty cells could still take.
 *
 * `findCombos` answers an arithmetic question — which sets of digits add up —
 * and the board has usually ruled out most of them already. A combination
 * needing a 7 is no use if every empty cell in the run crosses a run that
 * already has one, and listing it only buries the two or three that are real.
 * This is the same matching test the solver uses, so what the player is shown
 * is exactly what the game itself believes is still possible.
 */
export function dealableCombos(sum: number, cellMasks: number[], exclude: number): number[] {
  return combosFor(cellMasks.length, sum).filter(
    (combo) => (combo & exclude) === 0 && hasMatching(cellMasks, combo),
  );
}
