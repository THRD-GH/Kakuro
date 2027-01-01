import { Solver, TECHNIQUE_NAMES, nextHint, stepMark } from '../core/solver.ts';
import type { Step } from '../core/solver.ts';
import { displayPuzzleId } from '../core/types.ts';
import type { Puzzle, PuzzleId } from '../core/types.ts';
import { Game } from '../game/state.ts';
import type { SavedGame, Settings } from '../game/storage.ts';
import {
  MAX_SAVES,
  dropSave,
  loadSaveFor,
  puzzleLink,
  putSave,
  recordFinish,
  recordStart,
  saveClock,
  saveSettings,
} from '../game/storage.ts';
import type { AppContext, FinishedBoard } from './app-context.ts';
import { fireworks } from '../kit/fireworks.ts';
import {
  backIcon,
  checkIcon,
  eraseIcon,
  hintIcon,
  marksIcon,
  moreIcon,
  pauseIcon,
  playIcon,
  redoIcon,
  undoIcon,
} from '../kit/icons.ts';
import { tableIcon, unzoomIcon, zoomIcon } from './icons.ts';
import { BELTS } from './belt.ts';
import { Board } from './board.ts';
import { CombosBar, dodgeSide, fillCandidates } from './combos.ts';
import type { StripSide } from './combos.ts';
import { clear, el, formatTime } from '../kit/dom.ts';
import { clearerEnd, placeOverBoard, roomBeside } from './hint-place.ts';
import type { Box } from '../kit/keep-clear.ts';
import type { DigitTap } from './keys.ts';
import { tapsToTakeBack } from './keys.ts';
import { closeTopOverlay } from '../kit/panels.ts';
import { digitKey } from '../kit/keys.ts';
import { bindTap } from '../kit/taps.ts';
import { bindPan, holdLight } from './touch.ts';
import { confirmPanel, openOverlay, toast } from './overlay.ts';
import { themeToggle } from '../kit/theme.ts';
import { sayRemoved } from '../kit/unfinished.ts';
import { many, word } from '../kit/words.ts';
import { opensZoomed } from './zoom-fit.ts';

/**
 * How long after the finishing press the Solved panel arrives. Longer than
 * the double-tap window, so no press can still belong to the gesture that
 * finished the puzzle by the time there is a button under it to land on.
 */
const WIN_PANEL_DELAY_MS = 480;

/** A setting that makes a key want a hold rather than a tap. */
type HoldSetting = Extract<keyof Settings, `${string}NeedsHold`>;

/**
 * Two presses of the same digit this close together are one gesture, on the
 * keypad or on the keyboard. The kit counts a double tap by the same window,
 * so the two cannot drift apart.
 */
const DOUBLE_MS = 400;

/**
 * Which boards the player has zoomed in or out of by hand, for as long as the
 * app is open. Theirs beats ours: pressing the key on a board and coming back
 * to it to find it ignored is the game arguing with them. Not stored, because
 * it is an answer to this screen and this window rather than a setting.
 */
const zoomChoice = new Map<number, boolean>();

export class PlayScreen {
  readonly node: HTMLElement;

  private app: AppContext;
  private game: Game;
  private board: Board;
  private combos: CombosBar;

  private clock: HTMLElement;
  private claim!: HTMLElement;
  private undoButton: HTMLButtonElement;
  private redoButton: HTMLButtonElement;
  private hintNote: HTMLElement;

  /** Read out, never seen. See where it is made. */
  private hintSay: HTMLElement;

  private zoomed = false;
  /** Panning a zoomed board slides the cell being played under the table; the table gets out of its way. */
  private paneScrollQueued = false;
  private readonly onPaneScroll = (): void => {
    if (this.paneScrollQueued) return;
    this.paneScrollQueued = true;
    requestAnimationFrame(() => {
      this.paneScrollQueued = false;
      this.dodgeCombos();
    });
  };
  /**
   * Which end of the board the player has parked the table at, and the drag
   * that puts it there.
   *
   * The handle is a clue badge rather than the whole panel: the panel scrolls
   * when a clue has more combinations than fit across it, and a drag that
   * fought that scroll would be a poor thing to use. A badge does nothing else.
   */
  private combosSide: StripSide = 'bottom';
  private dragFrom: number | null = null;
  /*
   * A press on the strip used to be given up as soon as the finger had moved
   * 10px, because the combinations lie on a board that is dragged and the
   * strip floats over it. That is less than a hurried finger slides, and it
   * threw away half of the taps on the table. The chips are `quick` now:
   * nothing is panned from one, and what a finger does beyond a tap `bindTap`
   * judges itself. All that is left here is the drag by the clue badge, which
   * is no chip and takes no press away.
   */
  private readonly onCombosDown = (e: PointerEvent): void => {
    const on = e.target as HTMLElement | null;
    if (!on?.closest('.combos-clue')) return;
    const overlays = this.node.querySelector<HTMLElement>('.board-overlays');
    const bar = this.node.querySelector<HTMLElement>('.combos-wrap');
    // In the column beside the board there is nowhere to drag it to.
    if (!overlays || !bar || !overlays.contains(bar)) return;
    this.dragFrom = e.clientY;
    // Captured, so the drag carries on once the finger leaves the badge. A
    // pointer that has already gone cannot be captured, and that is no reason
    // to drop the drag: it goes by clientY, not by the capture.
    try {
      bar.setPointerCapture(e.pointerId);
    } catch {
      // Nothing to do about it.
    }
  };
  private readonly onCombosMove = (e: PointerEvent): void => {
    if (this.dragFrom === null) return;
    // A little slop first, so resting a finger on a badge is not a drag.
    if (Math.abs(e.clientY - this.dragFrom) < 8) return;
    const area = this.node.querySelector<HTMLElement>('.board-area');
    const pane = this.node.querySelector<HTMLElement>('.board-wrap');
    if (!area || !pane) return;
    const view = pane.getBoundingClientRect();
    // Two resting places, and the finger picks one by the half it is in.
    const side: StripSide = e.clientY < (view.top + view.bottom) / 2 ? 'top' : 'bottom';
    if (side === this.combosSide) return;
    this.combosSide = side;
    /*
     * Straight there, without consulting the dodge: a table that answered back
     * mid-drag would read as broken. The rule takes over at the next selection
     * and will lift it off the run then if this end is in the way.
     */
    area.classList.toggle('combos-high', side === 'top');
  };
  private readonly onCombosUp = (): void => {
    this.dragFrom = null;
  };
  /** The last digit typed on a keyboard, to tell a double press from two presses. */
  private lastDigitKey: { digit: number; cell: number; at: number } | null = null;
  /** The last few taps on the cell, to take a double tap's or double press's own two back. */
  private recentTaps: DigitTap[] = [];
  /**
   * The layouts that put the controls beside the board, matching the
   * stylesheet's two queries: a wide screen, or a phone on its side. In both,
   * the combination strip belongs in the column under the controls rather than
   * floating over a board with no height to spare.
   */
  private wide = window.matchMedia(
    '(min-width: 46rem) and (min-height: 34rem), (orientation: landscape) and (max-height: 560px)',
  );
  private zoomButton!: HTMLButtonElement;
  private pauseButton!: HTMLButtonElement;
  private tableButton!: HTMLButtonElement;
  /** The keys that can want a hold: the setting that says so, and what the title has to add to the name. */
  private guarded: { button: HTMLButtonElement; setting: HoldSetting; what: string }[] = [];
  private paused = false;
  /**
   * Deductions Hint has already made, so that it never makes the same one
   * twice on one puzzle.
   *
   * Most kakuro deductions rule digits out rather than write one in, and a
   * player with no pencil marks has nothing to apply them to. Hint used to
   * walk forward through them to reach the digit that follows, and then start
   * the same walk again for the next digit: on the Huge board a digit cost 35
   * presses, and 183 of 200 of those walks opened with the sentence the one
   * before it had opened with. Remembering what has been said leaves each
   * press with something new on it.
   *
   * `offered` is the same for the digits themselves, and only until the board
   * moves: a digit named and not written in is still the easiest thing to do,
   * so it is said again the next time the position has changed.
   */
  private said = new Set<string>();
  private offered = new Set<string>();
  /** Whether a line of reasoning is open, which is what one hint counts as. */
  private hintOpen = false;
  /**
   * The cells the open note is about: the ones it tints, and the one whose
   * digit it offers to write. These are what it has to keep clear of, and an
   * empty list is how the rest of the screen knows no hint is open.
   */
  private spots: number[] = [];
  private barWatch: ResizeObserver | null = null;
  private ticker: number | null = null;
  private saveTimer: number | null = null;
  /**
   * Whether anything has changed here since this copy last read or wrote the
   * stored game. Two copies of one puzzle can be open at once, so a copy with
   * nothing of its own to say must not write its board over a newer one.
   */
  private unsaved = false;
  /** The stamp on the stored game this copy last read or wrote, to know its own hand. */
  private readAt: number | null = null;
  private finished = false;
  /**
   * Whether this screen is a finished board put back up to be looked at,
   * rather than a puzzle being played. Nothing is recorded for it, and the
   * screen is not held awake over it.
   */
  private lookingBack = false;
  /** The wait between the last digit and the Solved panel. */
  private winTimer: number | null = null;
  /** Stops a fireworks show still running when the screen goes. */
  private stopFireworks: (() => void) | null = null;

