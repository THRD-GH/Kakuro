import './kit/updates.css';
import './style.css';
import type { Level, Puzzle, PuzzleId, Size } from './core/types.ts';
import { displayPuzzleId, formatPuzzleId } from './core/types.ts';
import { callOff, getPuzzle, prepare } from './game/generate.ts';
import { registerServiceWorker } from './kit/updates.ts';
import {
  HOME,
  clearGamesLink,
  gamesInLink,
  hasMovedOn,
  onwardsFrom,
  packGames,
  payloadInHash,
  receptionAt,
  unpackGames,
  wasSentOn,
} from './game/transfer.ts';
import { showTheme, start } from './kit/page.ts';
import { askToKeep, whenNotStored } from './kit/stored.ts';
import { keepScreenAwake } from './kit/wakelock.ts';
import {
  clearPuzzleLink,
  linkedPuzzle,
  loadHistory,
  loadSaveFor,
  loadSettings,
  pageMark,
  savesChanged,
  arrivingGames,
  mergeBackup,
  saveSettings,
  saveFitsPuzzle,
  retireGeneratedPuzzles,
  savedNumbers,
  unfinishedSaves,
  unplayedNumbers,
} from './game/storage.ts';
import type { History, SavedGame, Settings, Theme } from './game/storage.ts';
import type { AppContext, FinishedBoard } from './ui/app-context.ts';
import { clear, el, many } from './kit/dom.ts';
import { openHelp } from './ui/help.ts';
import { buildMenu } from './ui/menu.ts';
import { closeAllOverlays, closeTopOverlay, confirmPanel, onOverlayClose, onOverlayOpen, overlaysOpen, toast } from './ui/overlay.ts';
import { PlayScreen } from './ui/play.ts';
import { expectSecondTap, watchPointers } from './ui/pointer.ts';
import { openSettings } from './ui/settings.ts';
import { buildStats } from './ui/stats.ts';
import { paintThemeToggles } from './ui/theme-toggle.ts';
import { applyBackground } from './ui/backgrounds.ts';

/** `how many` of them, picked at random, without repeats. */
const pickSome = (from: number[], how: number): number[] => {
  const left = [...from];
  const out: number[] = [];
  while (out.length < how && left.length > 0) out.push(...left.splice(Math.floor(Math.random() * left.length), 1));
  return out;
};

/** The browser chrome colour that matches each board, for the PWA title bar. */
const THEME_COLOUR: Record<Theme, string> = {
  night: '#0b1420',
  day: '#f4efe5',
  contrast: '#000000',
};

/*
 * A device with no room left, or one in private browsing, refuses to store
 * anything. The game plays on, and now it says so rather than losing moves in
 * silence: once, and again at most every ten minutes.
 */
whenNotStored(toast);

/*
 * And a word to the browser, which clears what a site has stored when the
 * device runs short of space. It decides by itself, from how much the game is
 * used, so it is worth asking at every start.
 */
askToKeep();

/*
 * Before anything reads the history: New puzzles made by an older generator are
 * cleared out, so nothing on screen refers to a grid that can no longer be
 * played. Classic history is untouched.
 */
const forgotten = retireGeneratedPuzzles();

class App implements AppContext {
  settings: Settings = loadSettings();
  history: History = loadHistory();
  get poolSize(): number {
    return this.settings.poolSize;
  }

  private root: HTMLElement;
  private play: PlayScreen | null = null;
  statsReturn: PuzzleId | null = null;
  /*
   * The board last finished, kept until another puzzle is on the screen.
   *
   * Solving a puzzle drops its save, so until now every way off the finished
   * board — the menu, Stats and back, a mis-aimed press on the box — came
   * back to an empty grid with the clock running, and the board just solved
   * was gone. It is kept here instead, in memory only, and the main page
   * offers it with a button of its own.
   */
  finishedBoard: FinishedBoard | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.applyTheme();
    this.applyKeypadSide();
    this.applyBackground();
    this.guardBackButton();

