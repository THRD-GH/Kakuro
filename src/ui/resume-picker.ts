import { displayPuzzleId, formatPuzzleId } from '../core/types.ts';
import type { SavedGame } from '../game/storage.ts';
import { amendHistory, dropSave, forgetPuzzle, unfinishedSaves } from '../game/storage.ts';
import type { AppContext } from './app-context.ts';
import { BELTS } from './belt.ts';
import { clear, el, formatDate, formatTime, timeAgo } from '../kit/dom.ts';
import { binIcon } from './icons.ts';
import { closeTopOverlay } from '../kit/panels.ts';
import { confirmPanel, openOverlay, toast } from './overlay.ts';

/**
 * Pick up or throw away any parked game.
 *
 * A panel rather than a list on the menu: parked games are a place you go
 * occasionally, and four of them laid out on the home screen took a third of
 * it before the player had chosen anything. Behind one button they cost a
 * line, and there is room to say what each one is and to offer a bin.
 */
export function openResumePicker(app: AppContext, onChanged: () => void): void {
  const summary = el('p', { class: 'picker-summary' });
  const rows = el('div', { class: 'picker-rows' });

  /*
   * The menu behind is refreshed when the panel closes, not on every change.
   *
   * It used to be told after each deletion — and the telling is `goMenu()`,
   * which begins by closing every overlay. So throwing one game away tore
   * down the panel the player was working in and dropped them back on the
   * menu. With a single parked game that looks like it worked; with several
   * it means reopening the picker for every one you want rid of.
   *
   * Nobody is looking at the menu while a modal covers it, so it can wait.
   */
  let changed = false;
  let leaving = false;
  const finish = (): void => {
    if (changed && !leaving) onChanged();
  };

  const draw = (): void => {
    const saves = unfinishedSaves();
    summary.textContent =
      saves.length === 0
        ? 'Nothing parked any more.'
        : `${saves.length} unfinished ${saves.length === 1 ? 'game' : 'games'}. ` +
          'Tap one to pick it up, or the bin to throw it away.';
    clear(rows);

    for (const saved of saves) {
      rows.append(
        unfinishedRow(app, saved, {
          // Off to the board, so the menu underneath is about to be replaced
          // wholesale and does not want rebuilding first.
          opening: () => {
            leaving = true;
            closeTopOverlay();
          },
          thrownAway: () => {
            changed = true;
            draw();
          },
        }),
      );
    }
  };

  draw();
  openOverlay(el('div', { class: 'picker' }, summary, rows), {
    title: 'Unfinished games',
    // However it went: the button, a tap beside it, Escape or Back.
    actions: [{ label: 'Close', primary: true }],
    onClosed: finish,
  });
}

/**
 * One parked game: the row picks it up and the bin throws it away. Shared by
 * the picker and by Stats, so the two lists are one list in two places.
 */
export function unfinishedRow(
  app: AppContext,
  saved: SavedGame,
  events: { opening?: () => void; thrownAway: () => void },
): HTMLElement {
  const id = saved.id;
  const filled = saved.values.filter((digit) => digit > 0).length;
  const total = saved.puzzle.solution.filter((digit) => digit > 0).length;

  /*
   * What it is on one line, how it was left on the next, and neither of them
   * ever broken in two.
   *
   * All four side by side came to more than a phone's width, so the grid gave
   * the middle of them what was left: forty pixels, which turned
   * `20×20 · Yellow belt` into three lines of one or two words and every box
   * in the list half as tall again as anything in it. Two lines of their own
   * are shorter than that and read in the order the words are wanted: which
   * puzzle, then what became of it.
   */
  const resume = el(
    'button',
    { class: 'picker-open', type: 'button', 'aria-label': `Resume ${displayPuzzleId(id)}` },
    el(
      'span',
      { class: 'picker-line' },
      el('b', { text: displayPuzzleId(id) }),
      // Belts everywhere a difficulty is named: a level number is the game's
      // own bookkeeping and means nothing to anyone playing it.
      el('span', { class: 'picker-what', text: `${id.size}×${id.size} · ${BELTS[id.level].name}` }),
    ),
    /*
     * Two clocks, and both are worth knowing: how long ago you put it down,
     * and how long you had spent on it when you did. The second is
     * bracketed so it does not read as another date beside the first.
     */
    el(
      'span',
      { class: 'picker-line' },
      el('span', {
        class: 'picker-when',
        title: saved.savedAt === undefined ? undefined : formatDate(saved.savedAt),
        text: saved.savedAt === undefined ? '' : timeAgo(saved.savedAt),
      }),
      el('span', {
        class: 'picker-when',
        text: `${Math.round((filled / total) * 100)}% · (${formatTime(saved.elapsedMs)})`,
      }),
    ),
  );
  resume.addEventListener('click', () => {
    events.opening?.();
    app.playPuzzle(id);
  });

  const bin = el(
    'button',
    {
      class: 'picker-bin',
      type: 'button',
      'aria-label': `Throw away ${displayPuzzleId(id)}`,
      title: 'Throw this one away',
    },
    binIcon(),
  );
  bin.addEventListener('click', () => {
    /*
     * A puzzle solved before and being played again keeps everything the first
     * run earned. The bin used to forget the record outright, so throwing away
     * a second go deleted the best time, took the puzzle off the solved ones
     * and put it back in the pool to be dealt again: three things nobody asked
     * for, from a question that promised one.
     */
    const solved = app.history[formatPuzzleId(id)]?.finished === true;
    confirmPanel(
      `Throw away ${displayPuzzleId(id)}?`,
      solved
        ? 'Its progress goes. Your best time stays, and its row in Stats with it.'
        : 'Everything written into it goes, and the puzzle returns to the unplayed pool.',
      'Throw away',
      () => {
        dropSave(id);
        if (!solved) app.history = amendHistory((history) => forgetPuzzle(history, id));
        events.thrownAway();
        toast(`${displayPuzzleId(id)} thrown away`);
      },
    );
  });

  return el('div', { class: 'picker-row' }, resume, bin);
}