  /**
   * `settled` is the board as it was when it was solved, and handing one over
   * is how the app asks for a finished board to be looked at again rather than
   * for a puzzle to be played.
   */
  constructor(
    app: AppContext,
    id: PuzzleId,
    puzzle: Puzzle,
    save: SavedGame | null,
    settled: FinishedBoard | null = null,
  ) {
    this.app = app;
    this.game = new Game(id, puzzle, save);
    this.lookingBack = settled !== null;
    // A board being looked at again was counted when it was solved. Starting
    // it again here would file a fresh attempt at a puzzle already finished.
    if (settled === null) app.history = recordStart(id);
    this.readAt = save?.savedAt ?? null;

    this.board = new Board(this.game, app.settings, (cell) => this.select(cell));
    this.combos = new CombosBar(this.game, (run, mask) => {
      if (this.finished) return;
      this.game.pencilInto(run.cells, mask);
      this.afterEdit();
    });

    this.clock = el('button', { class: 'clock', type: 'button', 'aria-label': 'Time' });
    this.clock.addEventListener('click', () => {
      this.clock.classList.toggle('hidden-time');
      this.tick();
    });

    this.hintNote = el('div', { class: 'hint-note' });
    /*
     * The words go to a reader from here, not from the note.
     *
     * A live region has to be in the page, and in the accessibility tree,
     * before its words change, or there is nothing there to notice the
     * change. The note is neither: it is `display: none` until it has
     * something to say, and it moves between two homes. This sits in the play
     * screen from the start, is never moved and is never hidden, and takes
     * the same words.
     */
    this.hintSay = el('div', { class: 'hint-say', role: 'status', 'aria-live': 'polite' });

    this.undoButton = el('button', {
      class: 'key edit glyph',
      type: 'button',
      'aria-label': 'Undo',
      title: 'Undo',
    });
    this.undoButton.append(undoIcon());
    this.redoButton = el('button', {
      class: 'key edit glyph',
      type: 'button',
      'aria-label': 'Redo',
      title: 'Redo',
    });
    this.redoButton.append(redoIcon());

    this.node = el(
      'div',
      { class: 'play' },
      this.topBar(id, puzzle),
      /*
       * The table and the hint both float over the board rather than taking a
       * slice of the screen for themselves. In the column they pushed: opening
       * a hint on a short screen shrank the grid from 354px to 262px under the
       * player's hands, which is no way to read a board.
       */
      el(
        'div',
        { class: 'board-area' },
        el('div', { class: 'board-wrap' }, this.board.node),
        el('div', { class: 'board-overlays' }, el('div', { class: 'combos-wrap folded' }, this.combos.node)),
        /*
         * Beside the table rather than in its stack. The two used to sit in
         * one column pinned to the same end of the board, which put the note
         * wherever the table happened to be: a hint about the last rows was
         * read over the very cells it was naming. `placeHint` gives it its own
         * end, and the column beside the board when there is one.
         */
        this.hintNote,
      ),
      /*
       * Beside the board on a wide screen this column holds the table as well
       * as the controls; on a phone it is `display: contents` and the controls
       * are a child of `.play` exactly as before.
       */
      el('div', { class: 'side' }, this.controls()),
      this.hintSay,
    );

    /*
     * Big boards start zoomed on a narrow screen. Fitted to a phone, a 20x20
     * gives each cell about eighteen pixels: the answers are still readable but
     * a two-figure clue in half of that is not, and it is below the size a
     * thumb can hit. On anything wider there is room to show the whole board.
     */
    const pane = this.node.querySelector<HTMLElement>('.board-wrap');
    if (pane) {
      bindPan(pane);
      pane.addEventListener('scroll', this.onPaneScroll, { passive: true });
    }

    /*
     * The table grows and shrinks with what it has to say, and how tall it is
     * decides where it can sit, so a ResizeObserver puts it back in its place
     * whenever it changes size. It moves; the board does not.
     */
    const area = this.node.querySelector<HTMLElement>('.board-area');
    const bar = this.node.querySelector<HTMLElement>('.combos-wrap');
    if (area && bar && typeof ResizeObserver !== 'undefined') {
      this.barWatch = new ResizeObserver(() => this.dodgeCombos());
      this.barWatch.observe(bar);
    }
    if (bar) {
      // On the tree, so they go when it goes, like every button on it.
      bar.addEventListener('pointerdown', this.onCombosDown);
      bar.addEventListener('pointermove', this.onCombosMove);
      bar.addEventListener('pointerup', this.onCombosUp);
      bar.addEventListener('pointercancel', this.onCombosUp);
    }

    this.placeCombos();
    /*
     * `resize` as well as the media query's own `change`. The query is the
     * honest signal and fires on a rotation, but it did not fire at all under
     * a viewport resized out from under the page, which left the table parked
     * in a column that no longer existed — below the keypad, in the flow,
     * taking a fifth of a phone screen. `placeCombos` is a parent check, so
     * calling it twice costs nothing.
     */
    this.wide.addEventListener('change', this.replace);
    window.addEventListener('resize', this.replace);
    this.applyCombosSetting();
    // The player's own answer for this board if they have given one; the
    // measured one otherwise, once there is a cell on the screen to measure.
    this.setZoom(zoomChoice.get(puzzle.size) ?? (puzzle.size >= 16 && window.innerWidth < 520), false);
    this.tick();
    this.ticker = window.setInterval(() => this.tick(), 500);
    if (settled !== null) {
      this.settle(settled);
      return;
    }
    if (this.game.complete) {
      this.win();
      return;
    }
    const empty = this.firstEmpty();
    /*
     * Going to the first empty cell is what paints the board on the way in, and
     * a grid that is full but not right has none to go to. Everything written
     * into it then sat in the game with none of it on the screen: a player who
     * filled the last cell with the wrong digit and came back to the puzzle
     * later found an empty grid with their clock running on it, and a tap on
     * any cell brought the lot back.
     */
    if (empty < 0) this.board.paint();
    else this.select(empty);
    this.game.start();
  }

  /**
   * The table has two homes and the layout decides which.
   *
   * Over the foot of the board on a phone, where there is nowhere else for it
   * to go. Beside the board on a wide screen, under the controls: floating, it
   * sat at the bottom of a board area much taller than the board and ended up
   * stranded halfway down the window, with the whole of the second column
   * empty above it. Read against the grid it belongs next to the grid.
   */
  private replace = (): void => this.placeCombos();

  private placeCombos(): void {
    const bar = this.node.querySelector<HTMLElement>('.combos-wrap');
    const side = this.node.querySelector<HTMLElement>('.side');
    const overlays = this.node.querySelector<HTMLElement>('.board-overlays');
    if (!bar || !side || !overlays) return;
    const home = this.wide.matches ? side : overlays;
    if (bar.parentElement !== home) home.append(bar);
    this.dodgeCombos();
  }

