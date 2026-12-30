import { ALL, bit, digitsOf } from '../core/bits.ts';
import { combosFor, dealableCombos, reach } from '../core/combos.ts';
import type { Reach } from '../core/combos.ts';
import type { Run } from '../core/types.ts';
import type { Game } from '../game/state.ts';
import { clear, el } from '../kit/dom.ts';
import { bindTap } from '../kit/taps.ts';
import { holdLight } from './touch.ts';

/**
 * The combination bar: what can still go in the cell you are on.
 *
 * This is a reference you read *against* the grid, dozens of times a puzzle,
 * so it lives over the foot of the board and follows the cursor. It replaced a
 * panel that opened over the whole screen — 59% of a phone, with the board
 * entirely hidden behind it — which got the relationship backwards: you cannot
 * consult a table about a cell you can no longer see, and you had to close it
 * again before you could even move.
 *
 * Both runs at once, because a kakuro cell is the crossing of two clues and
 * the interesting combinations are the ones that satisfy both. No fields to
 * fill in: the total and the cell count come from the board, and are always
 * the *remaining* ones — digits already written are taken out of the total and
 * out of the alphabet, so what is listed is what could still be written.
 */
export class CombosBar {
  readonly node: HTMLElement;

  private game: Game;
  private onPencil: (run: Run, mask: number) => void;
  private cell = -1;
  /**
    * Combinations ruled out by hand, per run — and the state of the run they
    * were ruled out against.
    *
    * A rule-out is a statement about the cells as they stand: *not* these
    * digits, in these cells, given what is already written. Keep it past a
    * change to the run and it becomes a statement about cells that no longer
    * exist, and it comes back to haunt the player: one ruled out by accident
    * on a 21 down crossed out `(345)` every time the run came back to that
    * shape — through moving away and back, through scrolling, through rubbing
    * the run out and writing it again — with nothing on screen to say why, and
    * no way to reason it away. So the marks are kept against the digits in the
    * run, and dropped the moment those change.
    */
  private struck = new Map<number, { placed: string; masks: Set<number> }>();

  constructor(game: Game, onPencil: (run: Run, mask: number) => void) {
    this.game = game;
    this.onPencil = onPencil;
    /*
     * A labelled group rather than a live region. It was announced as it
     * changed, and it changes on every move of the cursor and every digit
     * written: a reader moving along a row was read the whole strip again at
     * every cell, up to twenty-two combinations of five digits each. It is a
     * table to consult, like the clues themselves, so it waits to be read
     * rather than reading itself out. The cell's own label says what is in
     * the cell, and a hint has its own live region to speak through.
     */
    this.node = el('div', { class: 'combos', role: 'group', 'aria-label': 'Combinations' });
  }

  show(cell: number): void {
    this.cell = cell;
    this.paint();
  }

  refresh(): void {
    this.paint();
  }

  /**
   * Whether a chip lets the table be scrolled from it.
   *
   * `quick` tells the browser that nothing scrolls from a chip, which is how a
   * hurried finger keeps its press. But the strip is capped at 45% of the
   * board, and a table with more in it than that has to be scrollable from
   * anywhere in it, chips and all. So the up-and-down goes back when there is
   * more in the box than fits, and off again when it fits.
   *
   * Read after every painting, and not only when the box changes size: a
   * crossing with more combinations than the last one fills a box of exactly
   * the same height.
   */
  fitScroll(): void {
    const box = this.node.parentElement;
    if (box === null) return;
    const scrolls = box.scrollHeight > box.clientHeight + 1;
    for (const chip of this.node.querySelectorAll<HTMLElement>('.combo')) {
      chip.style.touchAction = scrolls ? 'pan-y' : 'none';
    }
  }

  private paint(): void {
    clear(this.node);
    const cell = this.cell;
    if (cell < 0 || this.game.isClue(cell)) {
      this.node.append(el('p', { class: 'combos-idle', text: 'Pick a cell.' }));
      return;
    }

    for (const run of [this.game.acrossRun(cell), this.game.downRun(cell)]) {
      if (run) this.node.append(this.rowFor(run));
    }
    this.fitScroll();
  }

  /** The digits written into a run, which is what its rule-outs are about. */
  private placedIn(run: Run): string {
    return run.cells.map((cell) => this.game.values[cell]).join(',');
  }

  /**
   * The combinations ruled out for this run as it stands now. Marks made
   * against a different set of written digits are not about these cells, so
   * they are dropped rather than carried forward.
   */
  private ruledOut(run: Run): Set<number> {
    const key = run.clue * 4 + (run.dir === 'across' ? 0 : 1);
    const placed = this.placedIn(run);
    const kept = this.struck.get(key);
    if (kept && kept.placed === placed) return kept.masks;
    const fresh = { placed, masks: new Set<number>() };
    this.struck.set(key, fresh);
    return fresh.masks;
  }