    /*
     * The page can go without warning — a phone reclaiming a backgrounded app,
     * or the reload offered when a new version lands — and the last move must
     * not still be sitting in a save timer when it does.
     */
    window.addEventListener('pagehide', () => this.play?.flushSave());
    document.addEventListener('keydown', (e) => {
      if (overlaysOpen() > 0) {
        if (e.key === 'Escape') {
          closeTopOverlay();
          e.preventDefault();
        }
        return;
      }
      this.play?.handleKey(e);
    });
    /*
     * A page going out of sight writes what is waiting at once, since a phone
     * may stop it where it stands and never let its timers run again. A page
     * coming back reads first: another copy of the game may have been played
     * in the meantime, and anything this one wrote over it would put the game
     * back as this one last saw it.
     */
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.play?.pause();
        return;
      }
      this.play?.absorbSave();
      this.play?.resume();
      this.redrawMenuIfStale();
    });
    // Coming back from the page cache, which fires no visibilitychange.
    window.addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      this.play?.absorbSave();
      this.redrawMenuIfStale();
    });
    // And two windows of it side by side, where neither is ever hidden.
    window.addEventListener('storage', (e) => {
      if (savesChanged(e.key)) this.play?.absorbSave();
      this.redrawMenuIfStale();
    });

    /*
     * What the finger is doing, from the first page rather than from the first
     * control that binds a tap. Nothing on the main page binds one, so without
     * this the opening gesture of a session is unknown to pointer.ts and the
     * second half of a hurried tap on Resume went through to the board.
     */
    watchPointers();

    // A shared link names a puzzle outright; honour it instead of the menu.
    const linked = linkedPuzzle();
    clearPuzzleLink();

    this.goMenu();
    if (linked?.ok) this.playPuzzle(linked.id);
    else if (linked && !linked.ok) {
      toast('That New puzzle was made by an older generator and is no longer the same grid.');
    }

    if (forgotten > 0) {
      toast(
        `New puzzles have been regenerated. ${forgotten} played ` +
          `${forgotten === 1 ? 'grid is' : 'grids are'} no longer in the pool.`,
      );
    }
  }

  // ------------------------------------------------------------------ screens

  /*
   * Redraws the menu without closing anything. goMenu closes every panel on
   * its way, which is right for a Menu button and wrong for a setting changed
   * inside Settings: the panel would shut under the finger that changed it.
   */
  refreshMenu(): void {
    if (!this.onMenu || this.play !== null) return;
    clear(this.root);
    this.root.append(buildMenu(this));
    this.menuMark = pageMark();
  }

  /** What the stored games and the list looked like when this page was drawn. */
  private menuMark = '';

  /**
   * The main page again, when another copy of the game has changed what it is
   * showing.
   *
   * A page left open here went on offering "Resume" for a game solved in the
   * other copy, and pressing it did nothing: the save it named had gone. The
   * mark says whether anything the page shows has moved, so an ordinary turn
   * away and back redraws nothing. Not under a panel the player has open, not
   * over a puzzle being made, and the page keeps the place it was scrolled to,
   * since a redraw is not something the player asked for.
   */
  private redrawMenuIfStale(): void {
    if (!this.onMenu || this.play !== null) return;
    if (overlaysOpen() > 0) return;
    if (pageMark() === this.menuMark) return;
    const place = window.scrollY;
    this.history = loadHistory();
    this.refreshMenu();
    window.scrollTo(0, place);
  }

  reload(): void {
    // The games in storage have just been replaced, so a board kept from
    // before them is no longer one of them.
    this.finishedBoard = null;
    this.absorb();
    this.goMenu();
  }

  /**
   * Everything read again from storage, with whatever is on screen left where
   * it is: the menu redraws, a puzzle in progress does not. Games arriving in
   * a link can land while a puzzle named by that same link is still being
   * made, and going to the menu then would take the player off the grid they
   * followed to get here.
   */
  absorb(): void {
    this.settings = loadSettings();
    this.history = loadHistory();
    this.applyTheme();
    this.applyKeypadSide();
    this.applyBackground();
    this.refreshMenu();
  }

  goMenu(): void {
    // Before the flags move: a main page that was already up is only being
    // drawn again, as it is for another board size, and arms nothing.
    const came = !this.onMenu || this.play !== null;
    this.ticket += 1;
    /*
     * Nobody is waiting for a puzzle any more. The worker used to finish the
     * one it had been given whatever happened, so the player who pressed
     * Cancel on a Huge grid and asked for another waited out both. What is
     * being made in advance is not touched.
     */
    callOff();
    // Read afresh, in case another copy of the game has recorded something.
    this.history = loadHistory();
    closeAllOverlays();
    this.play?.destroy();
    this.play = null;
    this.onMenu = true;
    this.statsReturn = null;
    clear(this.root);
    this.root.append(buildMenu(this));
    this.menuMark = pageMark();
    this.syncGuard();
    this.applyWakeLock();
    if (came) expectSecondTap();
  }

  /*
   * Stats, from the menu or from inside a puzzle. From a puzzle the game is
   * saved first: the play screen writes its save on a timer, and taking it down
   * without a flush would lose the last few moves — the very ones "Back to"
   * promises to hand back.
   */
  goStats(level: Level): void {
    this.ticket += 1;
    this.history = loadHistory();
    const from = this.play?.puzzleId ?? null;
    this.play?.flushSave();
    closeAllOverlays();
    this.play?.destroy();
    this.play = null;
    this.onMenu = false;
    this.statsReturn = from;
    clear(this.root);
    this.root.append(buildStats(this, level));
    this.syncGuard();
    this.applyWakeLock();
    expectSecondTap();
  }

  /** Opened from a puzzle, Stats hands it back, rebuilt from its save; opened from the menu, back is the menu. */
  leaveStats(): void {
    const id = this.statsReturn;
    this.statsReturn = null;
    if (id === null) this.goMenu();
    // A finished puzzle has no save to be rebuilt from, so Stats used to hand
    // back an empty grid with the clock running. Every way out of Stats comes
    // through here, the arrow, the button at the foot and the back gesture
    // alike, so they all lead to the board as it was left.
    else if (this.isKept(id)) this.showFinished();
    else this.playPuzzle(id);
  }

  private isKept(id: PuzzleId): boolean {
    const kept = this.finishedBoard;
    return kept !== null && formatPuzzleId(kept.save.id) === formatPuzzleId(id);
  }

  keepFinished(board: FinishedBoard): void {
    this.finishedBoard = board;
    this.statsReturn = null;
  }

  forgetFinished(): void {
    this.finishedBoard = null;
  }

  /**
   * The finished board again, built from what it was when it was solved: every
   * digit, the final time, the clock standing, and nothing that can be
   * changed. No box and no fireworks, which belong to the moment of winning,
   * and nothing counted, timed or written down a second time. Whatever was
   * changed in the meantime — the theme, the board and keypad settings, a
   * turned phone — shows on it, because it is built afresh rather than kept.
   */
  showFinished(): void {
    const kept = this.finishedBoard;
    if (kept === null) {
      this.goMenu();
      return;
    }
    this.ticket += 1;
    closeAllOverlays();
    this.play?.destroy();
    this.play = null;
    this.onMenu = false;
    this.statsReturn = null;
    clear(this.root);
    const screen = new PlayScreen(this, kept.save.id, kept.save.puzzle, kept.save, kept);
    this.play = screen;
    this.root.append(screen.node);
    screen.attached();
    this.syncGuard();
    this.applyWakeLock();
    expectSecondTap();
  }

  openHelp(): void {
    openHelp();
  }

  openSettings(): void {
    openSettings(this);
  }

  /**
   * The puzzle the player is waiting for. A grid at the top belts can take
   * half a minute to make, and the wait used to be impossible to call off:
   * Back put the menu up, the worker finished anyway, and the puzzle opened
   * over whatever was on screen and parked itself as an unfinished game. So
   * each wait takes a number, everything that leads away takes the next one,
   * and a puzzle whose number has passed is thrown away when it arrives.
   */
  private ticket = 0;

  /**
   * `instead` are numbers to fall back on if the grid turns out to be of
   * another belt: see `choosableNumbers` and `playRandom`. A puzzle named
   * outright, by a link or by its row in Stats, has none and opens whatever it
   * is.
   */
  playPuzzle(id: PuzzleId, instead: number[] = []): void {
    const mine = ++this.ticket;
    closeAllOverlays();
    this.onMenu = false;
    this.statsReturn = null;

    /*
     * A game that was put down carries its own grid, so Resume opens it rather
     * than searching the same one out again. Finding it again took 1.7 and 3.0
     * seconds here for the largest board, and several times that on a phone,
     * every time the puzzle was not among the last 24 kept: after a restored
     * backup, that was every game in it.
     */
    const parked = loadSaveFor(id);
    if (parked) {
      this.openPuzzle(mine, id, parked.puzzle, parked);
      return;
    }

    clear(this.root);
    const cancel = el('button', { class: 'loading-cancel', type: 'button', text: 'Cancel' });
    cancel.addEventListener('click', () => this.goMenu());
    const line = el('p', { text: `Building ${displayPuzzleId(id)}…` });
    this.root.append(
      el('div', { class: 'loading' }, el('div', { class: 'spinner', 'aria-hidden': 'true' }), line, cancel),
    );
    this.syncGuard();
    // The waiting page has a Cancel of its own where the finger just was.
    expectSecondTap();

    void this.ofThisBelt(id, instead, mine, line)
      .then((found) => {
        // Called off: the player left the waiting page, and the worker with it.
        if (found === null || mine !== this.ticket) return;
        this.openPuzzle(mine, found.id, found.puzzle, loadSaveFor(found.id));
      })
      .catch((error: unknown) => {
        // Nobody is waiting for this one any more, so nothing to say about it.
        if (mine !== this.ticket) return;
        toast(error instanceof Error ? error.message : 'That puzzle could not be opened');
        this.goMenu();
      });
  }

  /**
   * A grid of the belt that was asked for, from behind the waiting page.
   *
   * Every grid knows the belt it really came out at, and a few come out at
   * another one: the maker tries sixteen times to land in the band and takes
   * what it has if it cannot. Measured over the pool, 6 of 64 on Medium, 2 of
   * 40 on Large and 4 of 28 on Huge. The bar shows the grid's own stars and
   * the Solved box names what it really asked for, so nothing lied, but the
   * belt row counted it as one of its own.
   *
   * So another number is tried instead, up to what the player can be left
   * waiting for. The grid itself is untouched: the same number is the same
   * grid it has always been, and a link still opens what it names.
   */
  private async ofThisBelt(
    id: PuzzleId,
    instead: number[],
    mine: number,
    line: HTMLElement,
  ): Promise<{ id: PuzzleId; puzzle: Puzzle } | null> {
    const rest = [...instead];
    for (let asked = id; ; ) {
      const puzzle = await getPuzzle(asked);
      if (puzzle === null || mine !== this.ticket) return null;
      if (puzzle.difficulty === asked.level || rest.length === 0) return { id: asked, puzzle };
      asked = { ...asked, number: rest.shift()! };
      line.textContent = `Building ${displayPuzzleId(asked)}…`;
    }
  }

  /** The puzzle on the screen, however it was found. */
  private openPuzzle(mine: number, id: PuzzleId, puzzle: Puzzle, save: SavedGame | null): void {
    if (mine !== this.ticket) return;
    this.play?.destroy();
    // Handed over whole even when it does not fit: Game leaves what does not
    // fit out of the board, and the screen still needs the stamp on it to tell
    // its own writing from another copy's.
    if (save && !saveFitsPuzzle(save, puzzle)) {
      toast('That save was for a different grid, so this one starts empty.');
    }
    /*
     * The next puzzle is on the screen, so the board kept from the last one
     * goes. Here rather than where the puzzle was asked for: a grid at the top
     * belts takes a while to build, and a wait called off with Cancel must not
     * cost the board.
     */
    this.finishedBoard = null;
    const screen = new PlayScreen(this, id, puzzle, save);
    this.play = screen;
    clear(this.root);
    this.root.append(screen.node);
    screen.attached();
    this.syncGuard();
    this.applyWakeLock();
    expectSecondTap();

    // Whichever one this level will hand out next, started now so the worker
    // has it ready rather than the player waiting for it.
    void this.queueNext(id.size, id.level, id.number);
  }

  /** The board the menu is set to. */
  get size(): Size {
    return this.settings.size;
  }

  setSize(size: Size): void {
    if (this.settings.size === size) return;
    this.settings.size = size;
    saveSettings(this.settings);
    this.goMenu();
  }

  /**
   * Which number each board and level will hand out next.
   *
   * Chosen when the last one was opened rather than when this one is asked
   * for, which is what lets the worker have it built before anybody wants it.
   * A 20x20 takes seconds to search out, and seconds spent watching a spinner
   * are seconds the player did not ask to spend.
   *
   * The old prefetch warmed `number + 1`, which `playRandom` then had about a
   * one in five hundred chance of asking for — it picks at random from every
   * number still unplayed. Warming a puzzle nobody goes on to open is worse
   * than not warming one at all: it is the same wait, with the worker busy.
   */
  private onDeck = new Map<string, number>();

  /**
   * A puzzle of this belt, on this board.
   *
   * The board is named rather than read off the menu, because the game on the
   * screen is not always on the board the menu is set to: a link, and the
   * unfinished game picked up from the row under the belts, both open
   * whichever board they were saved on. "Next puzzle" there used to deal on
   * the menu's board instead, so finishing a Small game while the menu said
   * Medium moved the player to a 12x12 without a word — and the puzzle made
   * ready in advance, which is made for the board just played, was thrown
   * away with it.
   */
  playRandom(level: Level, board?: Size): void {
    // Which numbers are still unplayed is the stored list's to say, not this
    // copy's: another may have finished half the belt since this page opened.
    this.history = loadHistory();
    const size = board ?? this.size;
    const key = `${size}-${level}`;
    const from = this.choosableNumbers(size, level);
    const waiting = this.onDeck.get(key);
    // Only if it is still a legitimate choice — the history may have moved.
    const ready = waiting !== undefined && from.includes(waiting);
    const number = ready ? waiting : from[Math.floor(Math.random() * from.length)];
    this.onDeck.delete(key);
    /*
     * One that was prepared is of this belt already: queueNext saw to that.
     * One picked here has not been looked at, so a few others stand behind it
     * in case it comes out at another belt. Each costs a whole search behind
     * the waiting page, and a Huge grid takes about a second on this PC and
     * several on a phone, so the big boards get one spare and the small ones
     * two. If none of them fits, the last is dealt: a belt always deals.
     */
    const spares = ready ? 0 : size >= 16 ? 1 : 2;
    const others = from.filter((other) => other !== number);
    this.playPuzzle({ size, level, number }, pickSome(others, spares));
  }

  /**
   * The numbers this belt may deal as a new puzzle: unplayed, and without a
   * game of the player's own parked on them. Those are offered by name under
   * the belts and in Stats, and dealing one as new handed the player their own
   * half-played board without a word about where it came from.
   *
   * Falling back twice: to the parked ones once nothing else is unplayed, and
   * to the whole pool once the belt has been finished off. A belt always deals
   * something.
   */
  private choosableNumbers(size: Size, level: Level): number[] {
    const unplayed = unplayedNumbers(this.history, { size, level }, this.poolSize);
    const parked = savedNumbers({ size, level });
    const fresh = unplayed.filter((number) => !parked.has(number));
    if (fresh.length > 0) return fresh;
    return unplayed.length > 0 ? unplayed : Array.from({ length: this.poolSize }, (_, i) => i + 1);
  }

  /**
   * Pick the one after this, and set the worker on it.
   *
   * Nothing is waiting for it, so a grid that comes out at another belt is
   * simply passed over and another number tried. Only one of this belt goes on
   * deck, and four tries is where it stops: the worst belt on any board misses
   * about one time in ten, so four is already a one in ten thousand run of bad
   * luck, and a fifth search is a minute of a phone's battery for nothing.
   */
  private async queueNext(size: Size, level: Level, just: number): Promise<void> {
    const tried = new Set<number>([just]);
    for (let tries = 0; tries < 4; tries++) {
      const rest = this.choosableNumbers(size, level).filter((number) => !tried.has(number));
      if (rest.length === 0) return;
      const next = rest[Math.floor(Math.random() * rest.length)];
      tried.add(next);
      const puzzle = await prepare({ size, level, number: next });
      // Dropped, because somebody is waiting for one of their own.
      if (puzzle === null) return;
      if (puzzle.difficulty !== level) continue;
      this.onDeck.set(`${size}-${level}`, next);
      return;
    }
  }

  // ----------------------------------------------------------------- settings

  /**
   * The one way the theme changes, whether from the moon on the bar or the
   * Theme row in Settings. So the dark theme the toggle returns to is
   * remembered however it was chosen, and every toggle on screen is repainted
   * even when what changed it was the panel sitting over them.
   */
  setTheme(theme: Theme): void {
    this.settings.theme = theme;
    if (theme !== 'day') this.settings.darkTheme = theme;
    saveSettings(this.settings);
    this.applyTheme();
    paintThemeToggles(this.settings);
  }

  applyTheme(): void {
    /*
     * Through the kit's page, which also writes the pair down: the next time
     * this device opens the game, the head of the page wears them before
     * anything is drawn. It used to open in the day colours whatever the
     * player had chosen, for as long as the module took to arrive.
     */
    showTheme(this.settings.theme, THEME_COLOUR[this.settings.theme]);
  }

  applyBackground(): void {
    applyBackground(this.settings);
  }

  /**
   * Both keypad settings, read off the root by the stylesheet as killer-sudoku
   * does, so a change shows at once and no screen has to be rebuilt: which way
   * round the digits and the tools are, and which side of the board the column
   * they are in stands on.
   */
  applyKeypadSide(): void {
    document.documentElement.dataset.keypad = this.settings.keypadSide;
    document.documentElement.dataset.beside = this.settings.landscapeSide;
  }

  applyWakeLock(): void {
    // Not for a finished board, and not for a paused one: there is nothing to
    // do on either, and a screen held awake over a grid nobody is playing is a
    // flat battery. The kit lets it go after ten minutes untouched in any case.
    keepScreenAwake(
      this.settings.keepAwake && this.play !== null && !this.play.revisited && !this.play.onHold,
    );
  }

  refreshBoard(): void {
    this.play?.refreshBoard();
  }

  /**
   * Installed as a PWA there is no browser chrome, so the phone's back gesture
   * is the only back there is — and by default it leaves the app entirely,
   * mid-puzzle. One history entry is kept while anything other than the bare
   * menu is on screen, and going back spends it: the top panel closes, or the
   * menu comes back. Only from the bare menu does back leave.
   */
  private guarded = false;
  /**
   * A back() this app asked for itself, to spend the entry it was holding. The
   * popstate it causes is not somebody pressing back, and must not be read as
   * one.
   */
  private spending = false;
  /**
   * Nothing is added to the history of an address that is handing its player
   * on: opening a puzzle arms the guard, a shared link to the old address
   * opens one on its way up, and that entry would be the one the redirect
   * replaced, leaving the old address itself behind Back.
   */
  private leaving = false;
  private onMenu = true;

  private guardBackButton(): void {
    onOverlayOpen(() => this.arm());
    onOverlayClose(() => this.syncGuard());
    window.addEventListener('popstate', () => {
      // Our own doing, and already acted on before it was asked for.
      if (this.spending) {
        this.spending = false;
        return;
      }
      if (closeTopOverlay()) {
        // The panel took the press. Whether what is underneath wants another
        // entry is for the close hook, which has just queued the question.
        this.guarded = false;
        return;
      }
      // Not an entry we were holding, so there is nothing of ours to spend.
      if (!this.guarded) return;
      this.guarded = false;
      // Back out of Stats goes wherever its own Back goes.
      if (this.statsReturn !== null) this.leaveStats();
      else if (!this.onMenu) this.goMenu();
    });
  }

  private arm(): void {
    if (this.guarded || this.leaving) return;
    // A fresh entry, so the next popstate belongs to whoever presses back: a
    // back() of ours that the browser quietly refused must not leave the flag
    // standing, to swallow the next real press.
    this.spending = false;
    window.history.pushState({ kakuro: true }, '');
    this.guarded = true;
  }

  /** Held while this address hands its player on, and put back if they stay. */
  holdBackGuard(hold: boolean): void {
    this.leaving = hold;
    if (!hold) this.syncGuard();
  }

  /**
   * Match the entry we hold to the screen, once the dust has settled.
   *
   * Deferred by a microtask, as killer-sudoku learned to, because closing a
   * panel is so often the first half of going somewhere. Picking a game from
   * the unfinished list closes the list and opens the puzzle in the same
   * breath. Judged at the moment of the close, the bare menu wanted no entry,
   * so this asked the browser to go back — and then the puzzle wanted one and
   * pushed another. A back() only lands on a later turn of the loop, so it
   * landed after the push and took the entry away, while the app still
   * believed it held one. The next press of ← spent an entry that was not
   * there: history.back() from the bottom of the app's own history, which is
   * the browser's back — out of the game and off the site.
   *
   * Judged once, after both halves, the list's entry simply carries over to
   * the puzzle and nothing moves. Coalesced, because a single tap can ask
   * several times — the close hook, and then the screen it opens.
   */
  private syncQueued = false;

  private syncGuard(): void {
    if (this.syncQueued) return;
    this.syncQueued = true;
    queueMicrotask(() => {
      this.syncQueued = false;
      const wanted = overlaysOpen() > 0 || !this.onMenu;
      if (wanted) this.arm();
      else if (this.guarded) {
        this.guarded = false;
        this.spending = true;
        window.history.back();
      }
    });
  }
}

