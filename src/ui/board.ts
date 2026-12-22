import { bit, digitsOf } from '../core/bits.ts';
import type { Game } from '../game/state.ts';
import type { Settings } from '../game/storage.ts';
import type { Run } from '../core/types.ts';
import { el } from '../kit/dom.ts';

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

    for (let cell = 0; cell < this.cells.length; cell++) {
      const node = this.cells[cell];
      if (game.isClue(cell)) continue;

      const value = game.values[cell];
      const marks = game.marks[cell];
      const digitNode = this.digits[cell]!;
      const markNode = this.markNodes[cell]!;

      digitNode.textContent = value ? String(value) : '';
      const showMarks = !value && marks !== 0;
      markNode.classList.toggle('on', showMarks);
      if (showMarks) {
        const children = markNode.children;
        for (let d = 1; d <= 9; d++) {
          children[d - 1].textContent = marks & bit(d) ? String(d) : '';
        }
      }

      const selected = cell === this.selected;
      const wrong = game.flagged.has(cell) || (this.settings.instantCheck && conflicts.has(cell));

      node.tabIndex = selected ? 0 : -1;
      node.setAttribute('aria-selected', String(selected));
      node.classList.toggle('sel', selected);
      node.classList.toggle('peer', peers.has(cell) && !selected);
      node.classList.toggle(
        'same',
        this.settings.highlightSameDigit &&
          selectedDigit !== 0 &&
          value === selectedDigit &&
          cell !== this.selected,
      );
      node.classList.toggle('wrong', wrong);
      node.classList.toggle('spot', this.spotlit.has(cell));
      node.setAttribute(
        'aria-label',
        cellLabel(cell, game.puzzle.size, value, marks, wrong),
      );
    }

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
    const done = new Map<Run, boolean>();
    for (const run of game.puzzle.runs) {
      const { full, left, repeated } = game.progress(run);
      done.set(run, full && left === 0 && !repeated);

      const node = (run.dir === 'across' ? this.acrossClue : this.downClue)[run.clue];
      if (!node) continue;
      node.classList.toggle('bust', (full && (left !== 0 || repeated)) || left < 0);
      node.parentElement?.classList.toggle('lit', this.spotlit.has(run.clue));
    }

    for (let cell = 0; cell < this.cells.length; cell++) {
      if (game.isClue(cell)) continue;
      const across = game.acrossRun(cell);
      const down = game.downRun(cell);
      const settled = (!across || done.get(across) === true) && (!down || done.get(down) === true);
      this.cells[cell].classList.toggle('settled', settled);
    }
  }
}

function clueLabel(across: number | undefined, down: number | undefined, row: number, column: number): string {
  const parts: string[] = [];
  if (across) parts.push(`${across} across`);
  if (down) parts.push(`${down} down`);
  return parts.length === 0
    ? `row ${row}, column ${column}, blank`
    : `row ${row}, column ${column}, clue ${parts.join(' and ')}`;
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
