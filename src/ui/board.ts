import { bit, digitsOf } from '../core/bits.ts';
import type { Game } from '../game/state.ts';
import type { Settings } from '../game/storage.ts';
import type { Run } from '../core/types.ts';
import { el } from '../kit/dom.ts';
import { list } from '../kit/words.ts';

/*
 * What a cell looks like, in one number, so that a paint can tell at a glance
 * whether anything about it has moved.
 */
const SEL = 1;
const PEER = 2;
const SAME = 4;
const WRONG = 8;
const SPOT = 16;
const SETTLED = 32;
const EVERYTHING = SEL | PEER | SAME | WRONG | SPOT | SETTLED;
/** A clue cell is only ever lit or not, so it borrows the first bit. */
const LIT = 1;
/** Larger than any of them, so the first paint writes every cell out. */
const NOTHING_YET = 0xff;

/**
 * The grid. Built once as a flat list of cells and then repainted in place —
 * a kakuro repaints on every keystroke, and rebuilding a hundred elements to
 * change one digit is how a board starts to feel slow on a phone.
 */
export class Board {
  readonly node: HTMLElement;

  private game: Game;
  private settings: Settings;
  private cells: HTMLElement[] = [];
  private digits: (HTMLElement | null)[] = [];
  private markNodes: (HTMLElement | null)[] = [];
  private acrossClue: (HTMLElement | null)[] = [];
  private downClue: (HTMLElement | null)[] = [];

  private selected = -1;
  private spotlit = new Set<number>();

  /*
   * What is on the screen at this moment. Painting wrote all of it out again at
   * every press, and on the 20x20 board that is four hundred cells and their
   * clues for one digit: a quarter of a second on a processor three times
   * slower than this machine, which is long enough to see the digit arrive
   * after the finger has gone. A press now writes the cell it changed and the
   * few the change reaches, and takes about a tenth of that.
   */
  private shownValue: Int32Array;
  private shownMarks: Int32Array;
  private shownFlags: Uint8Array;
  private shownBust: Uint8Array;

  constructor(game: Game, settings: Settings, onSelect: (cell: number) => void) {
    this.game = game;
    this.settings = settings;
    this.node = el('div', {
      class: 'board',
      role: 'grid',
      'aria-label': 'Kakuro grid',
      'aria-rowcount': String(game.puzzle.size),
      'aria-colcount': String(game.puzzle.size),
      style: `--n:${game.puzzle.size}`,
    });

    const size = game.puzzle.size;
    for (let cell = 0; cell < size * size; cell++) {
      const row = Math.floor(cell / size) + 1;
      const column = (cell % size) + 1;

      if (game.isClue(cell)) {
        const { across, down } = game.cluesAt(cell);
        const node = el('i', {
          class: `cell clue${across || down ? ' clued' : ''}`,
          role: 'gridcell',
          'aria-rowindex': String(row),
          'aria-colindex': String(column),
          'aria-label': clueLabel(across?.sum, down?.sum, row, column),
        });
        const acrossNode = across ? el('b', { class: 'across', text: String(across.sum) }) : null;
        const downNode = down ? el('b', { class: 'down', text: String(down.sum) }) : null;
        if (acrossNode) node.append(acrossNode);
        if (downNode) node.append(downNode);
        this.cells.push(node);
        this.digits.push(null);
        this.markNodes.push(null);
        this.acrossClue.push(acrossNode);
        this.downClue.push(downNode);
        this.node.append(node);
        continue;
      }

      const digit = el('span', { class: 'digit' });
      const marks = el('span', { class: 'marks' });
      for (let d = 1; d <= 9; d++) marks.append(el('em', { text: '' }));
      const node = el(
        'i',
        {
          class: 'cell answer',
          role: 'gridcell',
          tabindex: '-1',
          'aria-selected': 'false',
          'aria-rowindex': String(row),
          'aria-colindex': String(column),
          'aria-label': `row ${row}, column ${column}, empty`,
        },
        digit,
        marks,
      );
      node.addEventListener('pointerdown', () => onSelect(cell));
      this.cells.push(node);
      this.digits.push(digit);
      this.markNodes.push(marks);
      this.acrossClue.push(null);
      this.downClue.push(null);
      this.node.append(node);
    }

    this.shownValue = new Int32Array(size * size).fill(-1);
    this.shownMarks = new Int32Array(size * size).fill(-1);
    this.shownFlags = new Uint8Array(size * size).fill(NOTHING_YET);
    this.shownBust = new Uint8Array(game.puzzle.runs.length).fill(NOTHING_YET);
  }

