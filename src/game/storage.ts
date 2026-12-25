import { GENERATOR_VERSION } from '../core/generator.ts';
import type { Puzzle, PuzzleId, Size } from '../core/types.ts';
import { formatPuzzleId, isSize, parsePuzzleId } from '../core/types.ts';
import { daysWith } from '../kit/days.ts';
import { read, write } from '../kit/stored.ts';

/*
 * Everything this game keeps is under `kk:v1:`. The DanDoku games share one
 * origin — dandoku.com serves all of them — so each prefixes its own keys and
 * only ever prunes its own. A game that tidied up `localStorage` generally
 * would be deleting another game's saves.
 */
const KEY = {
  settings: 'kk:v1:settings',
  history: 'kk:v1:history',
  save: 'kk:v1:save',
  cache: 'kk:v1:cache',
  /** Which generator made the New puzzles this device is holding. */
  generator: 'kk:v1:generator',
  /** The days a puzzle was solved on, for the streak. */
  days: 'kk:v1:days',
  /** When this address handed its games to the one the game moved to. */
  taken: 'kk:v1:taken',
} as const;

/**
 * How many puzzles each board and level offers. Generation is unlimited; this
 * only bounds the numbering so "puzzles you have not played" stays a
 * meaningful set rather than an infinity.
 */
export const POOL_SIZE = 500;

/**
 * The pool sizes on offer, as killer-sudoku offers them. Every grid is
 * generated from its number, so a bigger pool is more puzzles, not different
 * ones: the bound only says how far "left" counts and how high a random pick
 * reaches.
 */
export const POOL_SIZES = [500, 1000, 2500, 5000] as const;

export type Theme = 'night' | 'day' | 'contrast';

/** The two dark themes: what the one-tap toggle on the bar swaps day for. */
export type DarkTheme = Exclude<Theme, 'day'>;

/** Which side of the controls the digits sit on, as killer-sudoku names it. */
export type KeypadSide = 'left' | 'right';

/** Which side of the board the whole column stands on, where it stands beside it. */
export type LandscapeSide = 'left' | 'right';

export interface Settings {
  theme: Theme;
  /**
   * Which dark theme the toggle on the bar comes back to, kept so that a
   * player who chose High contrast is not quietly moved to Night by the first
   * tap of it. Whichever dark theme was last in use, however it was chosen.
   */
  darkTheme: DarkTheme;
  /**
   * Which side the digits sit on, with the tools across from them. The
   * orientation of the keypad, in the four games' shared wording, and not
   * where the keypad itself stands: that is `landscapeSide`.
   */
  keypadSide: KeypadSide;
  /**
   * Which side of the board the column stands on where it stands beside it:
   * in Kakuro every wide window, and a phone held sideways. Right is where it
   * has always been, so a store written before this setting existed, or
   * brought over from the old address, plays on exactly as it did.
   */
  landscapeSide: LandscapeSide;
  /** The board last chosen on the menu, so it is still there next time. */
  size: Size;
  /** How many numbered grids each board and belt offers: one of POOL_SIZES. */
  poolSize: number;
  /** Tint the across and down runs through the selected cell. */
  highlightRuns: boolean;
  /** Tint other cells holding the same digit. */
  highlightSameDigit: boolean;
  /** Writing a digit strikes it from the pencil marks in both its runs. */
  /** On, a lone digit tapped in stays a pencil mark instead of answering the cell. */
  allowSingleMark: boolean;
  autoRemoveMarks: boolean;
  /** Flag a repeat or overshoot the moment it is made, without consulting the answer. */
  instantCheck: boolean;
  /** Leave the combination table up, floating over the board, as you move about. */
  showCombos: boolean;
  /** Hold a wake lock while a puzzle is open, so the screen stops dimming. */
  keepAwake: boolean;
  showTimer: boolean;
  /**
   * Tools that want a hold rather than a tap. Check and Hint are counted
   * against the puzzle; Marks and Clear are guarded against a stray thumb.
   */
  checkNeedsHold: boolean;
  hintNeedsHold: boolean;
  marksNeedsHold: boolean;
  clearNeedsHold: boolean;
  /** Undo and Redo, together: a stray tap should not unpick a move you meant. */
  undoNeedsHold: boolean;
  /** What sits behind the screens: 'none', a pattern's id, or 'custom' for a photo. */
  background: string;
  /** How far the page colour is laid over that image, 0 (none) to 1 (hidden). */
  backgroundDim: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'day',
  darkTheme: 'night',
  keypadSide: 'left',
  landscapeSide: 'right',
  size: 12,
  poolSize: POOL_SIZE,
  highlightRuns: true,
  highlightSameDigit: true,
  allowSingleMark: false,
  autoRemoveMarks: true,
  instantCheck: false,
  showCombos: false,
  keepAwake: true,
  showTimer: true,
  checkNeedsHold: true,
  hintNeedsHold: false,
  marksNeedsHold: true,
  clearNeedsHold: true,
  undoNeedsHold: false,
  background: 'none',
  backgroundDim: 0.55,
};

export interface PuzzleRecord {
  finished: boolean;
  /**
   * Put back in the pool from Stats: solved, with its best time kept, but
   * counted as unplayed again, so the menu deals it and counts it as left.
   */
  released?: boolean;
  /** When it was first opened, so unfinished games can be listed newest first. */
  startedAt?: number;
  bestMs?: number;
  bestAt?: number;
  /** Hints taken in the round that set the best time, which is the row in Stats. */
  hints?: number;
  checks?: number;
  /** Hints taken in every solved round of it, which is the total in Stats. */
  allHints?: number;
  allChecks?: number;
}