  private rowFor(run: Run): HTMLElement {
    const game = this.game;
    const { used, left, open, masks, gaps } = runState(game, run);
    const split = gaps > 1;

    const head = el(
      'b',
      { class: 'combos-clue' },
      el('span', { class: 'combos-sum', text: String(run.sum) }),
      el('span', { class: 'combos-dir', text: run.dir }),
    );

    const row = el('div', { class: `combos-row ${run.dir}` }, head);

    // Full: it adds up, or it says which way it does not.
    if (open.length === 0) {
      const note = gapNote(reach(left, 0));
      row.append(
        el('span', {
          class: note === null ? 'combos-note done' : 'combos-note wrong',
          text: note ?? 'complete',
        }),
      );
      return row;
    }

    // A digit nowhere in the run can take is worth dimming where it appears.
    let blocked = 0;
    for (let digit = 1; digit <= 9; digit++) {
      if (!masks.some((mask) => mask & bit(digit))) blocked |= bit(digit);
    }

    /*
     * Only the combinations that can actually be dealt out across these cells.
     * Listing every set that merely adds up buries the two or three that are
     * really available under a dozen the board has already ruled out — and a
     * dozen chips is also what ran the strip off the side of the screen.
     */
    const options = dealableCombos(left, masks, 0);
    if (options.length === 0) {
      /*
       * Say why, when the arithmetic is the why. The empty cells hold
       * different digits, so there is a least and a most they can come to, and
       * outside those the clue is out of reach however they are dealt — which
       * is worth naming, and naming with a direction: a run three past its
       * clue and one three short of it are undone by opposite moves.
       *
       * Inside those bounds the sums work and it is the board that will not
       * take them, a digit blocked by a crossing run or by a mark the player
       * has made, and there is nothing shorter to say than that nothing fits.
       */
      row.append(el('span', { class: 'combos-note wrong', text: gapNote(reach(left, open.length)) ?? 'nothing fits' }));
      return row;
    }

    const ruled = this.ruledOut(run);
    const list = el('div', { class: 'combos-options' });
    for (const mask of options) {
      const chip = el('button', {
        class: `combo${ruled.has(mask) ? ' struck' : ''}${mask & blocked ? ' unlikely' : ''}`,
        type: 'button',
        title: 'Tap to pencil in · hold to rule out',
      });
      /*
       * The run as it sits on the board: the digits already written, in their
       * places, and the ones still to come shown against the cells they go in.
       * A 39 across reading `8 4 _ _ 5 9` shows as `8 4 (67) 5 9`.
       *
       * Collected at the front — `(67) 8 4 5 9` — it was a list of facts about
       * the run. In place it is a picture of the run, and the brackets can be
       * read straight onto the empty cells without counting along the row to
       * work out which ones they were.
       *
       * That only works while the empty cells are one stretch. Once the run is
       * broken into several gaps there is no single place the set belongs, and
       * putting it in the first says something untrue: a 44 across sitting
       * `_ _ _ 3 _ 2 _ _` came out `(456789) 3 · 2 ·`, which reads as six
       * digits going into the first three cells. Repeating the set at every
       * gap is worse — `_ 9 _ _` came out `(378) 9 (378)`, twice as many cells
       * as there are.
       *
       * So a broken run dots every empty cell, which is the one thing that is
       * certainly true of it, and states the set once at the end. The dots
       * also carry how wide each gap is, which the first-gap bracket threw
       * away.
       */
      const toWrite = digitsOf(mask);
      const spell = (): HTMLElement[] =>
        toWrite.map((each) => el('em', { class: blocked & bit(each) ? 'blocked' : '', text: String(each) }));

      let listed = false;
      for (let i = 0; i < run.cells.length; i++) {
        const digit = game.values[run.cells[i]];
        if (digit) {
          chip.append(el('em', { class: 'placed', title: 'already in this run', text: String(digit) }));
          continue;
        }
        if (split) {
          chip.append(el('em', { class: 'gap', title: 'to fill', text: '·' }));
          continue;
        }
        // One bracket for the whole gap, however many cells it spans.
        if (listed) continue;
        listed = true;
        // An untouched run is all gap, so there is nothing for brackets to
        // separate it from and they would only add noise.
        const bracket = used !== 0;
        chip.append(
          el('span', { class: 'combo-open' }, bracket ? '(' : '', ...spell(), bracket ? ')' : ''),
        );
      }
      if (split) {
        chip.append(
          el('span', { class: 'combo-open split' }, el('i', { class: 'combo-eq', text: '=' }), ...spell()),
        );
      }

      /*
       * Tap pencils the combination in, hold rules it out — through `bindTap`,
       * which is what the rest of the app presses its buttons with.
       *
       * This used to watch for the press and the release itself, and watched
       * for nothing in between. A touch pointer belongs to the element it
       * landed on until it is lifted: it does not leave, whatever the finger
       * does. So a finger that came down on a chip and then dragged — panning
       * a zoomed board, which is most of what a finger does on a 20×20, and
       * the strip floats over that board — left the hold timer running, and
       * four hundred milliseconds later the chip was ruled out. Nothing had
       * moved on screen to say why. A player found the only combination left
       * in a run crossed out, with no way to know what had done it.
       *
       * `bindTap` drops the hold *and* the tap once the finger has drifted,
       * and ignores a release on a chip that never saw the press — the chips
       * sit a quarter of an inch apart, and sliding from one to another used
       * to pencil in the one the finger happened to end on.
       *
       * What stays here is what the hold does: it marks the chip where it
       * stands rather than repainting the strip. Repainting threw away every
       * chip in the row while the finger was still down, so the release
       * landed on a *freshly built* chip — a different object, with its own
       * press still unrecorded — and pencilled that combination into the run.
       *
       * `this.struck` is what a later repaint reads, so the mark survives one
       * even though nothing is rebuilt here.
       *
       * `quick`, because the table is tapped in the same hurry as the keypad.
       * One finger sliding up to 16px as it lifted pencilled in fourteen of
       * thirty taps on the live build, the browser taking thirteen of the
       * presses away as scrolls. A drag right across the strip is still
       * neither a pencilling nor a rule-out: past 48px and off the chip
       * `bindTap` drops the tap, and a hold that has wandered to another chip
       * does nothing.
       */
      const light = holdLight(chip);
      bindTap(chip, {
        onTap: () => this.onPencil(run, mask),
        onLong: () => {
          light();
          // Read again rather than closing over the set: a digit written into
          // the run while the finger was down means these marks are a fresh
          // page, and the one being held belongs on that page, not the old one.
          const marks = this.ruledOut(run);
          if (marks.has(mask)) marks.delete(mask);
          else marks.add(mask);
          chip.classList.toggle('struck', marks.has(mask));
        },
        // A quick second tap is a second pencilling, not a rule-out: it writes
        // the same digits again, where ruling out by accident takes the one
        // combination that fits off the table.
        doubleTap: false,
        quick: true,
      });
      list.append(chip);
    }

    row.append(
      el('span', { class: 'combos-left', text: `${left} in ${open.length}` }),
      list,
    );
    return row;
  }
}

