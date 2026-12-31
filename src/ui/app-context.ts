import type { Level, PuzzleId, Size } from '../core/types.ts';
import type { History, SavedGame, Settings } from '../game/storage.ts';
import type { Theme } from '../kit/theme.ts';

/**
 * The board last finished, waiting to be looked at again.
 *
 * Held in memory and nowhere else. Stored, it would take one of the twelve
 * places kept for unfinished games, travel in the backup and in a link, and
 * turn up in a second copy of the game as something to carry on with. The
 * price is that loading the page again loses it, which is what happens today.
 */
export interface FinishedBoard {
  /** The game as it stood when it was solved: every digit, its marks and its final time. */
  save: SavedGame;
  /** What the bar said beside the puzzle's name: the hardest thing it asked for, and the board. */
  claim: string;
  /**
   * Which end of the board the combination table stood at, so the board comes
   * back where it was left rather than where an empty strip would put it, or
   * null when nothing stood over the board at all.
   */
  strip: 'top' | 'bottom' | null;
}

/** What the screens are allowed to ask of the app shell. */
export interface AppContext {
  readonly settings: Settings;
  history: History;
  /** How many puzzles each board and level is numbered up to: the setting, read live. */
  readonly poolSize: number;
  /** The board currently chosen on the menu. */
  size: Size;
  setSize(size: Size): void;
  /** Change the theme, from a bar or from Settings, and remember the choice. */
  setTheme(theme: Theme): void;
  applyTheme(): void;
  /** Put the digits on the chosen side, after the setting changes. */
  applyKeypadSide(): void;
  /** Put the chosen background behind every screen, after the setting changes. */
  applyBackground(): void;
  /** Take or drop the screen wake lock, after the setting changes. */
  applyWakeLock(): void;
  /** Repaint the board in place, after a highlighting setting changes. */
  refreshBoard(): void;
  goMenu(): void;
  /** The finished board waiting to be looked at again, or null when there is none. */
  readonly finishedBoard: FinishedBoard | null;
  /** Keep the board just finished, so that every way back leads to it. */
  keepFinished(board: FinishedBoard): void;
  /** Put the kept finished board back on the screen, frozen as it was left. */
  showFinished(): void;
  /** Forget the kept finished board, because the puzzle it holds has been started again. */
  forgetFinished(): void;
  /** The puzzle Stats was opened from, to hand back on the way out; null when it came from the menu. */
  statsReturn: PuzzleId | null;
  /** Open Stats on a belt, from the menu or from inside a puzzle. */
  goStats(level: Level): void;
  /** Leave Stats for wherever it was opened from. */
  leaveStats(): void;
  /** Redraw the menu behind an open panel, after a setting it shows has changed. */
  refreshMenu(): void;
  /** Read settings and history back from storage after a backup is restored, and start again from the menu. */
  reload(): void;
  openHelp(): void;
  openSettings(): void;
  playPuzzle(id: PuzzleId): void;
  playRandom(level: Level, board?: Size): void;
}