export type History = Record<string, PuzzleRecord>;

export interface SavedGame {
  id: PuzzleId;
  puzzle: Puzzle;
  values: number[];
  marks: number[];
  elapsedMs: number;
  hints: number;
  checks: number;
  /** Cells Check has marked, restored on resume. */
  flagged?: number[];
  savedAt?: number;
}

/*
 * Reading and writing are the kit's: `read` falls back, and `write` says
 * whether it was kept.
 *
 * A full quota throws, and private browsing refuses outright. The game plays
 * on either way, but a caller that takes a refused write for a kept one is
 * worse than one that forgets: it believes the stored game is its own doing,
 * and puts that older board back over whatever is on the screen. The kit also
 * tells the player, once every ten minutes rather than on every move, through
 * whatever whenNotStored was given.
 */

// ------------------------------------------------------------------ settings

const isDarkTheme = (theme: unknown): theme is DarkTheme => theme === 'night' || theme === 'contrast';

export function loadSettings(): Settings {
  const saved = read<Partial<Settings>>(KEY.settings, {});
  const stored = { ...DEFAULT_SETTINGS, ...saved };
  // A board that is no longer offered would leave the menu with nothing
  // selected and the level rows counting a pool that does not exist.
  if (!isSize(stored.size)) stored.size = DEFAULT_SETTINGS.size;
  // A dim outside 0..1 is a hand-edited or corrupted store: clamp it, rather
  // than paint the page a colour nobody asked for.
  const dim = Number(stored.backgroundDim);
  stored.backgroundDim = Number.isFinite(dim) ? Math.min(1, Math.max(0, dim)) : DEFAULT_SETTINGS.backgroundDim;
  if (typeof stored.background !== 'string') stored.background = DEFAULT_SETTINGS.background;
  // Only the sizes on offer: an edited store could otherwise make the menu
  // count to a million, or to nothing.
  if (!(POOL_SIZES as readonly number[]).includes(stored.poolSize)) stored.poolSize = DEFAULT_SETTINGS.poolSize;
  if (stored.keypadSide !== 'left' && stored.keypadSide !== 'right') stored.keypadSide = DEFAULT_SETTINGS.keypadSide;
  /*
   * Nobody's keypad moves by itself. A store from before this setting, an
   * imported backup and a device taking the games over in a link all arrive
   * without the field, and all of them are playing with the column on the
   * right, which is what the default says.
   */
  if (stored.landscapeSide !== 'left' && stored.landscapeSide !== 'right')
    stored.landscapeSide = DEFAULT_SETTINGS.landscapeSide;
  /*
   * A dark theme on the screen is the dark theme the moon comes back to,
   * whatever else the store says; in daylight, whatever dark theme the store
   * names stands, and anything that is not one of ours is the default. An
   * edited store could otherwise leave the toggle offering a theme that does
   * not exist, or offering day while day is already on.
   *
   * Two stores say otherwise, and both are ordinary. One written before the
   * toggle existed names no dark theme at all. One restored from such a
   * backup is worse, since a restore writes every default beside what the
   * file holds: it arrives on High contrast with night written next to it,
   * and so does a device taking games over in a link. Believing either spends
   * a choice somebody made — a player on High contrast taps the moon for day,
   * taps it again, and is handed night.
   */
  if (isDarkTheme(stored.theme)) stored.darkTheme = stored.theme;
  else if (!isDarkTheme(stored.darkTheme)) stored.darkTheme = DEFAULT_SETTINGS.darkTheme;
  return stored;
}

export function saveSettings(settings: Settings): void {
  write(KEY.settings, settings);
}

/**
 * What the one-tap toggle does next: day from either dark theme, and back to
 * the dark one last in use. Here rather than in the button, because it is a
 * rule about the setting and worth a test of its own.
 */
export function nextTheme(settings: Pick<Settings, 'theme' | 'darkTheme'>): Theme {
  return settings.theme === 'day' ? settings.darkTheme : 'day';
}

// ------------------------------------------------------------------- history

export const historyKey = (id: PuzzleId): string => formatPuzzleId(id);

/**
 * The records that say something. An empty one, `null` in a puzzle's place,
 * tells us nothing a missing record would not, and it cannot be read: the
 * stats screen went blank trying to add up its hints. A hand-written file or
 * a made-up link can carry one, so they are left out both on the way in and
 * on the way out, and a copy that already holds one rights itself.
 */
function filledIn(history: Record<string, unknown>): History {
  const out: History = {};
  for (const [key, record] of Object.entries(history)) {
    if (record && typeof record === 'object' && !Array.isArray(record)) {
      out[key] = record as PuzzleRecord;
    }
  }
  return out;
}

export function loadHistory(): History {
  return filledIn(read<Record<string, unknown>>(KEY.history, {}));
}

export function saveHistory(history: History): void {
  write(KEY.history, history);
}

/**
 * Change the list of puzzles in storage, never the copy in memory.
 *
 * The list is read once when the game starts, so writing that copy back puts
 * the list as it was then and wipes whatever another copy of the game has
 * recorded since: a puzzle solved in one tab was gone from Stats as soon as
 * the other opened a puzzle. Every change reads the list, changes the records
 * it is about, writes it and hands back what was written, which is what the
 * caller then holds. A change that finds nothing to do writes nothing.
 *
 * Only a restored backup writes a whole list of its own.
 */
export function amendHistory(change: (history: History) => History | null): History {
  const stored = loadHistory();
  const next = change(stored);
  if (next === null) return stored;
  saveHistory(next);
  return next;
}