/** What the strip says about a run that cannot come to its clue, if it cannot. */
function gapNote(gap: Reach): string | null {
  if (gap.kind === 'over') return `over by ${gap.by}`;
  if (gap.kind === 'under') return `under by ${gap.by}`;
  return null;
}

export interface RunState {
  /** Digits already written into the run. */
  used: number;
  /** What the cells still empty have to add up to. */
  left: number;
  /** Those cells, in run order. */
  open: number[];
  /** What each of them could still take, in the same order. */
  masks: number[];
  /** How many separate stretches they form. */
  gaps: number;
}

/**
 * Read a run off the board: what is in it, what is left, and what each empty
 * cell could still take.
 *
 * Kept out of the rendering and exported so it can be tested, because it is
 * the part that decides which combinations are offered — the display is only
 * a picture of what this returns.
 */
export function runState(game: Game, run: Run, respectMarks = true): RunState {
  let used = 0;
  let left = run.sum;
  const open: number[] = [];
  let gaps = 0;

  for (let i = 0; i < run.cells.length; i++) {
    const at = run.cells[i];
    const digit = game.values[at];
    if (digit) {
      used |= bit(digit);
      left -= digit;
      continue;
    }
    open.push(at);
    if (i === 0 || game.values[run.cells[i - 1]] !== 0) gaps++;
  }

  const masks = open.map((at) => {
    // Not a digit already in this run, and not one already in the run crossing
    // this cell.
    let mask = ALL & ~used;
    const crossing = run.dir === 'across' ? game.downRun(at) : game.acrossRun(at);
    if (crossing) {
      for (const other of crossing.cells) {
        if (game.values[other]) mask &= ~bit(game.values[other]);
      }
    }
    /*
     * And not a digit the player has already ruled out here by hand. Pencil
     * marks are the player's own statement about the cell — `8 9` means they
     * have worked out it is one of those two — so a combination that needs a 3
     * there is not on offer, however well it adds up.
     *
     * Ignoring them left the strip showing the same dozen sets it showed from
     * the opening position, long after the player had narrowed the cells down
     * themselves: the one moment the table has least to say is the one moment
     * it was saying most. It also cuts the other way — marks that are wrong
     * can leave a run with nothing that fits, which is worth being told.
     */
    if (respectMarks && game.marks[at]) mask &= game.marks[at];
    return mask;
  });

  return { used, left, open, masks, gaps };
}

