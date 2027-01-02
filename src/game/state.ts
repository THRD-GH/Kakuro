import { bit, onlyDigit, popcount } from '../core/bits.ts';
import { indexRuns } from '../core/types.ts';
import type { Puzzle, PuzzleId, Run, RunIndex } from '../core/types.ts';
import { Steps } from '../kit/steps.ts';
import type { Step, StoredSteps } from '../kit/steps.ts';
import { saveFitsPuzzle, type SavedGame } from './storage.ts';

/**
 * One puzzle being played: what has been written in, what has been pencilled,
 * how long it has taken, and how to take any of it back.
 *
 * The board is two arrays the same shape as the grid. `values` holds the digit
 * written in a cell, or 0; `marks` holds the pencilled candidates as a nine-bit
 * mask. A cell can hold both — pencil marks stay put underneath an answer, so
 * that taking the answer out again does not throw away the thinking that led
 * to it. Clear is what empties both.
 */
export class Game {
  readonly id: PuzzleId;
  readonly puzzle: Puzzle;
  readonly index: RunIndex;

  values: number[];
  marks: number[];
  elapsedMs = 0;
  hints = 0;
  checks = 0;

  /** Cells Check has flagged as wrong, until they are edited. */
  flagged = new Set<number>();

  /** Every move made on this board, for Undo and Redo. They are stored with the game. */
  private steps: Steps;
  private runningSince: number | null = null;

  constructor(id: PuzzleId, puzzle: Puzzle, save?: SavedGame | null) {
    this.id = id;
    this.puzzle = puzzle;
    this.index = indexRuns(puzzle);
    this.values = puzzle.solution.map(() => 0);
    this.marks = puzzle.solution.map(() => 0);
    this.steps = new Steps(this, 9);
    if (save) this.adopt(save);
  }

  // ----------------------------------------------------------------- the grid

  isClue(cell: number): boolean {
    return this.puzzle.solution[cell] === 0;
  }

  acrossRun(cell: number): Run | null {
    const at = this.index.across[cell];
    return at < 0 ? null : this.puzzle.runs[at];
  }

  downRun(cell: number): Run | null {
    const at = this.index.down[cell];
    return at < 0 ? null : this.puzzle.runs[at];
  }

  /** The clue a clue cell carries in each direction, if any. */
  cluesAt(cell: number): { across: Run | null; down: Run | null } {
    const across = this.puzzle.runs.find((run) => run.dir === 'across' && run.clue === cell) ?? null;
    const down = this.puzzle.runs.find((run) => run.dir === 'down' && run.clue === cell) ?? null;
    return { across, down };
  }

  /** What a run still has to make up, and whether it has gone over. */
  progress(run: Run): { written: number; left: number; full: boolean; repeated: boolean } {
    let written = 0;
    let seen = 0;
    let repeated = false;
    let filled = 0;
    for (const cell of run.cells) {
      const digit = this.values[cell];
      if (!digit) continue;
      filled++;
      written += digit;
      if (seen & bit(digit)) repeated = true;
      seen |= bit(digit);
    }
    return {
      written,
      left: run.sum - written,
      full: filled === run.cells.length,
      repeated,
    };
  }

  // ------------------------------------------------------------------- edits

  /**
   * Put something else into a cell, as one move for Undo, however many cells
   * it reaches. What changes nothing is no move. What Check said about the
   * cell is about what was in it, so that goes.
   */
  private enter(cell: number, change: () => void): void {
    if (this.steps.take(change)) this.flagged.delete(cell);
  }

  /** Strike a digit just written in off the marks in the rest of both its runs. */
  private strike(cell: number, digit: number): void {
    for (const run of [this.acrossRun(cell), this.downRun(cell)]) {
      for (const other of run?.cells ?? []) {
        if (other !== cell) this.marks[other] &= ~bit(digit);
      }
    }
  }

  /** Write a digit in. Passing 0 rubs the answer out and leaves the marks. */
  write(cell: number, digit: number, autoRemoveMarks: boolean): void {
    if (this.isClue(cell) || this.values[cell] === digit) return;
    this.enter(cell, () => {
      this.values[cell] = digit;
      if (!digit) return;
      this.marks[cell] &= ~bit(digit);
      if (autoRemoveMarks) this.strike(cell, digit);
    });
  }

