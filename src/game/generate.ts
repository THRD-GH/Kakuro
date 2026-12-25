import { generatePuzzle } from '../core/generator.ts';
import type { Puzzle, PuzzleId } from '../core/types.ts';
import { formatPuzzleId } from '../core/types.ts';
import { makingWith } from '../kit/making.ts';
import { cachePuzzle, cachedPuzzle } from './storage.ts';

/**
 * Making a New puzzle is a search, so it happens on a worker and the board
 * shows a spinner rather than the page locking up. The kit runs the work; what
 * a puzzle is, where it is kept and which one comes next are Kakuro's own.
 *
 * The worker is named here rather than in the kit because Vite looks for it in
 * the game's own code.
 */
export const { getPuzzle, prepare, callOff } = makingWith<PuzzleId, Puzzle>({
  start: () => new Worker(new URL('../worker/generate.worker.ts', import.meta.url), { type: 'module' }),
  name: formatPuzzleId,
  find: cachedPuzzle,
  keep: cachePuzzle,
  make: (id) => generatePuzzle(id),
});