/**
 * What is possible in each cell — which is what Marks pencils in.
 *
 * Possible, and no more than that. A digit is offered in a cell when nothing
 * in the rules has ruled it out: it is not already written in either run
 * through the cell, and it appears in at least one set that adds up to what
 * that run has left. Working out which of those survive is the puzzle, and
 * doing it for the player is not saving them writing, it is playing for them.
 *
 * So this deliberately does *less* than the table beside the board. The table
 * lists only combinations that can actually be dealt out across a run's cells
 * — a real deduction, run through a matching — and it does that for one run
 * you asked about. Marks writes into two hundred cells at once and is not
 * asked for, so it stops at the arithmetic.
 *
 * It has been too clever twice. First it filled from the technique solver run
 * to a standstill, which places digits, and placed digits feed the next
 * sweep: on an easy grid one tap returned a single correct candidate for
 * every empty cell — the whole answer, in pencil. Cutting it back to one pass
 * of dealable combinations still left it doing the player's narrowing for
 * them. Sums and repeats are where the line goes.
 */
export function fillCandidates(game: Game): number[] {
  const out = new Array<number>(game.values.length).fill(0);
  const seen = new Array<boolean>(game.values.length).fill(false);

  for (const run of game.puzzle.runs) {
    // Not `respectMarks`: this is what replaces the marks, so reading them
    // first would only ever let a stale one preserve itself.
    const { left, open, masks } = runState(game, run, false);

    // Every digit that appears in any set of the right size and total. No
    // matching, so nothing here depends on which cell could take which digit.
    let union = 0;
    for (const combo of combosFor(open.length, left)) union |= combo;

    for (let i = 0; i < open.length; i++) {
      const cell = open[i];
      // A cell is in two runs and has to satisfy both, so the second run it
      // is reached from narrows what the first allowed. That is the rule of
      // the game, not a deduction on top of it.
      const allowed = masks[i] & union;
      out[cell] = seen[cell] ? out[cell] & allowed : allowed;
      seen[cell] = true;
    }
  }

  return out;
}

// ------------------------------------------------------------------ dodging

/** Which end of the board the table sits at, while it is over the board at all. */
export type StripSide = 'bottom' | 'top';

/** A band down the pane: a cell, or the table itself. */
export interface Band {
  top: number;
  bottom: number;
}

/** Where the table and the cell being played are standing in the window. */
export interface Seen {
  view: Band;
  cell: Band;
  stripHeight: number;
  /** How far off the edge of the pane the stylesheet holds the table. */
  inset?: number;
}

/**
 * Which end of the board the table should sit at.
 *
 * By the row being played, counted on the grid: the bottom third of the board
 * sends the table up, the top third sends it down, and the middle third
 * leaves it wherever the player parked it. On a 16x16 that is the bottom six
 * rows and the top six — the rows you are on when the table is in the way.
 *
 * It worked from the pixels for a while, moving whenever the across or down
 * run through the cell overlapped the strip. That is the finer answer and an
 * unpredictable one: a zoomed board scrolls, so the same row gave a different
 * place depending on how far the board had been panned, and two cells on one
 * row could send the table to opposite ends. It read as a table wandering
 * about on its own. A rule that can be seen from the grid is worth more here
 * than a rule that is exactly right.
 *
 * `seen` is the one place the pixels still get a say. A zoomed board scrolled
 * down to its last rows leaves the row being played at the *top* of the
 * window, which is where the thirds would send the table — so if the end the
 * row asks for would stand on the selected cell, and the other end is clear,
 * it goes to the other end. Nothing else overrules the row.
 */
export function dodgeSide(
  preferred: StripSide,
  played: { row: number; rows: number },
  seen?: Seen,
): StripSide {
  const third = Math.ceil(played.rows / 3);
  let side = preferred;
  if (played.row >= played.rows - third) side = 'top';
  else if (played.row < third) side = 'bottom';

  if (seen === undefined || seen.stripHeight <= 0) return side;
  const where = seen;
  const inset = where.inset ?? 8;
  const standsOnTheCell = (at: StripSide): boolean => {
    const band: Band =
      at === 'bottom'
        ? { top: where.view.bottom - inset - where.stripHeight, bottom: where.view.bottom - inset }
        : { top: where.view.top + inset, bottom: where.view.top + inset + where.stripHeight };
    return where.cell.bottom > band.top && where.cell.top < band.bottom;
  };
  if (!standsOnTheCell(side)) return side;
  const other: StripSide = side === 'bottom' ? 'top' : 'bottom';
  return standsOnTheCell(other) ? side : other;
}