  /**
   * A keypad tap, in the scheme the sudoku games use: the cell holds a *set*
   * of digits, one showing as an answer and two or more as pencil marks.
   *
   * That one idea does away with the Notes mode. Tapping a second digit turns
   * an answer into two marks, tapping a mark takes it out again, and crossing
   * marks off until one is left answers the cell. Nothing has to be switched
   * on first, which matters because the mode was invisible at the moment it
   * counted — you find out which one you were in from what appears in the
   * cell, and by then it is a move to undo.
   */
  tapDigit(cell: number, digit: number, allowSingleMark: boolean): void {
    if (this.isClue(cell)) return;
    this.enter(cell, () => {
      const b = bit(digit);

      if (this.values[cell] !== 0) {
        // Tapping the digit that is already there is how it comes out again.
        if (this.values[cell] === digit && !allowSingleMark) {
          this.values[cell] = 0;
          return;
        }
        // Otherwise the answer demotes into the mark set and the new digit
        // joins it — one digit meant an answer, two mean candidates.
        this.marks[cell] = bit(this.values[cell]);
        this.values[cell] = 0;
      }

      // Whether this tap took a digit out of the cell rather than putting one in.
      const removing = (this.marks[cell] & b) !== 0;
      this.marks[cell] ^= b;

      /*
       * Crossing candidates off until one survives has answered the cell, so it
       * resolves however the cell was being used. Putting a lone digit in is a
       * different act, and that is the one the setting governs.
       *
       * No tidying of the runs here, deliberately: a tap is easy to make by
       * accident, and it should never strike marks off elsewhere on the board.
       * Forcing an answer is the deliberate version, and that one does.
       */
      if (popcount(this.marks[cell]) === 1 && (removing || !allowSingleMark)) {
        this.values[cell] = onlyDigit(this.marks[cell]);
        this.marks[cell] = 0;
      }
    });
  }

  /** Long-click or double-click: this digit is the answer, the marks go. */
  forceDigit(cell: number, digit: number, autoRemoveMarks: boolean): void {
    if (this.isClue(cell)) return;
    this.enter(cell, () => {
      this.values[cell] = digit;
      this.marks[cell] = 0;
      if (autoRemoveMarks) this.strike(cell, digit);
    });
  }

  toggleMark(cell: number, digit: number): void {
    if (this.isClue(cell) || this.values[cell]) return;
    this.enter(cell, () => (this.marks[cell] ^= bit(digit)));
  }

  /** Pencil one combination into a run's empty cells, as the table's Pencil in does. */
  pencilInto(cells: number[], mask: number): void {
    this.steps.take(() => {
      for (const cell of cells) if (!this.isClue(cell) && !this.values[cell]) this.marks[cell] = mask;
    });
  }

  /** Rub several pencil marks out at once — what a hint's Apply does. */
  rubOut(removals: [number, number][]): void {
    this.steps.take(() => {
      for (const [cell, mask] of removals) this.marks[cell] &= ~mask;
    });
  }

  erase(cell: number): void {
    if (this.isClue(cell)) return;
    this.enter(cell, () => {
      this.values[cell] = 0;
      this.marks[cell] = 0;
    });
  }

  /**
   * Pencil in every candidate the rules have not already ruled out, without
   * undoing the narrowing already done.
   *
   * It used to write the rules' answer straight over whatever was in the
   * cell, which widened it: a run pencilled with one combination off the
   * table, `1 2 7 8 9`, came back holding all nine digits, and an hour of
   * working a cell down to two came back to five. So a cell that has marks
   * keeps only those of them the rules still allow — narrowing, never
   * widening — and a cell with none is filled.
   *
   * Unless the rules leave nothing at all. Marks are the player's own
   * statement about a cell and can be wrong, and a cell left blank by this
   * would be a cell told it is impossible with no way to see why, so there
   * the rules' answer is written in and the mistaken marks go.
   */
  fillMarks(candidates: (cell: number) => number): boolean {
    return this.steps.take(() => {
      for (let cell = 0; cell < this.values.length; cell++) {
        if (this.isClue(cell) || this.values[cell]) continue;
        const allowed = candidates(cell);
        this.marks[cell] = this.marks[cell] & allowed || allowed;
      }
    });
  }

  /**
   * Empty the grid and play the puzzle again from nothing: no answers, no
   * marks, no flags, nothing to undo, and the hints and checks it cost back
   * to zero. Restart used to be one more move on the pile, so an undo
   * straight afterwards brought the whole board back while the count of what
   * it had cost stayed where it was. The four DanDoku games now all treat it
   * as a fresh start of the same puzzle. The clock is the caller's: in the
   * middle of a game it keeps running, as the question says it does, and a
   * restart after a solve starts it again from 00:00.
   */
  restart(): void {
    this.values.fill(0);
    this.marks.fill(0);
    this.flagged.clear();
    this.steps = new Steps(this, 9);
    this.hints = 0;
    this.checks = 0;
  }

  /** Back to 00:00 and stopped, for a restart after the puzzle was solved. */
  resetClock(): void {
    this.elapsedMs = 0;
    this.runningSince = null;
  }

  /** Whether a stored game stands in the same position as this one, marks and all. */
  samePosition(save: SavedGame): boolean {
    const same = (a: number[], b: number[]): boolean =>
      a.length === b.length && a.every((v, i) => v === b[i]);
    return same(save.values, this.values) && same(save.marks, this.marks);
  }

  /** A clock taken from another copy of the game, still running if this one is. */
  setClock(ms: number): void {
    this.elapsedMs = ms;
    if (this.runningSince !== null) this.runningSince = Date.now();
  }