  /**
   * Keep the table off the cell being played, by moving the table.
   *
   * Under the board it covered the last rows of a big one, and on a board that
   * already fits its pane there was nothing to scroll: those rows simply could
   * not be played. Everything about where it goes is in `dodgeSide`; this
   * measures what that needs and hangs the answer on the board area, where the
   * stylesheet reads it.
   */
  private dodgeCombos(): void {
    const area = this.node.querySelector<HTMLElement>('.board-area');
    const pane = this.node.querySelector<HTMLElement>('.board-wrap');
    const overlays = this.node.querySelector<HTMLElement>('.board-overlays');
    const bar = this.node.querySelector<HTMLElement>('.combos-wrap');
    if (!area || !pane || !overlays || !bar) return;
    // A box that has changed size holds a different amount of what is in it.
    this.combos.fitScroll();
    /*
     * A finished board keeps the place it was played in. The solve folds the
     * table away, and letting the dodge see that would hand the strip it stood
     * in back to the board, sliding the whole grid down to the middle of the
     * window as the box opened. So the board area is left exactly as the last
     * move left it and the strip the table had stays reserved and empty: a
     * board, and a large one above all, stays where it was played.
     */
    if (this.finished) {
      this.placeHint();
      return;
    }
    // Beside the board, in the column, there is nothing to dodge.
    if (!overlays.contains(bar)) {
      area.classList.remove('combos-high', 'combos-over');
      this.placeHint();
      return;
    }
    const selected = this.board.selection;
    let side: StripSide = area.classList.contains('combos-high') ? 'top' : 'bottom';
    if (selected >= 0) {
      const view = pane.getBoundingClientRect();
      const strip = bar.getBoundingClientRect();
      // How far off the edge the stylesheet holds it: measured, not repeated here.
      const inset = area.classList.contains('combos-high')
        ? strip.top - view.top
        : view.bottom - strip.bottom;
      const cell = this.board.rectFor(selected);
      const rows = this.game.puzzle.size;
      side = dodgeSide(
        this.combosSide,
        { row: Math.floor(selected / rows), rows },
        cell === null
          ? undefined
          : { view, cell, stripHeight: bar.offsetHeight, inset: Math.max(0, Math.round(inset)) },
      );
    }
    /*
     * And then the hint, if one is open. The row rule and the cell being played
     * are the dodge's business and stay with it; the cells a hint names are
     * this, and they only ever overrule the dodge when the other end is
     * plainly better for them.
     */
    const spots = this.spotRects();
    if (spots.length > 0) {
      side = clearerEnd(side, spots, this.overlayRoom(area, overlays), bar.offsetHeight);
    }
    area.classList.toggle('combos-high', side === 'top');
    // Folded, it asks nothing of the board and the grid centres as it always did.
    area.classList.toggle('combos-over', bar.offsetHeight > 0);
    this.placeHint();
  }

  /** Which end the table is standing at over the board, or null when it is not over it. */
  private stripInPlace(): StripSide | null {
    const area = this.node.querySelector<HTMLElement>('.board-area');
    if (!area?.classList.contains('combos-over')) return null;
    return area.classList.contains('combos-high') ? 'top' : 'bottom';
  }

  /**
   * Put the board back at the end of its pane it was played at.
   *
   * The dodge leaves a finished board exactly where the last move left it, so
   * the grid does not slide as the box opens. A board built again has no such
   * history to leave alone: with the table folded from the start it would
   * centre itself, 121px down the pane from where it was left on a 9x9, and
   * further on a big one. So the strip the table stood in is reserved again.
   * Only where the table would still be over the board: a phone turned on its
   * side since puts it in the column beside it, where it asks nothing of the
   * board at all.
   */
  private standBoard(strip: StripSide | null): void {
    const area = this.node.querySelector<HTMLElement>('.board-area');
    const overlays = this.node.querySelector<HTMLElement>('.board-overlays');
    const bar = this.node.querySelector<HTMLElement>('.combos-wrap');
    if (!area) return;
    const over = strip !== null && overlays !== null && bar !== null && overlays.contains(bar);
    area.classList.toggle('combos-over', over);
    area.classList.toggle('combos-high', over && strip === 'top');
  }

  /** Where the cells an open hint is about are sitting, in window coordinates. */
  private spotRects(): DOMRect[] {
    const rects: DOMRect[] = [];
    for (const cell of this.spots) {
      const rect = this.board.rectFor(cell);
      if (rect) rects.push(rect);
    }
    return rects;
  }

  /**
   * The part of the board's window the table and the note stand in: the board
   * area, inside the same edge the stylesheet holds the table off by. Not the
   * grid, because a board that does not fill its window leaves room above or
   * below it that belongs to no cell at all.
   */
  private overlayRoom(area: HTMLElement, overlays: HTMLElement): Box {
    const box = area.getBoundingClientRect();
    const inset = parseFloat(getComputedStyle(overlays).left) || 0;
    return {
      left: box.left + inset,
      top: box.top + inset,
      right: box.right - inset,
      bottom: box.bottom - inset,
    };
  }

  /** Called once the play tree is in the document, so the selected cell can take focus. */
  attached(): void {
    this.fitZoom();
    this.placeCombos();
    if (this.finished) return;
    if (this.board.selection >= 0) this.board.select(this.board.selection);
    this.undoButton.disabled = !this.game.canUndo;
    this.redoButton.disabled = !this.game.canRedo;
  }

  /**
   * Zoom a big board whose cells have come out too small to read, unless the
   * player has already said what they want for this board. Here rather than
   * in the constructor because it takes a measurement, and nothing can be
   * measured until the screen is on the page. It runs before the first paint,
   * so there is nothing to see of the change. The rule itself is in
   * `zoom-fit.ts`, where it can be read and tested on its own.
   */
  private fitZoom(): void {
    if (this.zoomed || zoomChoice.has(this.game.puzzle.size)) return;
    const cell = this.board.rectFor(this.game.puzzle.size + 1);
    if (!cell || !opensZoomed(this.game.puzzle.size, cell.width)) return;
    this.setZoom(true, false);
  }

  // -------------------------------------------------------------- furniture

  private topBar(id: PuzzleId, puzzle: Puzzle): HTMLElement {
    const back = el('button', { class: 'icon-button', type: 'button', 'aria-label': 'Back to the menu', title: 'Back to the menu' });
    back.append(backIcon());
    back.addEventListener('click', () => this.leave());

    const menu = el('button', { class: 'icon-button', type: 'button', 'aria-label': 'Puzzle menu', title: 'Puzzle menu' });
    menu.append(moreIcon());
    menu.addEventListener('click', () => this.openGameMenu());

    const stars = `${'★'.repeat(puzzle.difficulty)}${'☆'.repeat(6 - puzzle.difficulty)}`;
    this.claim = el('span', {
      class: 'play-claim',
      text: `${stars} · ${puzzle.size}×${puzzle.size}`,
    });

    /*
     * The moon sits between the clock and the menu, so the two buttons that
     * open nothing are together at the end of the bar and the ⋯ keeps the
     * corner it has always had. It is the only control this bar has gained
     * since it was drawn, and it is here because the light in the room changes
     * mid-puzzle: through Settings that is four taps and a panel over the
     * board, and the board is the thing you wanted to see in the new colours.
     */
    return el(
      'header',
      { class: 'play-bar' },
      back,
      el('div', { class: 'play-id' }, el('b', { text: displayPuzzleId(id) }), this.claim),
      this.clock,
      themeToggle(() => this.app.settings, (theme) => this.app.setTheme(theme)),
      menu,
    );
  }