/**
 * This address is one the game has moved away from, so the player goes home,
 * and their games go with them.
 *
 * It happens on arrival because once an address sends people on, nothing on
 * it can be reached to press: Settings and its Move your games are behind a
 * page nobody stays on long enough to open.
 *
 * Five things keep it from doing harm. It only runs where the game actually
 * moved from, since the same build is served at both addresses and one that
 * sent everybody on from home would send them in a circle. It asks the new
 * address first, so a phone that is offline, or out in the world with the
 * site unreachable, keeps the game it has rather than a page that will not
 * load: that is what the worker's cache is for. It carries them every time,
 * a link being only ever a copy of this device, and the other end knowing
 * better than this one what to make of it: a game played on here while there
 * was no signal still travels on the next visit, and games declined at the
 * other end are offered again rather than stranded. And if they
 * cannot be packed or would not fit in an address, nothing moves, because
 * staying is the only answer that does not strand them. And nothing adds to
 * the history of a page that is leaving, since the entry a puzzle screen arms
 * would be the one the redirect replaced, putting the old address itself
 * behind Back to send them forward again.
 *
 * It is told where it arrived rather than looking: a link to a puzzle is a
 * query, the app reads that query on its way up and takes it back out of the
 * address, and by the time the new address has answered there is nothing left
 * in the bar to carry. Asked a second too late, every shared link would have
 * landed on the menu.
 */