/** This puzzle marked as started, or null if it already was. */
export function withStart(history: History, id: PuzzleId): History | null {
  const key = historyKey(id);
  const entry = history[key];
  if (entry?.startedAt) return null;
  return {
    ...history,
    [key]: { ...entry, finished: entry?.finished ?? false, startedAt: Date.now() },
  };
}

/** This puzzle marked as finished, keeping the better of the two times. */
export function withFinish(
  history: History,
  id: PuzzleId,
  ms: number,
  hints: number,
  checks: number,
  now = Date.now(),
): History {
  const key = historyKey(id);
  const entry = history[key] ?? { finished: false };
  const best = entry.bestMs === undefined || ms < entry.bestMs;
  return {
    ...history,
    [key]: {
      ...entry,
      finished: true,
      // Solved again, so out of the pool again.
      released: false,
      bestMs: best ? ms : entry.bestMs,
      bestAt: best ? now : entry.bestAt,
      hints: best ? hints : (entry.hints ?? hints),
      checks: best ? checks : (entry.checks ?? checks),
      /*
       * Every solved round, where the two above are the best one's. The totals
       * in Stats used to be the sum of the best rounds, so a puzzle solved
       * twice with four hints and then once with none counted none at all.
       * A record written before this has only the best round to start from.
       */
      allHints: (entry.allHints ?? entry.hints ?? 0) + hints,
      allChecks: (entry.allChecks ?? entry.checks ?? 0) + checks,
    },
  };
}

export function recordStart(id: PuzzleId): History {
  return amendHistory((history) => withStart(history, id));
}

export function recordFinish(
  id: PuzzleId,
  ms: number,
  hints: number,
  checks: number,
  now = Date.now(),
): History {
  // The day first: the finish below may move an earlier best time's date, and
  // the day it stood on would go with it.
  rememberDay(now);
  return amendHistory((history) => withFinish(history, id, ms, hints, checks, now));
}

/*
 * The days a puzzle was solved on.
 *
 * They are a list of their own, in the kit, because the history holds one date
 * for each puzzle: that of its best time. Counted from there, beating an old
 * time moved the date and left a hole in the streak, and a day on which only
 * slower times were set was no day at all. A puzzle put back in the pool keeps
 * its day either way, as it has since 322a101: solving something on Tuesday is
 * still something solved on Tuesday.
 */
export const { loadDays, rememberDay, streak, replaceDays, addDays } = daysWith(KEY.days, () =>
  Object.values(loadHistory()).flatMap(({ finished, bestAt }) => (finished && bestAt ? [bestAt] : [])),
);

/** Put a puzzle back in the unplayed pool, as the bin in the picker does. */
export function forgetPuzzle(history: History, id: PuzzleId): History {
  const next = { ...history };
  delete next[historyKey(id)];
  return next;
}

/** Puzzle numbers of this size and level never finished, or put back in the pool since. */
export function unplayedNumbers(
  history: History,
  id: Omit<PuzzleId, 'number'>,
  pool: number,
): number[] {
  const out: number[] = [];
  for (let number = 1; number <= pool; number++) {
    const record = history[historyKey({ ...id, number })];
    if (!record?.finished || record.released) out.push(number);
  }
  return out;
}

/**
 * Puzzle numbers of this board and belt with an unfinished game parked on them.
 *
 * They are offered by name under the belts and in Stats, so dealing one as the
 * next new puzzle hands the player their own half-played board and calls it
 * new. Kakuro picks from every number that is not finished, so it could.
 */
export function savedNumbers(id: Omit<PuzzleId, 'number'>): Set<number> {
  const out = new Set<number>();
  for (const save of unfinishedSaves()) {
    if (save.id.size === id.size && save.id.level === id.level) out.add(save.id.number);
  }
  return out;
}

/** How many of a size and level's puzzles are finished and still out of the pool. */
export function finishedCount(history: History, id: Omit<PuzzleId, 'number'>, pool: number): number {
  let done = 0;
  for (let number = 1; number <= pool; number++) {
    const record = history[historyKey({ ...id, number })];
    if (record?.finished && !record.released) done++;
  }
  return done;
}

/** Put a solved puzzle back in the pool, keeping its best time: what holding its row in Stats does. */
export function releasePuzzle(history: History, id: PuzzleId): History {
  const key = historyKey(id);
  const entry = history[key];
  if (!entry?.finished) return history;
  return { ...history, [key]: { ...entry, released: true } };
}

/**
 * Forget every puzzle of one board and belt, whatever its number, so the whole
 * pool is unplayed again — including numbers above the pool size now chosen.
 */
export function resetPool(history: History, pool: Omit<PuzzleId, 'number'>): History {
  const next: History = {};
  for (const [key, record] of Object.entries(history)) {
    const id = parsePuzzleId(key);
    if (id && id.size === pool.size && id.level === pool.level) continue;
    next[key] = record;
  }
  return next;
}

// --------------------------------------------------------------------- stats

export interface PoolStats {
  /** Puzzles of this board and belt opened or solved. */
  played: number;
  finished: number;
  /** The mean of their best times, or null before the first solve. */
  averageMs: number | null;
}

/** One board and belt, as Stats sums it, counting every record whatever the pool size now. */
export function poolStats(history: History, pool: Omit<PuzzleId, 'number'>): PoolStats {
  let played = 0;
  let finished = 0;
  let total = 0;
  for (const [key, record] of Object.entries(history)) {
    const id = parsePuzzleId(key);
    if (!id || id.size !== pool.size || id.level !== pool.level) continue;
    // Put back in the pool, so unplayed again — which is what the question
    // asked and what the count of what is left has always said. These two
    // used to disagree on one line: "4 played, 3 solved. 498 of 500 left."
    if (record.released) continue;
    played++;
    if (record.finished && record.bestMs !== undefined) {
      finished++;
      total += record.bestMs;
    }
  }
  return { played, finished, averageMs: finished > 0 ? Math.round(total / finished) : null };
}