  /*
   * Two three-by-threes: the nine digits, and the nine tools beside them,
   * drawn rather than named.
   *
   * The sudoku family's arrangement — a pad, six labelled buttons two abreast
   * beside it and a Clear bar across the foot of both — read well and ran to
   * four rows: 193px, nearly a third of a phone. On a phone a kakuro board is
   * limited by height, so all of it came off the board. Three rows are 142px.
   * Two matching blocks were tried once before and read badly, because their
   * words had to shrink to twelve pixels to fit; drawn, a tool needs no more
   * room than a digit. The four colours still say which group a key is in.
   */
  private controls(): HTMLElement {
    /*
     * The nine digits are one control and not nine, as in killer-sudoku. Bound
     * one by one, a thumb left resting on a digit was a press of its own: it
     * sat there until the hold went off and forced that digit into whatever
     * cell the other hand had reached by then.
     */
    const pad = el('div', { class: 'keypad' });
    for (let digit = 1; digit <= 9; digit++) {
      pad.append(
        el('button', { class: 'key digit', type: 'button', 'data-digit': String(digit), text: String(digit) }),
      );
    }
    const digitKey = (node: Element): HTMLElement | null => node.closest<HTMLElement>('[data-digit]');
    const padLight = holdLight(pad, digitKey);
    /*
     * Tap toggles the digit in the cell's set; hold — or double-tap — forces
     * it in as the answer and tidies the marks in both runs. There is no mode
     * to be in and so no mode to be caught out by.
     *
     * `quick` is for how the pad is used in a hurry, and both halves of it are
     * needed here. A finger that slides 8px as it lifts was a scroll to the
     * browser, which took the press away and left the key doing nothing; and a
     * digit entered as the finger lifts went into whatever cell the other thumb
     * had picked by then, which with two thumbs is the next one. Both were
     * measured on the live build, in all four games.
     */
    bindTap(
      pad,
      {
        onTap: (digit) => this.tap(digit),
        onLong: (digit) => {
          padLight();
          this.force(digit);
        },
        onDouble: (digit) => this.doubleDigit(digit),
        quick: true,
      },
      (node) => Number(digitKey(node)?.dataset.digit ?? -1),
    );

    /*
     * A drawn tool still says what it is — to a screen reader through its
     * label, and to a pointer through its title, which `titleKeys` has more to
     * say in.
     */
    const tool = (group: string, name: string, drawing: SVGSVGElement): HTMLButtonElement => {
      const button = el('button', { class: `key ${group}`, type: 'button', 'aria-label': name, title: name });
      button.append(drawing);
      return button;
    };

    /*
     * A guarded tool goes off on a hold and on nothing else — not on a
     * double-tap either, though bindTap counts one as a hold. Digits are
     * double-tapped all the time now that it forces an answer, and a double-tap
     * that lands on a tool instead is exactly the accident a guard is for.
     *
     * A tap still gets an answer: a toast saying the key wants a long press.
     * Ignored in silence, a guarded key looked as if it was broken.
     *
     * Whether it is guarded is asked at each press, as in killer-sudoku. It was
     * settled once, as the puzzle opened, so a switch turned in Settings with a
     * puzzle open behind it did nothing to the keys until the next one.
     *
     * `quick` is for the keys that are pressed between digits — Clear, Undo and
     * Redo — whether they want a hold or not, since a hurried finger slides off
     * them as it does off a digit. The aid keys beside them are left as they
     * are: `quick` tells the browser that nothing scrolls from the key, and in a
     * window too low for the page the player still has to be able to pull it
     * somewhere.
     */
    const guard = (
      button: HTMLButtonElement,
      setting: HoldSetting,
      action: () => void,
      { quick = false, what = '' } = {},
    ): void => {
      /*
       * Nothing a guarded tool does belongs in a pause: Marks, Clear, Undo and
       * Redo would be editing a board nobody can see, and Check and Hint would
       * be answering questions about it — for the price of a stopped clock.
       * The session tools are left alone, since zooming a blurred grid or
       * folding a hidden table gives nothing away.
       */
      const play = (): void => {
        if (!this.paused) action();
      };
      const needsHold = (): boolean => this.app.settings[setting];
      const name = button.getAttribute('aria-label') ?? 'this key';
      // The light says that a hold is under way, so a key that wants none has none.
      const light = holdLight(button, () => (needsHold() ? button : null));
      bindTap(button, {
        onLong: () => {
          light();
          play();
        },
        // Undo and Redo are greyed out with nothing to take back, and a nudge
        // to hold a key that could do nothing anyway would only be noise. The
        // light goes out with the hold, which another thumb coming down ends.
        onTap: () => {
          light();
          if (!needsHold()) play();
          else if (!button.disabled) toast(`Hold ${name} to use it.`);
        },
        doubleTap: false,
        quick,
      });
      this.guarded.push({ button, setting, what });
    };

    /*
     * The slot the Notes button used to hold. Nothing has to switch modes any
     * more, so it went to the one writing job the keypad could not do: filling
     * every cell's marks with what the clues still allow, which is where a lot
     * of players start a hard grid. It wants a hold by default, because a stray
     * tap on it pencilled marks into the whole board.
     */
    const marks = tool('aid', 'Marks', marksIcon());
    guard(marks, 'marksNeedsHold', () => this.fillMarks(), { what: 'pencil in what is possible in every cell' });

    const erase = tool('edit', 'Clear', eraseIcon());
    guard(erase, 'clearNeedsHold', () => this.eraseCell(), { quick: true });

    const check = tool('aid', 'Check', checkIcon());
    guard(check, 'checkNeedsHold', () => this.check());

    const hint = tool('aid', 'Hint', hintIcon());
    guard(hint, 'hintNeedsHold', () => this.hint());

    // One setting for both, as killer-sudoku has it: a stray Redo unpicks a move as surely as a stray Undo.
    guard(this.undoButton, 'undoNeedsHold', () => this.undo(), { quick: true });
    guard(this.redoButton, 'undoNeedsHold', () => this.redo(), { quick: true });
    this.titleKeys();

    this.tableButton = tool('session', 'Table', tableIcon());
    this.tableButton.setAttribute('aria-pressed', 'false');
    /*
     * Quick, like the chips it shows and hides: it is pressed in the same
     * hurry, between digits, and a finger that slides as it lifts sends no
     * click at all — which is why this is a tap and no longer a click.
     */
    bindTap(this.tableButton, {
      onTap: () => {
        // Like Check, Hint and pause, it does nothing once the puzzle is solved.
        // Without this the press would flip the stored setting with nothing to
        // show for it, and the next puzzle would open without its table.
        if (this.finished) return;
        this.app.settings.showCombos = !this.app.settings.showCombos;
        saveSettings(this.app.settings);
        this.applyCombosSetting();
      },
      quick: true,
    });

    this.zoomButton = el('button', {
      class: 'key session glyph',
      type: 'button',
      'aria-pressed': 'false',
      'aria-label': 'Zoom',
      title: 'Zoom',
    });
    this.zoomButton.append(zoomIcon());
    this.zoomButton.addEventListener('click', () => this.setZoom(!this.zoomed));

    this.pauseButton = el('button', {
      class: 'key session glyph',
      type: 'button',
      'aria-pressed': 'false',
      'aria-label': 'Pause',
      title: 'Pause',
    });
    this.pauseButton.append(pauseIcon());
    this.pauseButton.addEventListener('click', () => this.setPaused(!this.paused));

    return el(
      'div',
      { class: 'controls' },
      pad,
      /*
       * Row by row: the table, Marks and Check along the top; zoom, Hint and
       * pause through the middle; undo, redo and Clear along the bottom — the
       * three edit keys together at the foot of the block.
       */
      el(
        'div',
        { class: 'tools' },
        this.tableButton,
        marks,
        check,
        this.zoomButton,
        hint,
        this.pauseButton,
        this.undoButton,
        this.redoButton,
        erase,
      ),
    );
  }

  /** A title says when its key wants holding rather than tapping, since nothing on the drawing can. */
  private titleKeys(): void {
    for (const { button, setting, what } of this.guarded) {
      const name = button.getAttribute('aria-label') ?? '';
      const label = this.app.settings[setting] ? `${name} (hold)` : name;
      button.title = what ? `${label}: ${what}` : label;
    }
  }

  private applyCombosSetting(): void {
    // Never over a finished board, whatever the setting says: see `win`.
    const open = this.app.settings.showCombos && !this.finished;
    const bar = this.node.querySelector<HTMLElement>('.combos-wrap');
    bar?.classList.toggle('folded', !open);
    this.dodgeCombos();
    this.tableButton?.setAttribute('aria-pressed', String(open));
    this.tableButton?.classList.toggle('on', open);
  }