  select(cell: number): void {
    this.selected = cell;
    this.paint();
    const node = this.cells[cell];
    if (!node) return;
    node.focus({ preventScroll: true });
    this.keepInView(node);
  }

  /**
   * Bring a cell into view when the board is zoomed, by scrolling its pane and
   * nothing else.
   *
   * `scrollIntoView` cannot be used here. It walks every scrollable ancestor,
   * so on a board that already fits it scrolled the *page* instead, and the
   * whole grid shifted on screen at every tap on a cell.
   */
  private keepInView(node: HTMLElement): void {
    const pane = this.node.parentElement;
    if (!pane) return;
    const scrollsY = pane.scrollHeight > pane.clientHeight;
    const scrollsX = pane.scrollWidth > pane.clientWidth;
    if (!scrollsX && !scrollsY) return;

    const cell = node.getBoundingClientRect();
    const view = pane.getBoundingClientRect();
    /*
     * Only a cell that is actually outside the window is scrolled to. There
     * used to be a cell's worth of margin, so selecting anything near an edge
     * slid the board under the player's hand — and it left the same grid row
     * at a different height on screen from one tap to the next, which the
     * table then dodged differently each time. The board stays where it is put.
     */
    const margin = 0;

    if (scrollsY) {
      if (cell.top < view.top + margin) pane.scrollTop -= view.top + margin - cell.top;
      else if (cell.bottom > view.bottom - margin) pane.scrollTop += cell.bottom - (view.bottom - margin);
    }
    if (scrollsX) {
      if (cell.left < view.left + margin) pane.scrollLeft -= view.left + margin - cell.left;
      else if (cell.right > view.right - margin) pane.scrollLeft += cell.right - (view.right - margin);
    }
  }

  get selection(): number {
    return this.selected;
  }

  /** Where a cell is on screen, for anything that has to keep clear of it. */
  rectFor(cell: number): DOMRect | null {
    const node = this.cells[cell];
    return node ? node.getBoundingClientRect() : null;
  }

  /** These cells, without those that a zoomed board has slid out of its pane. */
  inSight(cells: number[]): HTMLElement[] {
    const pane = this.node.parentElement?.getBoundingClientRect();
    return cells.map((cell) => this.cells[cell]).filter((node) => {
      const at = node.getBoundingClientRect();
      return !pane || (at.right > pane.left && at.left < pane.right && at.bottom > pane.top && at.top < pane.bottom);
    });
  }

  /** Tint the cells a hint is talking about. */
  spotlight(cells: number[]): void {
    this.spotlit = new Set(cells);
    this.paint();
  }

  clearSpotlight(): void {
    if (this.spotlit.size === 0) return;
    this.spotlit.clear();
    this.paint();
  }

  useSettings(settings: Settings): void {
    this.settings = settings;
    this.paint();
  }