export interface TotalStats {
  played: number;
  finished: number;
  averageMs: number | null;
  best: { id: PuzzleId; ms: number } | null;
  hints: number;
  checks: number;
  /** Puzzles solved per belt, indexed 1 to 6. */
  byLevel: number[];
}

/**
 * Everything played, across every board and belt, as killer-sudoku totals its
 * own. The streak is not here: it is kept day by day, beside the history
 * rather than read off it, so `streak()` is what Stats asks.
 */
export function totalStats(history: History): TotalStats {
  const out: TotalStats = {
    played: 0,
    finished: 0,
    averageMs: null,
    best: null,
    hints: 0,
    checks: 0,
    byLevel: new Array<number>(7).fill(0),
  };
  let total = 0;

  for (const [key, record] of Object.entries(history)) {
    const id = parsePuzzleId(key);
    if (!id) continue;
    /*
     * A puzzle put back in the pool counts as unplayed everywhere here, as it
     * does on the menu and in what is left of a pool. The one thing it does
     * not undo is the day it was solved on, which is the days' business now.
     */
    if (record.released) continue;
    out.played++;
    out.hints += record.allHints ?? record.hints ?? 0;
    out.checks += record.allChecks ?? record.checks ?? 0;
    if (!record.finished || record.bestMs === undefined) continue;
    out.finished++;
    total += record.bestMs;
    out.byLevel[id.level] = (out.byLevel[id.level] ?? 0) + 1;
    if (out.best === null || record.bestMs < out.best.ms) out.best = { id, ms: record.bestMs };
  }
  out.averageMs = out.finished > 0 ? Math.round(total / out.finished) : null;
  return out;
}

// --------------------------------------------------------------------- saves

/**
 * Unfinished games, newest first. Several are kept — putting one puzzle down
 * to start another is normal, and losing the first one for it is not.
 */
/** How many unfinished games are kept. The player is told when one has to go. */
export const MAX_SAVES = 12;

type SaveTable = Record<string, SavedGame>;

/**
 * The saved games, with anything left from an older id format brought into
 * the current one.
 *
 * A save is filed under `formatPuzzleId` of its id, and that format has
 * changed twice: the board size went into it, and the Classic/New letter came
 * out. A save written under an older one sits under a key the current code
 * cannot compute — `6-N49` against the `20-6-49` it now works out — so
 * `dropSave` deleted nothing, the toast said the game had gone, and the row
 * was back the moment the list redrew. It could not be picked up either:
 * with no `size` on its id there was no board to build, which is what
 * `undefined×undefined` in the picker was saying out loud.
 *
 * They are repaired rather than thrown away. The size is recoverable because
 * the save carries the whole puzzle and that has it, so a half-finished game
 * from an older build survives its own filing system.
 */
/**
 * A save with a body that can be played, not just an id that can be read.
 *
 * `filedAs` says which puzzle a save claims to be; this says whether there is
 * a game in it. Both are needed, and only one of them was being asked on the
 * way out of storage: a backup brought in from outside was checked to the
 * cell, while whatever this device had kept was handed over as it stood.
 *
 * So one damaged save was enough to end the app on that device, for good. The
 * menu counts the unfinished games on its way up, counting them reads every
 * save's solution, and a save with no solution in it threw before anything had
 * been drawn — a white screen, every launch, with the thing that could have
 * cleared it inside the app that would not start.
 */
function wholeSave(save: SavedGame, id: PuzzleId): boolean {
  const cells = id.size * id.size;
  return (
    Array.isArray(save.puzzle?.solution) &&
    save.puzzle.solution.length === cells &&
    /*
     * The grid itself, because Resume plays the one in the save rather than
     * searching the same number out again. A file anyone can edit could
     * otherwise put half a grid on the board.
     */
    save.puzzle.size === id.size &&
    Array.isArray(save.puzzle.runs) &&
    save.puzzle.runs.length > 0 &&
    save.puzzle.runs.every(
      (run) =>
        (run?.dir === 'across' || run?.dir === 'down') &&
        Number.isInteger(run.clue) &&
        Number.isInteger(run.sum) &&
        Array.isArray(run.cells) &&
        run.cells.every((cell) => Number.isInteger(cell) && cell >= 0 && cell < cells),
    ) &&
    Number.isInteger(save.puzzle.difficulty) &&
    save.puzzle.difficulty >= 1 &&
    save.puzzle.difficulty <= 6 &&
    Array.isArray(save.values) &&
    save.values.length === cells &&
    Array.isArray(save.marks) &&
    save.marks.length === cells
  );
}

function loadSaves(): SaveTable {
  const raw = read<SaveTable>(KEY.save, {});
  const table: SaveTable = {};
  let changed = false;

  for (const [key, save] of Object.entries(raw)) {
    const id = filedAs(save);
    if (!id) {
      // No size on the id and none on the puzzle either: there is no board
      // this could open, so there is nothing to keep.
      changed = true;
      continue;
    }

    // Filed under a real puzzle, but with nothing playable in it. Dropped
    // here, where one save is lost, rather than thrown at whatever reads it
    // next, where the app is.
    if (!wholeSave(save, id)) {
      changed = true;
      continue;
    }

    const proper = formatPuzzleId(id);
    const stale = save.id?.size === undefined;
    if (stale || proper !== key) changed = true;

    /*
     * Two old keys can land on one new one — the Classic and the New of a
     * number, back when those were different puzzles. Whichever was put down
     * last is the one still being played.
     */
    const sitting = table[proper];
    if (sitting) {
      changed = true;
      if ((sitting.savedAt ?? 0) >= (save.savedAt ?? 0)) continue;
    }
    table[proper] = stale ? { ...save, id } : save;
  }

  if (changed) write(KEY.save, table);
  return table;
}