  /**
   * Pause hides the board and stops the clock. Both halves matter: a clock
   * that keeps running while you answer the door makes the time meaningless,
   * and a board still on screen makes stopping the clock a way to study it for
   * free.
   *
   * The blur was only ever on the grid, though, and the grid is not the only
   * thing on screen that talks about the puzzle: the table went on listing
   * every combination left in the run, a hint went on naming the next
   * deduction, and both read perfectly through a paused board. The class goes
   * on the screen as well as the board area, since beside a wide board the
   * table is in the column and not over the grid at all.
   */
  private setPaused(on: boolean): void {
    if (this.finished) return;
    this.paused = on;
    this.pauseButton.setAttribute('aria-pressed', String(on));
    this.pauseButton.classList.toggle('on', on);
    clear(this.pauseButton);
    this.pauseButton.append(on ? playIcon() : pauseIcon());
    this.pauseButton.setAttribute('aria-label', on ? 'Resume' : 'Pause');
    this.node.querySelector('.board-area')?.classList.toggle('paused', on);
    this.node.classList.toggle('paused', on);
    if (on) this.game.pause();
    else this.game.start();
    /*
     * Pause is for stepping away from the puzzle, so the screen need not be
     * held awake over it. It used to be: a game paused and left on the table
     * kept the phone lit until the battery was gone.
     */
    this.app.applyWakeLock();
    this.tick();
  }

  private setZoom(on: boolean, theirs = true): void {
    if (theirs) zoomChoice.set(this.game.puzzle.size, on);
    this.zoomed = on;
    this.zoomButton.setAttribute('aria-pressed', String(on));
    this.zoomButton.classList.toggle('on', on);
    // The arrows show what the next press does: pointing apart to zoom in,
    // turned inward once zoomed, to come back out.
    clear(this.zoomButton);
    this.zoomButton.append(on ? unzoomIcon() : zoomIcon());
    this.zoomButton.setAttribute('aria-label', on ? 'Zoom out' : 'Zoom in');
    this.zoomButton.title = on ? 'Zoom out' : 'Zoom in';
    this.node.querySelector('.board-wrap')?.classList.toggle('zoomed', on);
    if (this.board.selection >= 0) this.board.select(this.board.selection);
  }

  // ----------------------------------------------------------------- editing

  private firstEmpty(): number {
    const empty = this.game.emptyCells();
    return empty.length > 0 ? empty[0] : -1;
  }

  private select(cell: number): void {
    if (cell < 0) return;
    this.board.select(cell);
    this.combos.show(cell);
    this.dodgeCombos();
  }

  /** The cell a digit is going into, or -1 if there is nowhere to put one. */
  private target(): number {
    if (this.finished) return -1;
    const cell = this.board.selection;
    if (cell < 0 || this.game.isClue(cell)) return -1;
    return cell;
  }

  /** A plain tap: toggle the digit in the cell's set. */
  private tap(digit: number): void {
    if (this.paused) return;
    const cell = this.target();
    if (cell < 0) return;
    this.recentTaps.push({ digit, cell, at: performance.now() });
    // Only the last pair can be a double tap, and a puzzle runs to hundreds of taps.
    if (this.recentTaps.length > 4) this.recentTaps.shift();
    this.game.tapDigit(cell, digit, this.app.settings.allowSingleMark);
    this.afterEdit();
  }

  /**
   * Tapped twice: the digit is the answer.
   *
   * Both taps have already gone into the cell — the kit delivers a double tap
   * after the two taps it is made of, and the keyboard follows it — so they
   * come out again before the digit is forced in. Otherwise the toggling would
   * fight the force, and the gesture would stand in Undo as three moves rather
   * than the one it was.
   */
  private doubleDigit(digit: number): void {
    if (this.paused) return;
    const cell = this.target();
    if (cell < 0) return;
    const back = tapsToTakeBack(this.recentTaps, digit, cell, performance.now());
    // Its own two taps are not there to take back, so it was no gesture: leave
    // the tap the tap it was.
    if (back === 0) return;
    for (let i = 0; i < back; i++) this.game.undo();
    this.recentTaps.length = 0;
    this.force(digit);
  }

  /** Hold, double-tap or Shift+digit: this is the answer, and say so. */
  private force(digit: number): void {
    if (this.paused) return;
    const cell = this.target();
    if (cell < 0) return;
    this.game.forceDigit(cell, digit, this.app.settings.autoRemoveMarks);
    this.afterEdit();
  }

  private eraseCell(): void {
    if (this.finished) return;
    const cell = this.board.selection;
    if (cell < 0) return;
    this.game.erase(cell);
    this.afterEdit();
  }

  private undo(): void {
    if (this.finished) return;
    if (!this.game.undo()) return;
    this.afterEdit();
  }

  private redo(): void {
    if (this.finished) return;
    if (!this.game.redo()) return;
    this.afterEdit();
  }

  private afterEdit(): void {
    this.hintOpen = false;
    this.offered.clear();
    /*
     * A hint describes the board it was asked about. Writing a digit used to
     * clear it, but rubbing one out, undo and redo did not, so the note and
     * its lit cells could sit over a board they no longer described, and its
     * "Write the N in" still held the cell and digit worked out for the older
     * board. Every change comes through here, so the note goes with any of
     * them, and a fresh hint is one press away.
     */
    this.board.clearSpotlight();
    this.shutHintNote();
    this.board.paint();
    this.combos.refresh();
    this.dodgeCombos();
    this.undoButton.disabled = !this.game.canUndo;
    this.redoButton.disabled = !this.game.canRedo;
    this.queueSave();
    if (this.game.complete) this.win(true);
  }

  private move(dr: number, dc: number): void {
    const size = this.game.puzzle.size;
    let cell = this.board.selection;
    if (cell < 0) {
      this.select(this.firstEmpty());
      return;
    }
    let row = Math.floor(cell / size);
    let column = cell % size;
    for (let step = 0; step < size; step++) {
      row = (row + dr + size) % size;
      column = (column + dc + size) % size;
      cell = row * size + column;
      if (!this.game.isClue(cell)) {
        this.select(cell);
        return;
      }
    }
  }

  handleKey(e: KeyboardEvent): void {
    // Paused, every key here is either playing blind or asking the puzzle a
    // question while the clock is stopped. The pause button is on screen and
    // lit; this screen has no key of its own for it.
    if (this.paused) return;
    // A letter is the same key whatever Caps Lock is doing.
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

    /*
     * A key held with Ctrl, Alt or Cmd belongs to the browser, except undo and
     * redo, which are the same three in all four DanDoku games: Ctrl+Z,
     * Ctrl+Shift+Z and Ctrl+Y, with Cmd in place of Ctrl on a Mac. Z and Y on
     * their own still do both, as Help says.
     */
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if (e.altKey || !(e.ctrlKey || e.metaKey)) return;
      if (key === 'z' && !e.shiftKey) this.undo();
      else if (key === 'y' || (key === 'z' && e.shiftKey)) this.redo();
      else return;
      e.preventDefault();
      return;
    }

    /*
     * Whether Shift is held comes from the kit and not from the event: with Num
     * Lock on, Windows turns Shift and a digit on the number pad into an arrow
     * with Shift already let go, and the answer Help promises went in as a
     * pencil mark instead. With Num Lock off the arrow is an arrow, and the
     * number pad moves the picked cell, as it does in the other games.
     */
    const pressed = digitKey(e);
    if (pressed) {
      const { digit, shift } = pressed;
      e.preventDefault();
      // A key held down repeats itself; a repeat is not a second press, and
      // taking each one as a toggle made the digit flicker in and out.
      if (e.repeat) return;
      if (shift) {
        this.lastDigitKey = null;
        this.force(digit);
        return;
      }
      /*
       * A quick second press of the same digit on the same cell forces it in,
       * as a double tap on the keypad does — within the keypad's own window, so
       * the two cannot drift apart. The press is taken as a toggle first,
       * exactly as the second tap of a pair is on the keypad, and the pair is
       * then taken back together: however the gesture was made, it stands in
       * Undo as the one move it was.
       */
      const now = performance.now();
      const cell = this.board.selection;
      const last = this.lastDigitKey;
      if (last && last.digit === digit && last.cell === cell && now - last.at < DOUBLE_MS) {
        this.lastDigitKey = null;
        this.tap(digit);
        this.doubleDigit(digit);
        return;
      }
      this.lastDigitKey = { digit, cell, at: now };
      this.tap(digit);
      return;
    }