  /**
   * Take in a stored game: the board, its marks, its clock, its tally and the
   * moves that led there. That is how a puzzle is opened again, and how a page
   * that is open takes in what another copy of it has written. A game that is
   * running keeps running, a paused one stays paused, and nothing is written
   * back from here.
   */
  adopt(save: SavedGame): void {
    const usable = saveFitsPuzzle(save, this.puzzle);
    if (!usable) return;
    // A clue square holds nothing, whatever a damaged file says.
    const played = (row: number[]): number[] => row.map((n, cell) => (this.isClue(cell) ? 0 : n));
    this.values = played(usable.values);
    this.marks = played(usable.marks);
    this.hints = usable.hints;
    this.checks = usable.checks;
    this.flagged.clear();
    for (const cell of usable.flagged ?? []) {
      if (this.values[cell] && this.values[cell] !== this.puzzle.solution[cell]) this.flagged.add(cell);
    }
    this.steps = this.stepsOf(usable);
    this.setClock(usable.elapsedMs);
  }

  /**
   * The moves that were stored with a game, if there are any. Steps leaves out
   * what cannot be right, but it does not know which squares are clues, and a
   * damaged file must not write a digit into one.
   */
  private stepsOf({ past, future }: StoredSteps): Steps {
    const onAClue = (steps: Step[] | undefined): boolean =>
      Array.isArray(steps) &&
      steps.some((step) => Array.isArray(step) && step.some((cell, i) => i % 3 === 0 && this.isClue(cell)));
    return new Steps(this, 9, {
      past: onAClue(past) ? [] : past,
      future: onAClue(future) ? [] : future,
    });
  }

  undo(): boolean {
    return this.stepped(this.steps.undo());
  }

  redo(): boolean {
    return this.stepped(this.steps.redo());
  }

  /** What Check has found stays marked in the cells that the move left alone. */
  private stepped(cells: number[] | null): boolean {
    for (const cell of cells ?? []) this.flagged.delete(cell);
    return cells !== null;
  }

  /**
   * Take back the two taps of a double tap, for good. The gesture is one move,
   * and its taps are none of their own: left to Redo, they would stand there
   * whenever the digit was the answer already and forcing it changed nothing.
   */
  takeBack(taps: number): void {
    for (let i = 0; i < taps; i++) this.undo();
    this.steps = new Steps(this, 9, { past: this.steps.stored.past });
  }

  get canUndo(): boolean {
    return this.steps.canUndo;
  }

  get canRedo(): boolean {
    return this.steps.canRedo;
  }

  /**
   * How many moves lead back to the last board with nothing wrong on it. None
   * if nothing is wrong now, or if the mistake is older than the moves that are
   * known, in a game stored before they were.
   */
  get sinceWrong(): number {
    return this.steps.sinceWrong(this.puzzle.solution);
  }

  /** Back to that board. Redo leads forward again, move by move. */
  rewind(): void {
    for (let left = this.sinceWrong; left > 0; left--) this.undo();
  }

  // ------------------------------------------------------------------ status

  /** Digits that disagree with the unique answer — what Check marks. */
  wrongCells(): number[] {
    const out: number[] = [];
    for (let cell = 0; cell < this.values.length; cell++) {
      const digit = this.values[cell];
      if (digit && digit !== this.puzzle.solution[cell]) out.push(cell);
    }
    return out;
  }

  /**
   * Digits that already break a run's rules: a repeat, an overshoot, or a full
   * run that does not add up. Instant check uses this rather than the answer.
   */
  conflictCells(): number[] {
    const out = new Set<number>();
    for (const run of this.puzzle.runs) {
      const { full, left, repeated } = this.progress(run);
      if (!repeated && left >= 0 && !(full && left !== 0)) continue;
      for (const cell of run.cells) if (this.values[cell]) out.add(cell);
    }
    return [...out];
  }

  emptyCells(): number[] {
    const out: number[] = [];
    for (let cell = 0; cell < this.values.length; cell++) {
      if (!this.isClue(cell) && !this.values[cell]) out.push(cell);
    }
    return out;
  }

  get complete(): boolean {
    for (let cell = 0; cell < this.values.length; cell++) {
      if (this.isClue(cell)) continue;
      if (this.values[cell] !== this.puzzle.solution[cell]) return false;
    }
    return true;
  }

  // ------------------------------------------------------------------- clock

  start(): void {
    if (this.runningSince === null) this.runningSince = Date.now();
  }

  pause(): void {
    if (this.runningSince === null) return;
    this.elapsedMs += Date.now() - this.runningSince;
    this.runningSince = null;
  }

  get running(): boolean {
    return this.runningSince !== null;
  }

  /** Time on the puzzle, including the stretch currently being timed. */
  get time(): number {
    return this.elapsedMs + (this.runningSince === null ? 0 : Date.now() - this.runningSince);
  }

  toSave(): SavedGame {
    return {
      id: this.id,
      puzzle: this.puzzle,
      values: this.values.slice(),
      marks: this.marks.slice(),
      ...this.steps.stored,
      elapsedMs: this.time,
      hints: this.hints,
      checks: this.checks,
      flagged: [...this.flagged],
    };
  }
}