/** The id a save should be filed under, or null if it cannot be worked out. */
function filedAs(save: SavedGame | null | undefined): PuzzleId | null {
  // Anything read back out of storage is only a shape until it is checked.
  const id = save?.id as Partial<PuzzleId> | undefined;
  const level = id?.level;
  const number = id?.number;
  const size = id?.size ?? save?.puzzle?.size;
  if (typeof size !== 'number' || !isSize(size)) return null;
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 6) return null;
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 1) return null;
  return { size, level: level as PuzzleId['level'], number };
}

export function loadSaveFor(id: PuzzleId): SavedGame | null {
  return loadSaves()[historyKey(id)] ?? null;
}

/**
 * A save only resumes if it is the same grid, the same size, and the same
 * length of marks and values. Anything else is a leftover from a rebuilt pack
 * or a truncated write, and starting clean is better than painting holes.
 */
export function saveFitsPuzzle(save: SavedGame | null, puzzle: Puzzle): SavedGame | null {
  if (!save) return null;
  const cells = puzzle.size * puzzle.size;
  if (save.puzzle.size !== puzzle.size) return null;
  if (save.puzzle.solution.length !== cells) return null;
  if (save.values.length !== cells || save.marks.length !== cells) return null;
  if (save.puzzle.solution.some((digit, i) => digit !== puzzle.solution[i])) return null;
  if (save.values.some((digit) => !Number.isInteger(digit) || digit < 0 || digit > 9)) return null;
  if (save.marks.some((mask) => !Number.isInteger(mask) || mask < 0 || mask > 0x1ff)) return null;
  return save;
}

export function unfinishedSaves(): SavedGame[] {
  return Object.values(loadSaves())
    .filter((save) => !saveComplete(save))
    .sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
}

function saveComplete(save: SavedGame): boolean {
  return save.puzzle.solution.every((digit, i) => digit === 0 || save.values[i] === digit);
}

export interface SaveResult {
  /** False when the browser refused it: a full quota, or private browsing. */
  stored: boolean;
  /** The game that had to go to make room, if there was one. */
  pushedOut: PuzzleId | null;
}

/**
 * Keep an unfinished game, and say which one had to go to make room for it.
 * Losing the oldest game without a word was the kind of thing a player only
 * finds out by missing it.
 */
/**
 * `savedAt` is the stamp to write it under, so that a caller can know its own
 * handiwork when it reads the table again. Any stamp the game itself carries
 * is ignored: a save planted with an old one would be the first thing pushed
 * out of the twelve.
 */
export function putSave(save: SavedGame, savedAt = Date.now()): SaveResult {
  const table = loadSaves();
  table[historyKey(save.id)] = { ...save, savedAt };

  const ordered = Object.entries(table).sort((a, b) => (b[1].savedAt ?? 0) - (a[1].savedAt ?? 0));
  const stored = write(KEY.save, Object.fromEntries(ordered.slice(0, MAX_SAVES)));
  const pushedOut = ordered.slice(MAX_SAVES);
  return {
    stored,
    // Nothing was written, so nothing was lost either: no word about a game
    // being pushed out when the table on the player's phone has not moved.
    pushedOut:
      stored && pushedOut.length > 0 ? (pushedOut[pushedOut.length - 1][1].id ?? null) : null,
  };
}

/**
 * The clock alone, over a stored game in the same position.
 *
 * What a copy of the game writes when nothing has changed in it since it last
 * read or wrote: the board it holds may be older than the stored one, and
 * writing that would undo whatever was played in the other copy. The time it
 * has been open is worth keeping all the same, so it is taken, and only when
 * the stored game stands in the same position and its clock is behind.
 */
export function saveClock(game: SavedGame): number | null {
  const table = loadSaves();
  const key = historyKey(game.id);
  const saved = table[key];
  if (!saved || saved.elapsedMs >= game.elapsedMs) return null;
  const same = (a: number[], b: number[]): boolean =>
    a.length === b.length && a.every((v, i) => v === b[i]);
  if (!same(saved.values, game.values) || !same(saved.marks, game.marks)) return null;
  const savedAt = Date.now();
  table[key] = { ...saved, elapsedMs: game.elapsedMs, savedAt };
  // The stamp it went in under, so the page can know its own handiwork when it
  // reads the table again; null when nothing was written at all.
  return write(KEY.save, table) ? savedAt : null;
}

/**
 * A short mark of everything the main page shows of the stored games and the
 * list of puzzles: which games are parked and when each was last written, and
 * which puzzles are finished or back in the pool. Two marks that match mean a
 * page drawn from the first is still the page the second would draw.
 */
export function pageMark(): string {
  const games = Object.entries(loadSaves())
    .map(([key, save]) => `${key}@${save.savedAt ?? 0}`)
    .sort()
    .join(',');
  const puzzles = Object.entries(loadHistory())
    .map(([key, record]) => `${key}:${record.finished ? 'f' : '-'}${record.released ? 'r' : ''}`)
    .sort()
    .join(',');
  return `${games}|${puzzles}`;
}