  paint(): void {
    const game = this.game;
    const selectedDigit = this.selected >= 0 ? game.values[this.selected] : 0;

    const peers = new Set<number>();
    if (this.selected >= 0 && this.settings.highlightRuns) {
      for (const run of [game.acrossRun(this.selected), game.downRun(this.selected)]) {
        if (run) for (const cell of run.cells) peers.add(cell);
      }
    }
    const conflicts = this.settings.instantCheck ? new Set(game.conflictCells()) : new Set<number>();

    /*
     * A finished run is shown on the cells, not on the clue.
     *
     * The clue number used to turn green when its run added up, and green ink
     * on a black square is not readable — the one place on the board where
     * there is no contrast to spare. A cell settles instead: once *both* runs
     * through it are full and add up, nothing about it can change any more,
     * and it takes a green wash. That says the same thing in the place the
     * player is actually looking, and it spreads across the grid as the puzzle
     * comes together.
     *
     * A run that is full and does *not* add up still marks its clue, because
     * that is where the arithmetic went wrong and there is nowhere else to
     * point. It gets a wash rather than coloured ink, for the same reason.
     */
    const runs = game.puzzle.runs;
    const done = new Map<Run, boolean>();
    for (let at = 0; at < runs.length; at++) {
      const run = runs[at];
      const { full, left, repeated } = game.progress(run);
      done.set(run, full && left === 0 && !repeated);

      const node = (run.dir === 'across' ? this.acrossClue : this.downClue)[run.clue];
      if (!node) continue;

      const bust = (full && (left !== 0 || repeated)) || left < 0 ? 1 : 0;
      if (bust !== this.shownBust[at]) {
        node.classList.toggle('bust', bust === 1);
        this.shownBust[at] = bust;
      }
      // Both runs through a clue cell ask the same of it, so the second finds
      // it already done.
      const lit = this.spotlit.has(run.clue) ? LIT : 0;
      if (lit !== this.shownFlags[run.clue]) {
        node.parentElement?.classList.toggle('lit', lit === LIT);
        this.shownFlags[run.clue] = lit;
      }
    }

    for (let cell = 0; cell < this.cells.length; cell++) {
      if (game.isClue(cell)) continue;

      const value = game.values[cell];
      const marks = game.marks[cell];
      const showMarks = !value && marks !== 0;
      // Marks under a digit are not on the screen, so nothing is remembered of
      // them: they are written out again when they come back into view.
      const wantMarks = showMarks ? marks : 0;
      const selected = cell === this.selected;
      const wrong = game.flagged.has(cell) || (this.settings.instantCheck && conflicts.has(cell));
      const across = game.acrossRun(cell);
      const down = game.downRun(cell);
      const flags =
        (selected ? SEL : 0) |
        (peers.has(cell) && !selected ? PEER : 0) |
        (this.settings.highlightSameDigit && selectedDigit !== 0 && value === selectedDigit && !selected
          ? SAME
          : 0) |
        (wrong ? WRONG : 0) |
        (this.spotlit.has(cell) ? SPOT : 0) |
        ((!across || done.get(across) === true) && (!down || done.get(down) === true) ? SETTLED : 0);

      const was = this.shownFlags[cell];
      const newValue = value !== this.shownValue[cell];
      const newMarks = wantMarks !== this.shownMarks[cell];
      const changed = was === NOTHING_YET ? EVERYTHING : flags ^ was;
      if (!newValue && !newMarks && changed === 0) continue;

      const node = this.cells[cell];
      if (newValue) this.digits[cell]!.textContent = value ? String(value) : '';
      if (newMarks) {
        const markNode = this.markNodes[cell]!;
        markNode.classList.toggle('on', showMarks);
        if (showMarks) {
          const children = markNode.children;
          for (let d = 1; d <= 9; d++) {
            children[d - 1].textContent = marks & bit(d) ? String(d) : '';
          }
        }
      }
      if (changed & SEL) {
        node.tabIndex = selected ? 0 : -1;
        node.setAttribute('aria-selected', String(selected));
        node.classList.toggle('sel', selected);
      }
      if (changed & PEER) node.classList.toggle('peer', (flags & PEER) !== 0);
      if (changed & SAME) node.classList.toggle('same', (flags & SAME) !== 0);
      if (changed & WRONG) node.classList.toggle('wrong', (flags & WRONG) !== 0);
      if (changed & SPOT) node.classList.toggle('spot', (flags & SPOT) !== 0);
      if (changed & SETTLED) node.classList.toggle('settled', (flags & SETTLED) !== 0);
      // What the label says is the digit, the marks under it, and whether it is
      // wrong, so it is rewritten when one of those three moves.
      if (newValue || newMarks || (changed & WRONG) !== 0) {
        node.setAttribute('aria-label', cellLabel(cell, game.puzzle.size, value, marks, wrong));
      }

      this.shownValue[cell] = value;
      this.shownMarks[cell] = wantMarks;
      this.shownFlags[cell] = flags;
    }
  }
}

function clueLabel(across: number | undefined, down: number | undefined, row: number, column: number): string {
  const parts: string[] = [];
  if (across) parts.push(`${across} across`);
  if (down) parts.push(`${down} down`);
  return parts.length === 0
    ? `row ${row}, column ${column}, blank`
    : `row ${row}, column ${column}, clue ${list(parts)}`;
}

function cellLabel(cell: number, size: number, value: number, marks: number, wrong: boolean): string {
  const row = Math.floor(cell / size) + 1;
  const column = (cell % size) + 1;
  const where = `row ${row}, column ${column}`;
  if (value && wrong) return `${where}, ${value}, incorrect`;
  if (value) return `${where}, ${value}`;
  if (marks) return `${where}, pencilled ${digitsOf(marks).join(' ')}`;
  return `${where}, empty`;
}