async function leaveOldAddress(here: string, app: App): Promise<void> {
  if (!hasMovedOn(here)) return;
  // Games are arriving in this very link: take them in, and go next time.
  if (payloadInHash(new URL(here).hash) !== null) return;

  app.holdBackGuard(true);
  const stay = (): void => app.holdBackGuard(false);
  if ((await receptionAt(HOME)) !== 'ready') return stay();

  let onwards: string;
  try {
    onwards = onwardsFrom(here, holdsGames() ? await packGames() : null);
  } catch {
    return stay();
  }

  // Replaced rather than pushed: Back belongs to wherever they came from, not
  // to an address that would only send them here again.
  window.location.replace(onwards);
}

/** Anything on this device worth carrying, or worth asking about. */
function holdsGames(): boolean {
  return Object.keys(loadHistory()).length > 0 || unfinishedSaves().length > 0;
}

/**
 * Games arriving from another copy of Kakuro.
 *
 * The link is emptied before anything is read out of it, so that a refresh
 * cannot bring the same games in twice and they are not left sitting in the
 * address bar afterwards. What arrives replaces what is here, which is the
 * whole point when moving house and a shock when it is not, so a device with
 * games of its own is asked first.
 */
async function acceptGames(app: App, heldOnArrival?: boolean): Promise<void> {
  const carried = gamesInLink();
  if (!carried) return;
  const sentOn = wasSentOn();
  clearGamesLink();

  let backup: unknown;
  try {
    backup = await unpackGames(carried);
  } catch (error) {
    toast(error instanceof Error ? error.message : 'That link does not carry Kakuro games.');
    return;
  }

  const take = (): void => {
    try {
      const brought = mergeBackup(backup);
      app.absorb();
      if (brought.settingsOnly) {
        toast('Your settings came over. Those games were made by an older set of puzzles, so they stayed behind.');
      } else if (brought.history === 0 && brought.saves === 0) {
        toast('Those games are already here.');
      } else {
        toast(`Brought over ${many(brought.history, 'puzzle')} and ${many(brought.saves, 'game')}.`);
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Those games could not be brought over.');
    }
  };

  /*
   * A link that would change nothing is not worth a question. A device that
   * still has the game installed at the address this came from opens one on
   * every launch, and being asked each time whether to add games it already
   * has is a question with one answer.
   */
  try {
    if (arrivingGames(backup).nothingNew) {
      /*
       * A phone with the old app still installed is sent here every launch,
       * and being told every launch that the games it just handed over are
       * already here is a remark about plumbing. A link someone opened on
       * purpose still gets its answer, since silence there reads as a link
       * that did not work.
       */
      if (!sentOn) toast('Those games are already here.');
      return;
    }
  } catch {
    // Whatever is wrong with it, take() will say so properly.
  }

  /*
   * Asked of the device as it was when the page opened, rather than as it is
   * by now: a link that names a puzzle opens it on the way up, and opening a
   * puzzle writes a history entry, so a device that held nothing a moment ago
   * holds a game by the time the ones in the link have been unpacked. Judged
   * live, every shared link arrived asking its reader to approve adding games
   * to the nothing they had. A link that turns up later, in a tab that has
   * been played in since, is judged as it stands.
   */
  if (!(heldOnArrival ?? holdsGames())) {
    take();
    return;
  }

  confirmPanel(
    'Add the games in that link to this device?',
    'They are put together with the games here: a puzzle finished on either side stays finished, the better time is the one kept, and nothing on this device is lost.',
    'Add them',
    take,
  );
}

/*
 * Starting the app is the one thing that cannot be allowed to fail quietly.
 *
 * Everything the app knows comes off this device, and a store it cannot make
 * sense of used to take the whole screen with it: `#app` stayed empty, which
 * is a white page with nothing on it to tap, every launch, until the device's
 * storage was cleared from outside the app. `start` from the kit hands the
 * breakdown to the head of the page, which puts up a plain page instead, with
 * the error on it, a copy of the games to keep and a way out of it. That
 * page is the same in all four games now, and it also answers a module that
 * never arrives, which Kakuro's own could not.
 */
/** What this device was holding before the app wrote anything of its own. */
const heldOnArrival = holdsGames();

/** The address as it arrived, before the app reads the puzzle link out of it. */
const arrivedAt = window.location.href;

const root = document.querySelector<HTMLElement>('#app');
if (root) {
  start(() => {
    const app = new App(root);
    void acceptGames(app, heldOnArrival);
    /*
     * A link pasted into a tab already at that address changes the fragment
     * and nothing else: no load, no start, and the games would sit in the bar
     * unread. Clearing the link is itself such a change, which comes straight
     * back here and finds nothing to do.
     */
    window.addEventListener('hashchange', () => void acceptGames(app));
    void leaveOldAddress(arrivedAt, app);
  });
}

/* Kakuro's buttons are plain, so only the one that stands out needs a class. */
registerServiceWorker({ reload: 'primary' });