/** Whether a `storage` event from another copy of the game touched the saves. */
export function savesChanged(key: string | null): boolean {
  return key === null || key === KEY.save;
}

export function dropSave(id: PuzzleId): void {
  const table = loadSaves();
  delete table[historyKey(id)];
  write(KEY.save, table);
}

/** Throw away every unfinished game of one board and belt, as a reset from Stats does. */
export function dropSavesFor(pool: Omit<PuzzleId, 'number'>): number {
  const table = loadSaves();
  let dropped = 0;
  for (const [key, save] of Object.entries(table)) {
    if (save.id.size !== pool.size || save.id.level !== pool.level) continue;
    delete table[key];
    dropped++;
  }
  if (dropped > 0) write(KEY.save, table);
  return dropped;
}

// -------------------------------------------------------------------- backup

/*
 * Your data as a file you keep, in the same shape as the other DanDoku games'
 * backups. Everything lives in localStorage, which a browser can clear without
 * warning, so a file is the only real protection for a long history.
 *
 * Kakuro's differs in one field. Its grids are generated from their numbers,
 * and a new generator turns every number into a different grid — which is why
 * retireGeneratedPuzzles clears history and saves when the generator changes.
 * A backup records the generator it was made under, and one from another
 * generator brings back its settings only: its history and saves name grids
 * that no longer exist.
 *
 * The background photo is not in it — it stays on the device it was chosen on
 * — and neither is the puzzle cache, which is rebuilt as puzzles are played.
 */

export interface Backup {
  app: 'kakuro';
  version: 1;
  exportedAt: string;
  /** The generator the history and saves were made under. */
  generator: number;
  settings: Settings;
  history: History;
  /** The days a puzzle was solved on. */
  days: number[];
  saves: SavedGame[];
}

/** Everything worth keeping, in one object. */
export function exportBackup(): Backup {
  return {
    app: 'kakuro',
    version: 1,
    exportedAt: new Date().toISOString(),
    generator: GENERATOR_VERSION,
    settings: loadSettings(),
    history: loadHistory(),
    days: loadDays(),
    saves: Object.values(loadSaves()),
  };
}

export interface Restored {
  history: number;
  saves: number;
  /** Saved games in the file that were damaged and were left out. */
  damaged: number;
  /** True when the backup came from another generator and only its settings were taken. */
  settingsOnly: boolean;
  /** True when nothing in it would change, or did change, anything here. */
  nothingNew: boolean;
}

/**
 * A backup read end to end before a word of it is believed.
 *
 * Checked in full here, so that nothing downstream writes half of one: a file
 * from elsewhere is refused outright, since the player still has whatever
 * they had before it.
 */
function checkedBackup(raw: unknown): Partial<Backup> & { history: History; saves: SavedGame[]; damaged: number } {
  const data = raw as Partial<Backup> | null;
  if (!data || typeof data !== 'object' || data.app !== 'kakuro' || data.version !== 1) {
    throw new Error('That is not a Kakuro backup.');
  }
  if (typeof data.history !== 'object' || data.history === null || Array.isArray(data.history)) {
    throw new Error('That backup is damaged.');
  }
  /*
   * A damaged game is left out and the rest comes in. It used to refuse the
   * whole file, which is the one answer that helps nobody: the copy a player
   * saves from a game that will not start is saved precisely because one of
   * the games on that device is damaged, and refusing it hands back nothing
   * and keeps the broken device broken. Settings, times and the other games
   * are all still worth having.
   */
  const whole = (Array.isArray(data.saves) ? data.saves : []).filter((save) => {
    const id = filedAs(save);
    return id !== null && wholeSave(save, id);
  });
  const damaged = (Array.isArray(data.saves) ? data.saves.length : 0) - whole.length;
  return { ...data, history: filledIn(data.history), saves: whole, damaged };
}

/**
 * Restore a backup, replacing what is here. Checked in full before anything is
 * written, so a wrong or damaged file cannot leave storage half-overwritten.
 */
export function importBackup(raw: unknown): Restored {
  const data = checkedBackup(raw);
  const saves = data.saves;

  const settings = { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) };
  write(KEY.settings, settings);
  if (data.generator !== GENERATOR_VERSION) {
    return { history: 0, saves: 0, damaged: 0, settingsOnly: true, nothingNew: false };
  }

  const table: SaveTable = {};
  const newest = [...saves].sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0)).slice(0, MAX_SAVES);
  for (const save of newest) {
    const id = filedAs(save);
    if (id) table[formatPuzzleId(id)] = { ...save, id };
  }
  write(KEY.history, data.history);
  write(KEY.save, table);
  // Import replaces, this included. A file with no days in it was made by an
  // older version, and the days then come from the history that came with it.
  replaceDays(data.days);
  return {
    history: Object.keys(data.history).length,
    saves: Object.keys(table).length,
    damaged: data.damaged,
    settingsOnly: false,
    nothingNew: false,
  };
}

/**
 * One puzzle's record on two devices, put together.
 *
 * Finished on either is finished. The better time is the one kept, and the
 * hints, the checks and the date go with the run that set it, those being
 * facts about that run rather than about the puzzle. First opened is the
 * earlier of the two.
 *
 * Whether it has been put back in the pool is left as this device has it.
 * That is a choice someone made here, about what they want dealt next, and
 * games arriving from somewhere else do not get to make it again.
 */
