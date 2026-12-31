import { displayPuzzleId, formatPuzzleId } from '../core/types.ts';
import { amendHistory, dropSave, forgetPuzzle, unfinishedSaves } from '../game/storage.ts';
import { unfinishedGames } from '../kit/unfinished.ts';
import type { AppContext } from './app-context.ts';
import { BELTS } from './belt.ts';
import { ask, openOverlay } from './overlay.ts';

/**
 * The unfinished games: a tap picks one up, the bin throws it away. For the panel below and
 * for Stats, so the two lists are one list in two places. `gone` is told when one has been
 * thrown away, and `leaving` when one is about to be opened.
 */
export function unfinishedList(app: AppContext, gone: () => void, leaving: () => void = () => {}): HTMLElement {
  const written = (digits: number[]): number => digits.filter((digit) => digit > 0).length;
  return unfinishedGames(
    () =>
      unfinishedSaves().map(({ id, puzzle, values, savedAt, elapsedMs }) => {
        const name = displayPuzzleId(id);
        /*
         * A puzzle solved before and being played again keeps everything the first
         * run earned. The bin used to forget the record outright, so throwing away
         * a second go deleted the best time, took the puzzle off the solved ones
         * and put it back in the pool to be dealt again: three things nobody asked
         * for, from a question that promised one.
         */
        const solved = app.history[formatPuzzleId(id)]?.finished === true;
        return {
          name,
          // Belts everywhere a difficulty is named: a level number is the game's
          // own bookkeeping and means nothing to anyone playing it.
          what: `${id.size}×${id.size} · ${BELTS[id.level].name}`,
          savedAt,
          elapsedMs,
          done: `${Math.round((written(values) / written(puzzle.solution)) * 100)}%`,
          resume: () => {
            leaving();
            app.playPuzzle(id);
          },
          question:
            `Throw away ${name}? ` +
            (solved
              ? 'Its progress goes. Your best time stays, and its row in Stats with it.'
              : 'Everything written into it goes, and the puzzle returns to the unplayed pool.'),
          discard: () => {
            dropSave(id);
            if (!solved) app.history = amendHistory((history) => forgetPuzzle(history, id));
          },
        };
      }),
    gone,
    ask,
  );
}

/**
 * Pick up or throw away any parked game.
 *
 * A panel rather than a list on the menu: parked games are a place you go
 * occasionally, and four of them laid out on the home screen took a third of
 * it before the player had chosen anything. Behind one button they cost a
 * line, and there is room to say what each one is and to offer a bin.
 */
export function openResumePicker(app: AppContext): void {
  /*
   * Whether the menu behind still counts a game that has gone. It is drawn
   * again when the panel closes and not after every deletion, because drawing
   * it closes every panel on the way: throwing one game away dropped the
   * player back on the menu, with the list to be opened again for the next.
   * And not at all if the panel closes over a game being opened, which going
   * to the menu would call off.
   */
  let stale = false;
  const list = unfinishedList(
    app,
    () => (stale = true),
    () => (stale = false),
  );
  openOverlay(list, {
    title: 'Unfinished games',
    actions: [{ label: 'Close', primary: true }],
    // However it went: the button, a tap beside it, Escape or Back.
    onClosed: () => {
      if (stale) app.goMenu();
    },
  });
}