    // Anything pressed in between — a move, a rub-out, an undo — makes the
    // next press of a digit a fresh one.
    this.lastDigitKey = null;

    switch (key) {
      case 'ArrowUp':
        this.move(-1, 0);
        break;
      case 'ArrowDown':
        this.move(1, 0);
        break;
      case 'ArrowLeft':
        this.move(0, -1);
        break;
      case 'ArrowRight':
        this.move(0, 1);
        break;
      /*
       * Always, whatever Clear's guard is set to.
       *
       * That guard exists because a 44px button is easy to catch with a thumb
       * on the way to something else. A key press is neither easy to make by
       * accident nor ambiguous about which key it was, and rubbing a cell out
       * costs nothing and undoes. Held to the setting, `Delete` did not clear
       * the cell — and, worse, was swallowed doing nothing, because the guard
       * broke out of the switch and the keystroke was already claimed.
       *
       * Check and Hint keep their Shift: those two are counted against the
       * puzzle, so pressing one by accident takes something that cannot be
       * given back.
       */
      case 'Backspace':
      case 'Delete':
      case '0':
        this.eraseCell();
        break;
      case 'm':
        this.fillMarks();
        break;
      // Z takes a move back and Shift+Z puts it forward again, as in the
      // other three games, where Z held with Shift is the redo nearest to
      // hand. Y does the same thing on its own.
      case 'z':
        if (e.shiftKey) this.redo();
        else this.undo();
        break;
      case 'y':
        this.redo();
        break;
      // Held down, these two would spend a hint or a check on every repeat.
      case 'h':
        if (e.repeat) break;
        if (this.app.settings.hintNeedsHold && !e.shiftKey) {
          toast('Hint needs Shift+H.');
          break;
        }
        this.hint();
        break;
      case 'c':
        if (e.repeat) break;
        if (this.app.settings.checkNeedsHold && !e.shiftKey) {
          toast('Check needs Shift+C.');
          break;
        }
        this.check();
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  // ------------------------------------------------------------ check & hint

  private check(): void {
    if (this.finished) return;
    const wrong = this.game.wrongCells();
    this.game.checks++;
    if (wrong.length === 0) {
      const left = this.game.emptyCells().length;
      toast(left === 0 ? 'All correct.' : `Nothing wrong so far. ${many(left, 'cell')} to go.`);
      this.board.paint();
      this.queueSave();
      return;
    }

    for (const cell of wrong) this.game.flagged.add(cell);
    this.board.paint();
    this.queueSave();
    toast(`${many(wrong.length, 'wrong digit')} marked.`);
  }

  /**
   * The next deduction, named and explained — and only filled in if asked for.
   * A hint that just writes a digit teaches nothing; the point is to show
   * which clue was about to give something away.
   */
  private hint(): void {
    if (this.finished) return;
    const wrong = this.game.wrongCells();
    if (wrong.length > 0) {
      for (const cell of wrong) this.game.flagged.add(cell);
      this.board.spotlight(wrong);
      this.spots = wrong;
      this.showHintNote(
        'Something is wrong first',
        `There ${word(wrong.length, 'is a digit', `are ${many(wrong.length, 'digit')}`)} on the board that ` +
          `cannot be right. Take ${word(wrong.length, 'it', 'them')} out and the hint will follow.`,
      );
      this.game.hints++;
      this.queueSave();
      return;
    }

    /*
     * The next deduction this puzzle has not been given already.
     *
     * Most deductions in kakuro rule digits out rather than write one in, and
     * a hint that says "the 6 cannot go there" to a player with no pencil
     * marks on the board has nothing to apply. Walking forward reaches the
     * digit that follows from it, and that is still what this does — but the
     * walk used to start again from the top of the board for every digit, so
     * the first thing said after writing one in was the thing said first last
     * time. On the Huge board that cost 35 presses a digit, 183 walks in 200
     * of them opening with the sentence the one before it opened with.
     *
     * The solver is walked from the cheapest rule as always, and every step it
     * finds is applied inside it on the way past. So a step already said is
     * skipped rather than shown, at no cost and without breaking the chain:
     * the ones already said are how the board came to be worth another look.
     */
    const step = nextHint(
      this.game.puzzle,
      this.game.values,
      (mark) => this.said.has(mark) || this.offered.has(mark),
    );

    if (!step) {
      this.showHintNote(
        'Nothing to add',
        'Everything this board gives up has already been said. Write one of them in, and there will be more.',
      );
      return;
    }

    // One line of reasoning is one hint, however many presses it took: the
    // count is there to say how much help a puzzle took, not to charge by the
    // tap.
    if (!this.hintOpen) {
      this.game.hints++;
      this.hintOpen = true;
    }
    /*
     * A digit named is remembered only until the board moves, since a digit
     * named and not written in is still the easiest thing to do and is worth
     * naming again once the position has changed. The reasoning that led to
     * it is remembered for as long as the puzzle is open.
     */
    (step.cell >= 0 ? this.offered : this.said).add(stepMark(step));

    const lit = step.cells.length > 0 ? step.cells : [step.cell];
    this.board.spotlight(lit);
    /*
     * The cell the digit is offered for counts as well, tinted or not: a note
     * standing on it hides the very cell its button is about to fill.
     */
    this.spots = step.cell >= 0 && !lit.includes(step.cell) ? [...lit, step.cell] : lit;
    this.showHintNote(TECHNIQUE_NAMES[step.technique], step.text, step);
    this.queueSave();
  }

  private showHintNote(title: string, text: string, step?: Step): void {
    clear(this.hintNote);
    const body = el(
      'div',
      { class: 'hint-body' },
      el('b', { text: title }),
      el('span', { text }),
    );
    this.hintNote.append(body);

    if (step && step.cell >= 0) {
      const apply = el('button', { class: 'hint-apply', type: 'button', text: `Write the ${step.digit} in` });
      apply.addEventListener('click', () => {
        this.select(step.cell);
        this.game.write(step.cell, step.digit, this.app.settings.autoRemoveMarks);
        this.board.clearSpotlight();
        this.shutHintNote();
        this.afterEdit();
      });
      this.hintNote.append(apply);
    } else if (step && step.removals.some(([cell, mask]) => this.game.marks[cell] & mask)) {
      const apply = el('button', { class: 'hint-apply', type: 'button', text: 'Rub those marks out' });
      apply.addEventListener('click', () => {
        this.game.rubOut(step.removals);
        this.board.clearSpotlight();
        this.shutHintNote();
        this.afterEdit();
      });
      this.hintNote.append(apply);
    }

    const dismiss = el('button', { class: 'hint-close', type: 'button', 'aria-label': 'Dismiss the hint' }, '×');
    dismiss.addEventListener('click', () => {
      this.board.clearSpotlight();
      this.shutHintNote();
      // With nothing named any more, the table goes back where the board asks.
      this.dodgeCombos();
    });
    this.hintNote.append(dismiss);
    this.hintSay.textContent = `${title}. ${text}`;
    /*
     * The dodge rather than the note alone: the table is at one end of the
     * same window and has the same duty to the cells the hint names, so it
     * gets its say first and the note is placed around wherever it settles.
     * `dodgeCombos` ends by placing the note, which is that order.
     */
    this.dodgeCombos();
  }

  /**
   * The note goes, and with it everything that was keeping clear of the cells
   * it named: the places it was given over the board are inline styles, and a
   * note that came back in the column wearing the last one would be pinned
   * halfway down it.
   */
  private shutHintNote(): void {
    clear(this.hintNote);
    this.hintSay.textContent = '';
    this.spots = [];
    this.hintNote.removeAttribute('style');
  }

  /**
   * Keep the note off the cells it is about, by moving the note.
   *
   * Beside the board, under the keys, it is off the grid altogether, and that
   * is where it goes whenever the column has the room: the board keeps every
   * pixel it had, which is the rule here, and nothing it names can be under
   * the note because the note is not over the board at all. Under the board
   * the only room is the board's own window, so it takes the end of it that
   * leaves the named cells clear, as the table does.
   *
   * Never over the keys. A hint is not a window that stops play: Hint again
   * walks another step down the same line of reasoning, so the second press
   * has to land on the same button as the first.
   */
  private placeHint(): void {
    const note = this.hintNote;
    const area = this.node.querySelector<HTMLElement>('.board-area');
    const side = this.node.querySelector<HTMLElement>('.side');
    const keys = this.node.querySelector<HTMLElement>('.controls');
    const bar = this.node.querySelector<HTMLElement>('.combos-wrap');
    const overlays = this.node.querySelector<HTMLElement>('.board-overlays');
    if (!area || !side || !keys || !bar || !overlays) return;

    const columnGap = parseFloat(getComputedStyle(side).rowGap) || 0;
    const spare = side.clientHeight - keys.offsetHeight - columnGap;
    const beside = this.wide.matches && roomBeside(side.clientHeight, keys.offsetHeight, columnGap);
    const home = beside ? side : area;
    /*
     * The home is settled whether the note has anything in it or not, and so
     * before its words go in: it is called when the play screen comes up and
     * whenever the layout changes, as well as for each hint. An empty note
     * costs nothing in either place, being `display: none`, and a note that
     * arrives somewhere new at the same moment as its words is a thing a
     * reader can miss.
     *
     * Under the keys and above the table, so no key moves when a hint opens.
     */
    if (note.parentElement !== home) home.insertBefore(note, beside && bar.parentElement === side ? bar : null);
    // The rest is about the shape of the words, so it waits for them.
    if (note.childElementCount === 0) return;
    if (beside) {
      /*
       * What is spare under the keys, and not a share of it. The note and the
       * table both sat in the column giving way at the same rate, which on a
       * phone held sideways left a note of two lines with its print cut off
       * and a table too short to show a row of chips: both useless at once.
       * The note takes what it asks for and the table gives it up, because the
       * table is a page of reference that scrolls and folds, and the note is
       * the thing the player has this second asked to read.
       */
      note.style.removeProperty('top');
      note.style.maxHeight = `${Math.max(0, Math.round(spare))}px`;
      return;
    }

    const box = area.getBoundingClientRect();
    const room = this.overlayRoom(area, overlays);

    // Its height with all of its text, at the width it is going to have.
    note.style.maxHeight = 'none';
    const natural = Math.ceil(note.getBoundingClientRect().height);

    const at = placeOverBoard(
      this.spotRects(),
      { left: room.left, right: room.right, height: natural },
      room,
      {
        at: area.classList.contains('combos-high') ? 'top' : 'bottom',
        height: overlays.contains(bar) ? bar.offsetHeight : 0,
      },
      parseFloat(getComputedStyle(overlays).rowGap) || 0,
    );
    note.style.top = `${Math.round(at.top - box.top)}px`;
    note.style.maxHeight = `${Math.round(at.height)}px`;
  }

  // ------------------------------------------------------------------ finish

  /**
   * `celebrate` is for the moment the last digit goes in. Opening a puzzle
   * that was already finished comes through here as well, and gets the panel
   * without the show.
   */
  /**
   * The board as it stands once it is finished: the clock stopped, nothing
   * more to be written into it, and the bar saying what it turned out to be.
   *
   * Nothing of the game is left on it. The hint note went with the move that
   * finished the puzzle; the table is folded away here, and the setting itself
   * is left alone, so the next puzzle opens with it back. What is left under
   * the box is the grid and its clock, which is what there is to look at.
   *
   * Winning does this and then says so. A board put back up to be looked at
   * again does this and no more: it was counted, timed and written down when
   * it was solved, and none of that happens to it twice.
   */
  private settle(board: Pick<FinishedBoard, 'claim' | 'strip'>): void {
    this.finished = true;
    this.game.pause();
    this.claim.textContent = board.claim;
    this.standBoard(board.strip);
    /*
     * Drawn here as well, because a board built again from what it was has
     * never been drawn: the grid is made empty and filled by painting it. The
     * winning board is painted already and takes no harm from a second coat.
     */
    this.board.paint();
    this.combos.refresh();
    this.undoButton.disabled = !this.game.canUndo;
    this.redoButton.disabled = !this.game.canRedo;
    this.applyCombosSetting();
  }

  private win(celebrate = false): void {
    if (this.finished) return;
    const ground = new Solver(this.game.puzzle).grind();
    const technique = ground.hardest ? TECHNIQUE_NAMES[ground.hardest] : 'Arithmetic alone';
    const claim = `${technique} · ${this.game.puzzle.size}×${this.game.puzzle.size}`;
    const strip = this.stripInPlace();
    this.settle({ claim, strip });
    const ms = this.game.time;

    this.app.history = recordFinish(this.game.id, ms, this.game.hints, this.game.checks);
    dropSave(this.game.id);
    if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.claim.setAttribute('aria-live', 'polite');

    /*
     * The board is kept, in memory, until another puzzle is on the screen. The
     * save has just gone, so without this every way off the board — the arrow,
     * Stats and back, a press on the box aimed at a digit — came back to an
     * empty grid with the clock running.
     */
    this.app.keepFinished({ save: this.game.toSave(), claim, strip });

    /*
     * Not under the finger. The last digit goes in on a press, and a panel
     * that opened on that same press would open beneath the finger that made
     * it, so the second half of a double-tap — which is how a digit is forced
     * in here — would land on whichever button had just arrived there. The
     * board is already finished and takes nothing more, so the wait costs the
     * player nothing, and the full grid gets a beat on screen before the
     * panel covers it.
     */
    if (!celebrate) {
      this.openWinPanel(ms, technique, false);
      return;
    }
    this.winTimer = window.setTimeout(() => {
      this.winTimer = null;
      if (!this.node.isConnected) return;
      this.openWinPanel(ms, technique, true);
    }, WIN_PANEL_DELAY_MS);
  }

  private openWinPanel(ms: number, technique: string, celebrate: boolean): void {
    const filed = this.game.id.level;
    const played = this.game.puzzle.difficulty;
    // Belts, as everywhere else in the game: the player chose a White belt,
    // not a level 1.
    const summary =
      filed === played
        ? `${BELTS[filed].name}. The hardest thing it asked for was ${technique.toLowerCase()}.`
        : `Opened as the ${BELTS[filed].name}, this grid played as the ${BELTS[played].name}. ` +
          `The hardest thing it asked for was ${technique.toLowerCase()}.`;

    const shown = openOverlay(
      el(
        'div',
        { class: 'won' },
        el('p', { class: 'won-time', text: formatTime(ms) }),
        el('p', { text: summary }),
        this.game.hints > 0 || this.game.checks > 0
          ? el('p', {
              class: 'won-aids',
              text: `${many(this.game.hints, 'hint')}, ${many(this.game.checks, 'check')}.`,
            })
          : null,
      ),
      {
        title: 'Solved',
        /*
         * Over the finished board rather than a dimmed one. Seeing what you
         * have just finished is the point of finishing it, and the fireworks
         * darken their own sky and clear it as they end, so the board arrives
         * with the last of the show. A tap beside the box, Escape or the back
         * gesture closes it; the second back leaves.
         */
        shadeClass: 'undimmed',
        // Nobody asked for it, so a tap beside it does not take it away unread.
        readFirst: true,
        // However it went, the reading is over and the sky can be put away.
        onClosed: () => {
          this.stopFireworks?.();
          this.stopFireworks = null;
        },
        actions: [
          { label: 'Menu', onClick: () => this.app.goMenu() },
          {
            label: 'Next puzzle',
            primary: true,
            onClick: () => this.app.playRandom(this.game.id.level, this.game.id.size),
          },
        ],
      },
    );

    // The show stands on the Solved panel: the dojo on its top edge, the
    // fireworks above it.
    if (celebrate) this.stopFireworks = fireworks({ above: shown });
  }

  private openGameMenu(): void {
    const body = el('div', { class: 'menu-list' });

    const item = (label: string, note: string, onClick: () => void): HTMLElement => {
      const button = el(
        'button',
        { class: 'menu-item', type: 'button' },
        el('b', { text: label }),
        el('span', { text: note }),
      );
      button.addEventListener('click', () => {
        closeTopOverlay();
        onClick();
      });
      return button;
    };

    body.append(
      item('Fill in all pencil marks', 'Every candidate the clues still allow', () => this.fillMarks()),
      item('Share this puzzle', 'A link that opens this exact grid', () => this.share()),
      item('Restart', 'Empty the grid and start again', () =>
        confirmPanel(
          'Restart this puzzle?',
          this.finished
            ? 'Everything written in goes, and the clock starts again from the beginning.'
            : 'Everything written in goes, and the clock keeps running.',
          'Restart',
          () => this.restartPuzzle(),
        ),
      ),
      item('Stats', 'Times, streaks and what is left, then back to this puzzle', () => this.app.goStats(this.game.id.level)),
      item('Settings', 'Theme, highlighting, guarded buttons', () => this.app.openSettings()),
      item('How to play', 'The rules and what the buttons do', () => this.app.openHelp()),
    );

    openOverlay(body, { title: 'This puzzle', actions: [{ label: 'Close' }] });
  }

  /**
   * Empty the grid and play the same puzzle again, whether it is half done or
   * solved. After a solve the puzzle was left finished: nothing was saved, the
   * clock stood still, and solving it again showed no panel. So a restart
   * after a solve puts the screen back to a puzzle being played, with the
   * clock from 00:00 and the claim back to the belt's stars, and the empty
   * board is written at once rather than on the save timer, so leaving
   * straight away shows the empty board next time rather than the old one.
   */
  private restartPuzzle(): void {
    const solved = this.finished;
    this.game.restart();
    // An empty grid again, so every deduction is worth making again.
    this.said.clear();
    if (solved) {
      this.finished = false;
      // Played again from the start, so it is a game rather than a board being
      // looked at, and there is nothing left to come back to.
      this.lookingBack = false;
      this.app.forgetFinished();
      this.game.resetClock();
      this.claim.textContent = `${'★'.repeat(this.game.puzzle.difficulty)}${'☆'.repeat(6 - this.game.puzzle.difficulty)} · ${this.game.puzzle.size}×${this.game.puzzle.size}`;
      this.claim.removeAttribute('aria-live');
      this.app.applyWakeLock();
      // Folded away by the solve; the setting it was folded against still holds.
      this.applyCombosSetting();
    }
    if (!this.paused) this.game.start();
    this.board.clearSpotlight();
    clear(this.hintNote);
    this.afterEdit();
    this.flushSave();
    this.tick();
  }

  private fillMarks(): void {
    if (this.finished) return;
    const candidates = fillCandidates(this.game);
    const changed = this.game.fillMarks((cell) => candidates[cell]);
    if (!changed) {
      toast('Every empty cell already has its marks.');
      return;
    }
    this.afterEdit();
    toast('Pencil marks filled in.');
  }

  private share(): void {
    const link = puzzleLink(this.game.id);
    void navigator.clipboard
      ?.writeText(link)
      .then(() => toast('Link copied.'))
      .catch(() => {
        openOverlay(el('p', { class: 'share-link', text: link }), {
          title: 'Share this puzzle',
          note: 'Copy the link below.',
        });
      });
  }

  // ------------------------------------------------------------------- clock

  private tick(): void {
    if (!this.app.settings.showTimer || this.clock.classList.contains('hidden-time')) {
      this.clock.textContent = '·····';
      return;
    }
    this.clock.textContent = formatTime(this.game.time);
  }

  pause(): void {
    this.game.pause();
    this.flushSave();
  }

  resume(): void {
    if (!this.finished && !this.paused) this.game.start();
  }

  private queueSave(): void {
    if (this.finished) return;
    // Everything that asks for a save has changed something.
    this.unsaved = true;
    if (this.saveTimer !== null) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      this.save();
    }, 800);
  }

  /**
   * Keep the game, if there is a game here to keep.
   *
   * A puzzle that was opened, looked at and left is not one: those used to take
   * a place among the twelve unfinished games, so a few minutes of looking
   * around could push out real games. Anything written, pencilled, checked or
   * hinted makes it a game, and so does a restart, whose empty board is
   * deliberate and has a clock behind it. Nothing of that sort has happened
   * while `unsaved` is false, so nothing is written.
   *
   * It used to go further and delete the stored game, which cost the player
   * the lot: a second copy of the page with the puzzle merely open, closed an
   * hour later, took the game played in the first copy with it. A copy with
   * nothing of its own to say now says nothing, beyond the time it has been
   * open, which `saveClock` takes only over the same position.
   */
  private save(): void {
    if (!this.unsaved) {
      const written = saveClock(this.game.toSave());
      if (written !== null) this.readAt = written;
      return;
    }
    const stamp = Date.now();
    const { stored, pushedOut } = putSave(this.game.toSave(), stamp);
    /*
     * A write the browser refused, with a full quota or in private browsing,
     * leaves everything as it was: the stored game is still the one this page
     * last read, so `readAt` must not move, or the next look at it would be
     * taken for another copy's work and put that older board over the entries
     * on the screen. `unsaved` stays as well, so the next entry, or the next
     * time the game is paused or left, tries again.
     */
    if (!stored) return;
    this.readAt = stamp;
    this.unsaved = false;
    if (pushedOut) sayRemoved([displayPuzzleId(pushedOut)], MAX_SAVES);
  }

  get puzzleId(): PuzzleId {
    return this.game.id;
  }

  /** A finished board being looked at again, not a puzzle being played. */
  get revisited(): boolean {
    return this.lookingBack;
  }

  /** The clock is stopped and the board is off the screen. */
  get onHold(): boolean {
    return this.paused;
  }

  flushSave(): void {
    if (this.finished) return;
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.save();
  }

  /**
   * Take in a game written by another copy of this page, before anything can
   * be done in this one.
   *
   * Two copies of a puzzle can be open at once: the installed app and a
   * forgotten tab, or two windows side by side. The one in front writes as it
   * is played; the other wakes hours later holding an older board, and
   * anything it writes then puts the newer game back as it was. So a copy
   * being shown again, or hearing another write, reads what is stored first.
   */
  absorbSave(): void {
    // A finished board takes nothing in and writes nothing. Its save has gone
    // and its game is over.
    if (this.finished) return;
    const stored = loadSaveFor(this.game.id);
    /*
     * Nothing stored any more: solved, thrown away or pushed out in the other
     * copy. The board here stays as it is, and writes nothing until something
     * is entered in it, which is `unsaved` all over again.
     */
    if (stored === null) return;
    // Our own handiwork, read or written here.
    if (stored.savedAt !== undefined && stored.savedAt === this.readAt) return;
    // A change of our own that is not written yet wins, and is written now.
    if (this.unsaved) {
      this.flushSave();
      return;
    }
    this.readAt = stored.savedAt ?? null;
    if (this.game.samePosition(stored)) {
      // The same board, so there is nothing to take but the time, and that
      // only if it is ahead of ours.
      if (stored.elapsedMs > this.game.time) this.game.setClock(stored.elapsedMs);
      this.tick();
      return;
    }
    this.game.adopt(stored);
    this.board.clearSpotlight();
    this.shutHintNote();
    this.board.paint();
    this.combos.refresh();
    this.dodgeCombos();
    this.undoButton.disabled = !this.game.canUndo;
    this.redoButton.disabled = !this.game.canRedo;
    this.tick();
  }

  private leave(): void {
    this.pause();
    this.app.goMenu();
  }

  /**
   * A switch in Settings was pressed with this puzzle open behind the panel.
   *
   * The table goes by one of them too. It was left out here, so "Leave the
   * table up" was stored and no table came up, and the next press of the
   * table key only switched it off again. The keys that can want a hold ask
   * for themselves, and only their titles have to be told.
   */
  refreshBoard(): void {
    this.board.useSettings(this.app.settings);
    this.applyCombosSetting();
    this.titleKeys();
    this.tick();
  }

  destroy(): void {
    if (this.winTimer !== null) window.clearTimeout(this.winTimer);
    this.winTimer = null;
    this.stopFireworks?.();
    this.stopFireworks = null;
    this.node.querySelector<HTMLElement>('.board-wrap')?.removeEventListener('scroll', this.onPaneScroll);
    this.barWatch?.disconnect();
    this.barWatch = null;
    this.wide.removeEventListener('change', this.replace);
    window.removeEventListener('resize', this.replace);
    if (this.ticker !== null) window.clearInterval(this.ticker);
    this.ticker = null;
    this.pause();
  }
}