function bestOf(mine: PuzzleRecord, theirs: PuzzleRecord): PuzzleRecord {
  const times = [mine.bestMs, theirs.bestMs].filter((ms): ms is number => typeof ms === 'number');
  const bestMs = times.length > 0 ? Math.min(...times) : undefined;
  const best = bestMs !== undefined && theirs.bestMs === bestMs ? theirs : mine;
  const opened = [mine.startedAt, theirs.startedAt].filter((at): at is number => typeof at === 'number');

  /*
   * The larger of the two totals, which is the best this can be told: a round
   * played on one device and a round played on the other are different rounds,
   * but the same round synced both ways is one round, and adding them would
   * count it twice. Erring low is the kinder error here.
   */
  const most = (ours?: number, best?: number, theirsAll?: number, theirsBest?: number): number | undefined => {
    const counts = [ours ?? best, theirsAll ?? theirsBest].filter((n): n is number => typeof n === 'number');
    return counts.length > 0 ? Math.max(...counts) : undefined;
  };

  return {
    ...mine,
    finished: mine.finished || theirs.finished,
    startedAt: opened.length > 0 ? Math.min(...opened) : undefined,
    bestMs,
    bestAt: best.bestAt,
    hints: best.hints,
    checks: best.checks,
    allHints: most(mine.allHints, mine.hints, theirs.allHints, theirs.hints),
    allChecks: most(mine.allChecks, mine.checks, theirs.allChecks, theirs.checks),
  };
}

/** Whether this device has ever been given a look of its own. */
function settingsAreUntouched(): boolean {
  const stored = localStorage.getItem(KEY.settings);
  if (stored === null) return true;
  return JSON.stringify(loadSettings()) === JSON.stringify(DEFAULT_SETTINGS);
}

/*
 * Games arriving from another address are added to what is here.
 *
 * Import replaces, which is the right answer for a file somebody picked in
 * Settings: they chose that file over what they had, with a dialog in front
 * of them saying so. A link is not that. It can be months old, followed from
 * a bookmark or an old home screen long after the games on this device became
 * the newer ones, and the games it carries are a copy of a device as it was
 * the day the link was made.
 *
 * So the two are put together, and nothing that arrives can take away
 * anything that is here. Only a device with no look of its own takes the one
 * that arrives, a theme and a keypad side being the sort of thing somebody
 * sets once and would not expect a link to change.
 */
interface Merge {
  settings: Settings | null;
  history: History;
  saves: SaveTable;
  puzzles: number;
  games: number;
  /** Games in the link that were damaged and were left out. */
  damaged: number;
  /** The days the other device solved something on. */
  days: number[];
  settingsOnly: boolean;
  /** The newest moment stamped on any game in the link, taken or not. */
  seen: number;
}

/**
 * The newest game this device has ever been offered in a link.
 *
 * A link is a copy of another device, and opening the same one twice offers
 * the same games twice. Once they have been offered, the player's answer to
 * them stands: a game they took and then gave up on, or dropped from the
 * resume list, is not a game to hand back on the next visit. Only something
 * stamped later than anything seen before is news.
 */
function gamesSeenUpTo(): number {
  const at = read<number>(KEY.taken, 0);
  return typeof at === 'number' ? at : 0;
}

/**
 * Which of two copies of one puzzle has more play in it.
 *
 * Not which was saved later. Two devices do not share a clock, and a board
 * can be stamped afresh for having been looked at: opening a puzzle starts
 * its timer, and leaving the page writes it down again, so a glance at an old
 * grid gives it today's date. Time at the board is the thing that was
 * actually earned, and the stamp only settles a tie.
 */
function furtherOn(mine: SavedGame, theirs: SavedGame): boolean {
  const ours = mine.elapsedMs ?? 0;
  const yours = theirs.elapsedMs ?? 0;
  if (ours !== yours) return yours > ours;
  return (theirs.savedAt ?? 0) > (mine.savedAt ?? 0);
}

/**
 * What a link would make of this device, worked out without touching it, so
 * that the same answer can be looked at before it is taken.
 */
function planMerge(data: ReturnType<typeof checkedBackup>): Merge {
  // Null where the look would not change: a device with no look of its own
  // takes the one that arrives, but a link carrying the same look as this
  // device already has is not bringing anything.
  const offered = settingsAreUntouched() && data.settings ? { ...DEFAULT_SETTINGS, ...data.settings } : null;
  const settings = offered && JSON.stringify(offered) !== JSON.stringify(loadSettings()) ? offered : null;
  if (data.generator !== GENERATOR_VERSION) {
    return { settings, history: {}, saves: {}, puzzles: 0, games: 0, damaged: 0, days: [], settingsOnly: true, seen: 0 };
  }

  const history = loadHistory();
  let puzzles = 0;
  for (const [key, theirs] of Object.entries(data.history)) {
    const mine = history[key];
    const merged = mine ? bestOf(mine, theirs) : theirs;
    if (JSON.stringify(merged) !== JSON.stringify(mine)) puzzles += 1;
    history[key] = merged;
  }

  const table = loadSaves();
  const already = gamesSeenUpTo();
  let seen = already;
  let games = 0;
  for (const save of data.saves) {
    const id = filedAs(save);
    if (!id) continue;
    const key = formatPuzzleId(id);
    seen = Math.max(seen, save.savedAt ?? 0);
    // Offered before, and answered before.
    if ((save.savedAt ?? 0) <= already) continue;
    /*
     * A puzzle solved on either side is solved, and solving one here throws
     * its half-done board away. A copy of that board, still sitting on the
     * address this link came from, is not a game to resume: taking it would
     * stand a finished puzzle back up in the menu as something still open,
     * and on a phone that still has the old app installed it would do it
     * again on every launch. Unless it has been put back in the pool here,
     * where a game in progress is the whole point of putting it back.
     */
    const record = history[key];
    if (record?.finished && record.released !== true) continue;
    const mine = table[key];
    if (mine && !furtherOn(mine, save)) continue;
    table[key] = { ...save, id };
    games += 1;
  }

  const newest = Object.entries(table)
    .sort(([, a], [, b]) => (b.savedAt ?? 0) - (a.savedAt ?? 0))
    .slice(0, MAX_SAVES);

  return {
    settings,
    history,
    saves: Object.fromEntries(newest),
    puzzles,
    games,
    damaged: data.damaged,
    days: Array.isArray(data.days) ? data.days : [],
    settingsOnly: false,
    seen,
  };
}

function totalled(plan: Merge): Restored {
  return {
    history: plan.puzzles,
    saves: plan.games,
    damaged: plan.damaged,
    settingsOnly: plan.settingsOnly,
    nothingNew: plan.puzzles === 0 && plan.games === 0 && plan.settings === null,
  };
}

/**
 * What a link holds for this device, answered without taking it in.
 *
 * A device that still has the game installed at the address a link came from
 * opens one on every launch, and asking every time whether to add games it
 * already has is a question with one answer. Asked of the same link twice,
 * this says nothing is new the second time.
 */
export function arrivingGames(raw: unknown): Restored {
  return totalled(planMerge(checkedBackup(raw)));
}

/**
 * Games arriving from another address, taken in. The plan above, written
 * down: history and games together, settings only on a device with no look
 * of its own.
 */
export function mergeBackup(raw: unknown): Restored {
  const plan = planMerge(checkedBackup(raw));
  if (plan.settings) write(KEY.settings, plan.settings);
  if (!plan.settingsOnly) {
    saveHistory(plan.history);
    write(KEY.save, plan.saves);
    // A link adds, so the days of both devices stand.
    addDays(plan.days);
    // Everything this link held counts as offered, whether it was taken or
    // not, so that the same link cannot keep offering it.
    if (plan.seen > 0) write(KEY.taken, plan.seen);
  }
  return totalled(plan);
}

// --------------------------------------------------------------------- cache

/**
 * Generated puzzles, kept so that replaying a number is instant rather than
 * another few seconds of searching. Small enough to be cheap, big enough that
 * going back to the puzzle you just closed is free.
 */
const MAX_CACHE = 24;

type CacheTable = Record<string, Puzzle>;

export function cachedPuzzle(id: PuzzleId): Puzzle | null {
  return read<CacheTable>(KEY.cache, {})[historyKey(id)] ?? null;
}

export function cachePuzzle(id: PuzzleId, puzzle: Puzzle): void {
  const table = read<CacheTable>(KEY.cache, {});
  const key = historyKey(id);
  delete table[key];
  table[key] = puzzle;
  const keys = Object.keys(table);
  if (keys.length > MAX_CACHE) for (const extra of keys.slice(0, keys.length - MAX_CACHE)) delete table[extra];
  write(KEY.cache, table);
}

/**
 * Puzzles made by an older generator no longer exist: the same number now
 * produces a different grid. Rather than leave saves and history pointing at
 * grids nobody can open again, they are cleared out on the first run after a
 * generator change.
 *
 * Returns how many played puzzles were forgotten, so it can be said out loud
 * rather than happening silently.
 */
export function retireGeneratedPuzzles(): number {
  const stored = read<number>(KEY.generator, 0);
  if (stored === GENERATOR_VERSION) return 0;
  write(KEY.generator, GENERATOR_VERSION);
  if (stored === 0) return 0; // first run on this device; nothing to retire

  const history = loadHistory();
  let forgotten = 0;
  for (const key of Object.keys(history)) {
    if (history[key].finished || history[key].startedAt) forgotten++;
    delete history[key];
  }
  saveHistory(history);
  write(KEY.save, {});
  write(KEY.cache, {});

  return forgotten;
}

// ------------------------------------------------------------- shared links

/**
 * A link that opens one particular puzzle. The number names a seed, and the
 * link carries the generator that produced it — the same number from an older
 * generator is a different grid.
 */
export function puzzleLink(id: PuzzleId, href = window.location.href): string {
  const url = new URL(href);
  url.hash = '';
  url.searchParams.set('p', formatPuzzleId(id));
  url.searchParams.set('g', String(GENERATOR_VERSION));
  return url.toString();
}

export type PuzzleLink =
  | { ok: true; id: PuzzleId }
  | { ok: false; reason: 'stale-generator' };

/** Parse `p` / `g` off a URL. Missing `g` on a New link means generator 1. */
export function parsePuzzleLink(href: string, generation = GENERATOR_VERSION): PuzzleLink | null {
  const url = new URL(href, 'https://dandoku.com/kakuro/');
  const raw = url.searchParams.get('p');
  if (!raw) return null;
  const id = parsePuzzleId(raw);
  if (!id) return null;
  const rawGeneration = url.searchParams.get('g');
  const madeBy = rawGeneration === null ? 1 : Number(rawGeneration);
  if (!Number.isInteger(madeBy) || madeBy !== generation) return { ok: false, reason: 'stale-generator' };
  return { ok: true, id };
}

export function linkedPuzzle(): PuzzleLink | null {
  return parsePuzzleLink(window.location.href);
}

/** Take the puzzle out of the address bar, so a reload does not reopen it. */
export function clearPuzzleLink(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('p') && !url.searchParams.has('g')) return;
  url.searchParams.delete('p');
  url.searchParams.delete('g');
  window.history.replaceState(null, '', url.toString());
}
