// Saves written by an older build, and whether they can still be thrown away.
import assert from 'node:assert/strict';
import test from 'node:test';

import { GENERATOR_VERSION, generatePuzzle } from '../src/core/generator.ts';
import { dayNumber } from '../src/kit/days.ts';
import {
  DEFAULT_SETTINGS,
  amendHistory,
  dropSave,
  pageMark,
  recordStart,
  saveClock,
  savesChanged,
  withFinish,
  dropSavesFor,
  exportBackup,
  finishedCount,
  importBackup,
  loadDays,
  loadHistory,
  loadSettings,
  MAX_SAVES,
  arrivingGames,
  mergeBackup,
  nextTheme,
  poolStats,
  putSave,
  recordFinish,
  releasePuzzle,
  resetPool,
  saveHistory,
  savedNumbers,
  saveSettings,
  streak,
  totalStats,
  unfinishedSaves,
  unplayedNumbers,
} from '../src/game/storage.ts';

// A minimal localStorage, since node has none. `refusing` is a phone with no
// room left, which throws on every write.
const store = new Map<string, string>();
let refusing = false;
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (refusing) throw new DOMException('quota', 'QuotaExceededError');
    store.set(k, v);
  },
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};

const KEY = 'kk:v1:save';
const puzzle = generatePuzzle({ size: 9, level: 1, number: 1 });

const saveBody = (extra: Record<string, unknown>) => ({
  puzzle,
  values: new Array(81).fill(0),
  marks: new Array(81).fill(0),
  elapsedMs: 1000,
  hints: 0,
  checks: 0,
  savedAt: 1,
  ...extra,
});

test('a save from the first id format can still be thrown away', () => {
  /*
   * What the picker was showing as `undefined×undefined`: filed under the
   * original `level-Nnumber` key, with an id that has no size on it. The
   * current code works out `undefined-1-49` for that save and deletes
   * nothing, so the game came back the moment the list redrew.
   */
  store.clear();
  store.set(
    KEY,
    JSON.stringify({
      '1-N49': saveBody({ id: { level: 1, number: 49, source: 'new' } }),
    }),
  );

  const [listed] = unfinishedSaves();
  assert.ok(listed, 'the old save should still be listed');
  assert.equal(listed.id.size, 9, 'the size is recovered from the puzzle');

  dropSave(listed.id);
  assert.equal(unfinishedSaves().length, 0, 'and it actually goes');
});

test('a save from the second id format is re-filed too', () => {
  store.clear();
  store.set(
    KEY,
    JSON.stringify({
      '9-1-N7': saveBody({ id: { size: 9, level: 1, number: 7, source: 'new' } }),
    }),
  );

  const [listed] = unfinishedSaves();
  dropSave(listed.id);
  assert.equal(unfinishedSaves().length, 0);
});

test('when two old keys land on one, the one played last survives', () => {
  store.clear();
  store.set(
    KEY,
    JSON.stringify({
      '1-49': saveBody({ id: { level: 1, number: 49, source: 'classic' }, savedAt: 10, elapsedMs: 111 }),
      '1-N49': saveBody({ id: { level: 1, number: 49, source: 'new' }, savedAt: 20, elapsedMs: 222 }),
    }),
  );

  const saves = unfinishedSaves();
  assert.equal(saves.length, 1);
  assert.equal(saves[0].elapsedMs, 222);
});

test('a save with no size anywhere is dropped rather than listed forever', () => {
  store.clear();
  store.set(
    KEY,
    JSON.stringify({ '1-N3': { id: { level: 1, number: 3 }, values: [], marks: [] } }),
  );
  assert.equal(unfinishedSaves().length, 0);
});

test('current saves are untouched, and deleting one leaves the rest', () => {
  store.clear();
  for (const number of [1, 2, 3]) {
    putSave({
      id: { size: 9, level: 1, number },
      puzzle,
      values: new Array(81).fill(0),
      marks: new Array(81).fill(0),
      elapsedMs: 0,
      hints: 0,
      checks: 0,
    });
  }
  assert.equal(unfinishedSaves().length, 3);
  dropSave({ size: 9, level: 1, number: 2 });
  const left = unfinishedSaves().map((s) => s.id.number).sort();
  assert.deepEqual(left, [1, 3]);
});

test('the thirteenth unfinished game pushes the oldest out, and says which', () => {
  store.clear();
  const game = (number: number, savedAt: number) => ({
    id: { size: 9, level: 1, number },
    puzzle,
    values: new Array(81).fill(0),
    marks: new Array(81).fill(0),
    elapsedMs: 1000,
    hints: 0,
    checks: 0,
    savedAt,
  });

  // Planted with stamps of their own: putSave writes them all in the same
  // millisecond, and then which one is oldest is anybody's guess.
  const planted: Record<string, unknown> = {};
  for (let number = 1; number <= MAX_SAVES; number++) planted[`9-1-${number}`] = game(number, 1000 + number);
  store.set(KEY, JSON.stringify(planted));
  assert.equal(unfinishedSaves().length, MAX_SAVES);

  const { pushedOut } = putSave(game(MAX_SAVES + 1, 0));
  assert.equal(pushedOut?.number, 1, 'the oldest is the one that goes, and it is named');
  assert.equal(unfinishedSaves().length, MAX_SAVES);
  assert.ok(
    !unfinishedSaves().some((save) => save.id.number === 1),
    'and it is really gone',
  );
});

/*
 * A damaged save is dropped on the way out of storage, because the thing that
 * reads it next is the menu, and the menu is the app: one save with no
 * solution in it threw before a single pixel had been drawn, which on a phone
 * is a white screen on every launch and no way back from inside the app.
 */
test('a save that cannot be played is dropped rather than handed out', () => {
  store.clear();
  // A solution with a digit still to be written in, so it counts as unfinished.
  const answer = new Array(81).fill(0);
  answer[0] = 5;
  const sound = {
    id: { size: 9, level: 1, number: 7 },
    puzzle: {
      size: 9,
      solution: answer,
      // A grid, not only an answer: Resume plays the one in the save.
      runs: [{ dir: 'across', clue: 0, cells: [0], sum: 5 }],
      difficulty: 1,
      seed: 1,
      rating: 1,
    },
    values: new Array(81).fill(0),
    marks: new Array(81).fill(0),
    elapsedMs: 0,
    hints: 0,
    checks: 0,
    savedAt: 2,
  };
  const damaged = {
    '9-1-1': { id: { size: 9, level: 1, number: 1 }, values: [], marks: [], savedAt: 1 },
    '9-1-2': { id: { size: 9, level: 1, number: 2 }, puzzle: { size: 9 }, values: [], marks: [], savedAt: 1 },
    '9-1-3': { id: { size: 9, level: 1, number: 3 }, puzzle: { size: 9, solution: new Array(81).fill(0) }, savedAt: 1 },
    // Whole but for the grid in it, which Resume would have put on the board.
    '9-1-4': { ...sound, id: { size: 9, level: 1, number: 4 }, puzzle: { size: 9, solution: answer, runs: [] } },
    '9-1-7': sound,
  };
  localStorage.setItem('kk:v1:save', JSON.stringify(damaged));

  const left = unfinishedSaves();
  assert.deepEqual(left.map((save) => save.id.number), [7], 'only the playable one survives');
  // And the store is rewritten, so the damage is gone rather than read again.
  assert.deepEqual(Object.keys(JSON.parse(store.get('kk:v1:save') ?? '{}')), ['9-1-7']);
});

test('a save table that is not a table at all leaves the menu standing', () => {
  store.clear();
  localStorage.setItem('kk:v1:save', JSON.stringify({ '9-1-1': null, '9-1-2': 4, '9-1-3': 'no' }));
  assert.deepEqual(unfinishedSaves(), []);
});

// ------------------------------------------------------------------ merging

/** A backup of one device, in the shape a link carries. */
function backupOf(
  history: Record<string, unknown>,
  saves: unknown[] = [],
  settings: Record<string, unknown> = {},
): unknown {
  return {
    app: 'kakuro',
    version: 1,
    exportedAt: new Date().toISOString(),
    generator: GENERATOR_VERSION,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    history,
    saves,
  };
}

function aSave(number: number, savedAt: number) {
  const id = { size: 9 as const, level: 1 as const, number };
  const puzzle = generatePuzzle(id);
  return {
    id,
    puzzle,
    values: new Array(81).fill(0),
    marks: new Array(81).fill(0),
    elapsedMs: savedAt,
    hints: 0,
    checks: 0,
    savedAt,
  };
}

/*
 * A link can be months old and followed long after the games on this device
 * became the newer ones, so what it carries is added rather than imposed.
 */
test('a better time arriving wins, and a worse one changes nothing', () => {
  store.clear();
  saveHistory({ '9-1-1': { finished: true, bestMs: 90_000, bestAt: 10, hints: 2, checks: 1 } });

  const quicker = mergeBackup(backupOf({ '9-1-1': { finished: true, bestMs: 61_000, bestAt: 20, hints: 0, checks: 0 } }));
  assert.equal(quicker.history, 1);
  let entry = loadHistory()['9-1-1']!;
  assert.equal(entry.bestMs, 61_000);
  // The hints and checks belong to the run that set the time, not the puzzle.
  assert.equal(entry.hints, 0);
  assert.equal(entry.bestAt, 20);

  const slower = mergeBackup(backupOf({ '9-1-1': { finished: true, bestMs: 99_000, bestAt: 30, hints: 9, checks: 9 } }));
  entry = loadHistory()['9-1-1']!;
  assert.equal(entry.bestMs, 61_000, 'the slower time did not take the row');
  assert.equal(entry.hints, 0);
  /*
   * The totals are the one thing it does move: the other device has solved it
   * with nine hints, and the larger of the two counts is the best either side
   * can tell. Taking the larger is also what lets two devices settle, since
   * asking twice gives the same answer.
   */
  assert.equal(entry.allHints, 9);
  assert.equal(slower.history, 1, 'which is a change, and said to be one');
  assert.equal(mergeBackup(backupOf({ '9-1-1': { finished: true, bestMs: 99_000, bestAt: 30, hints: 9, checks: 9 } })).history, 0,
    'and the same link again brings nothing');
});

test('finished on either side stays finished, and new puzzles are added', () => {
  store.clear();
  saveHistory({ '9-1-1': { finished: false, startedAt: 500 } });
  const brought = mergeBackup(
    backupOf({
      '9-1-1': { finished: true, bestMs: 70_000, startedAt: 900 },
      '9-1-2': { finished: true, bestMs: 50_000 },
    }),
  );

  assert.equal(brought.history, 2);
  const history = loadHistory();
  assert.equal(history['9-1-1']?.finished, true);
  assert.equal(history['9-1-1']?.startedAt, 500, 'first opened is the earlier of the two');
  assert.equal(history['9-1-2']?.bestMs, 50_000);
});

test('a puzzle put back in the pool here stays put back', () => {
  store.clear();
  saveHistory({ '9-1-1': { finished: true, released: true, bestMs: 80_000 } });
  mergeBackup(backupOf({ '9-1-1': { finished: true, released: false, bestMs: 80_000 } }));
  assert.equal(loadHistory()['9-1-1']?.released, true, 'a choice made on this device is not undone');
});

test('the game in progress that was saved later is the one kept', () => {
  store.clear();
  // Planted rather than put, since putSave stamps the moment it writes.
  localStorage.setItem(
    'kk:v1:save',
    JSON.stringify({ '9-1-4': aSave(4, 2_000), '9-1-5': aSave(5, 1_000) }),
  );

  const brought = mergeBackup(backupOf({}, [aSave(4, 1_500), aSave(5, 3_000), aSave(6, 500)]));
  // 4 arrived older and is refused; 5 arrived newer; 6 is new here.
  assert.equal(brought.saves, 2);
  const table = Object.fromEntries(unfinishedSaves().map((save) => [save.id.number, save.savedAt]));
  assert.equal(table[4], 2_000, 'the older copy of 4 did not land on the newer one');
  assert.equal(table[5], 3_000);
  assert.equal(table[6], 500);
});

/*
 * The case that bit the hub: solved here, still half done there, and every
 * launch of the old app offered to resume a puzzle that was already won.
 */
test('a half-done copy of a puzzle solved here is not offered as a game to resume', () => {
  store.clear();
  saveHistory({ '9-1-4': { finished: true, bestMs: 61_000 } });
  const brought = mergeBackup(backupOf({ '9-1-4': { finished: false, startedAt: 10 } }, [aSave(4, 9_000)]));

  assert.equal(brought.saves, 0);
  assert.deepEqual(unfinishedSaves(), [], 'a solved puzzle did not come back as an open game');
  assert.equal(loadHistory()['9-1-4']?.finished, true);
});

test('a puzzle put back in the pool here does take an arriving game in progress', () => {
  store.clear();
  saveHistory({ '9-1-4': { finished: true, released: true, bestMs: 61_000 } });
  const brought = mergeBackup(backupOf({ '9-1-4': { finished: true, released: true } }, [aSave(4, 9_000)]));

  assert.equal(brought.saves, 1, 'back in the pool means a game in progress is the point');
  assert.equal(unfinishedSaves().length, 1);
});

test('the same link twice brings nothing the second time, and is not worth asking about', () => {
  store.clear();
  const link = backupOf({ '9-1-4': { finished: false, startedAt: 10 } }, [aSave(4, 5_000)]);

  const first = mergeBackup(link);
  assert.equal(first.saves, 1);
  assert.equal(first.nothingNew, false);

  const again = arrivingGames(link);
  assert.equal(again.nothingNew, true, 'nothing in it this device has not been offered');
  assert.equal(mergeBackup(link).saves, 0);
});

/*
 * A game given up on and dropped from the resume list must not be handed back
 * by the next visit to the address the link came from.
 */
test('a game dropped after it arrived does not come back', () => {
  store.clear();
  const link = backupOf({ '9-1-4': { finished: false } }, [aSave(4, 5_000)]);
  mergeBackup(link);
  assert.equal(unfinishedSaves().length, 1);

  dropSave({ size: 9, level: 1, number: 4 });
  mergeBackup(link);
  assert.deepEqual(unfinishedSaves(), [], 'the player answered that one already');
});

/*
 * Two devices do not share a clock, and opening a puzzle to look at it writes
 * the board down again with today's date. Time at the board is what was
 * earned.
 */
test('the copy with more play in it wins, whatever the stamps say', () => {
  store.clear();
  const played = aSave(4, 1_000);
  played.elapsedMs = 500_000;
  localStorage.setItem('kk:v1:save', JSON.stringify({ '9-1-4': played }));

  // Stamped later, but barely played: a grid glanced at and left behind.
  const glanced = aSave(4, 9_000_000);
  glanced.elapsedMs = 45_000;
  mergeBackup(backupOf({}, [glanced]));
  assert.equal(unfinishedSaves()[0]?.elapsedMs, 500_000, 'a glance does not undo ten minutes');

  // One genuinely played on does come over, stamped earlier or not.
  store.clear();
  localStorage.setItem('kk:v1:save', JSON.stringify({ '9-1-4': played }));
  const carriedOn = aSave(4, 2_000);
  carriedOn.elapsedMs = 900_000;
  mergeBackup(backupOf({}, [carriedOn]));
  assert.equal(unfinishedSaves()[0]?.elapsedMs, 900_000);
});

test('what a link holds can be read without taking it in', () => {
  store.clear();
  const link = backupOf({ '9-1-4': { finished: true, bestMs: 61_000 } }, [aSave(5, 5_000)]);

  const looking = arrivingGames(link);
  assert.deepEqual(looking, { history: 1, saves: 1, damaged: 0, settingsOnly: false, nothingNew: false });
  assert.deepEqual(Object.keys(loadHistory()), [], 'looking changed nothing');
  assert.deepEqual(unfinishedSaves(), []);
});

test('a device with a look of its own keeps it, a fresh one takes what arrives', () => {
  store.clear();
  mergeBackup(backupOf({}, [], { theme: 'night', keypadSide: 'right' }));
  assert.equal(loadSettings().theme, 'night', 'nothing had been set here, so the link dressed it');

  const mine = loadSettings();
  mine.theme = 'contrast';
  saveSettings(mine);
  mergeBackup(backupOf({}, [], { theme: 'day', keypadSide: 'left' }));
  assert.equal(loadSettings().theme, 'contrast', 'a theme chosen here is not changed by a link');
});

test('a link from an older generator brings nothing but its settings', () => {
  store.clear();
  const stale = backupOf({ '9-1-1': { finished: true } }) as { generator: number };
  stale.generator = GENERATOR_VERSION + 1;
  const brought = mergeBackup(stale);
  assert.equal(brought.settingsOnly, true);
  assert.deepEqual(Object.keys(loadHistory()), []);
});

test('a link from another game is refused, and a damaged game in one is left behind', () => {
  store.clear();
  saveHistory({ '9-1-1': { finished: true } });
  assert.throws(() => mergeBackup({ app: 'sudoku' }), /not a Kakuro backup/);
  assert.deepEqual(Object.keys(loadHistory()), ['9-1-1'], 'and nothing here was touched');

  // One game in it is damaged and the other is not. The whole link used to be
  // refused for it, times and all.
  const link = backupOf({ '9-1-2': { finished: true, bestMs: 61_000 } }, [
    { id: { size: 9, level: 1, number: 1 }, values: [], marks: [] } as unknown as ReturnType<typeof aSave>,
    aSave(4, 5_000),
  ]);
  const brought = mergeBackup(link);
  assert.equal(brought.damaged, 1);
  assert.equal(brought.saves, 1, 'the whole one came over');
  assert.deepEqual(
    unfinishedSaves().map((save) => save.id.number),
    [4],
  );
  assert.equal(loadHistory()['9-1-2']?.bestMs, 61_000, 'and so did the times');
});

// ------------------------------------------------------------------ backups

const seed = (): void => {
  store.clear();
  saveSettings({ ...DEFAULT_SETTINGS, theme: 'night', poolSize: 2500 });
  saveHistory({ '9-1-1': { finished: true, bestMs: 61000 }, '9-1-2': { finished: false, startedAt: 5 } });
  putSave({ id: { size: 9, level: 1, number: 3 }, ...saveBody({}) } as Parameters<typeof putSave>[0]);
};

test('a backup restores history, settings and unfinished games', () => {
  seed();
  const backup = JSON.parse(JSON.stringify(exportBackup()));
  assert.equal(backup.app, 'kakuro');
  assert.equal(backup.generator, GENERATOR_VERSION);

  store.clear();
  const restored = importBackup(backup);
  assert.deepEqual(restored, { history: 2, saves: 1, damaged: 0, settingsOnly: false, nothingNew: false });
  assert.equal(loadSettings().theme, 'night');
  assert.equal(loadSettings().poolSize, 2500);
  assert.equal(loadHistory()['9-1-1']?.bestMs, 61000);
  assert.deepEqual(
    unfinishedSaves().map((save) => save.id.number),
    [3],
  );
});

test('a file that is not a backup is refused and nothing is written', () => {
  seed();
  const before = new Map(store);
  assert.throws(() => importBackup({ app: 'killer-sudoku', version: 1, history: {} }), /not a Kakuro backup/);
  assert.throws(() => importBackup('hello'), /not a Kakuro backup/);
  assert.deepEqual(new Map(store), before);
});

test('a damaged game in a backup is left out and the rest comes in', () => {
  /*
   * The copy a player saves from a game that will not start is saved because
   * one of the games on that device is damaged. Refusing the file for it hands
   * back nothing and leaves the device as it was, so the file comes in without
   * that game and the player is told how many stayed out.
   */
  seed();
  const damaged = JSON.parse(JSON.stringify(exportBackup()));
  damaged.saves[0].values = [1, 2, 3];
  store.clear();
  const restored = importBackup(damaged);
  assert.deepEqual(restored, { history: 2, saves: 0, damaged: 1, settingsOnly: false, nothingNew: false });
  assert.equal(loadSettings().theme, 'night', 'the settings came in');
  assert.equal(loadHistory()['9-1-1']?.bestMs, 61000, 'and the times');
  assert.deepEqual(unfinishedSaves(), []);
});

test('a backup from another generator brings back settings only', () => {
  seed();
  const old = { ...JSON.parse(JSON.stringify(exportBackup())), generator: GENERATOR_VERSION - 1 };
  store.clear();
  const restored = importBackup(old);
  assert.equal(restored.settingsOnly, true);
  assert.equal(loadSettings().theme, 'night');
  assert.deepEqual(loadHistory(), {});
  assert.deepEqual(unfinishedSaves(), []);
});

test('a pool size that is not on offer falls back to the default', () => {
  store.clear();
  saveSettings({ ...DEFAULT_SETTINGS, poolSize: 1000000 });
  assert.equal(loadSettings().poolSize, 500);
  saveSettings({ ...DEFAULT_SETTINGS, poolSize: 5000 });
  assert.equal(loadSettings().poolSize, 5000);
});

test('a keypad side that is not left or right falls back to left', () => {
  store.clear();
  saveSettings({ ...DEFAULT_SETTINGS, keypadSide: 'middle' as 'left' });
  assert.equal(loadSettings().keypadSide, 'left');
  saveSettings({ ...DEFAULT_SETTINGS, keypadSide: 'right' });
  assert.equal(loadSettings().keypadSide, 'right');
  assert.equal(loadSettings().undoNeedsHold, false);
});

// The moon on the bar: one button, three themes.
test('the toggle swaps day against the dark theme last in use', () => {
  assert.equal(nextTheme({ theme: 'day', darkTheme: 'night' }), 'night');
  assert.equal(nextTheme({ theme: 'night', darkTheme: 'night' }), 'day');
  /*
   * High contrast is a choice somebody made for a reason, and a tap that said
   * nothing about it must not spend it: it gives day, and day gives it back.
   */
  assert.equal(nextTheme({ theme: 'contrast', darkTheme: 'contrast' }), 'day');
  assert.equal(nextTheme({ theme: 'day', darkTheme: 'contrast' }), 'contrast');
});

test('a stored dark theme that is not a dark theme falls back to night', () => {
  store.clear();
  saveSettings({ ...DEFAULT_SETTINGS, darkTheme: 'day' as 'night' });
  assert.equal(loadSettings().darkTheme, 'night');
  saveSettings({ ...DEFAULT_SETTINGS, darkTheme: 'contrast' });
  assert.equal(loadSettings().darkTheme, 'contrast');
});

test('settings written before the toggle existed come back to the theme they are in', () => {
  store.clear();
  // All anyone had chosen then was the theme itself.
  store.set('kk:v1:settings', JSON.stringify({ theme: 'contrast' }));
  const settings = loadSettings();
  assert.equal(settings.darkTheme, 'contrast', 'High contrast is the dark theme in use, so it is the one to come back to');
  assert.equal(nextTheme(settings), 'day');
  assert.equal(nextTheme({ ...settings, theme: 'day' }), 'contrast', 'and not night, which nobody chose');

  store.set('kk:v1:settings', JSON.stringify({ theme: 'day' }));
  assert.equal(loadSettings().darkTheme, 'night', 'in daylight there is nothing to go on but the default');

  // A dark theme stored while the screen is in daylight is a real choice.
  store.set('kk:v1:settings', JSON.stringify({ theme: 'day', darkTheme: 'contrast' }));
  assert.equal(loadSettings().darkTheme, 'contrast');
});

test('a backup from before the toggle comes back in the theme it was taken in', () => {
  seed();
  const taken = JSON.parse(JSON.stringify(exportBackup())) as { settings: Record<string, unknown> };
  // What such a file held: the theme, and nothing about a dark one.
  taken.settings = { ...taken.settings, theme: 'contrast' };
  delete taken.settings.darkTheme;

  store.clear();
  importBackup(taken);
  const written = JSON.parse(store.get('kk:v1:settings') ?? '{}') as { darkTheme: string };
  assert.equal(written.darkTheme, 'night', 'a restore writes every default beside what the file holds');

  const settings = loadSettings();
  assert.equal(settings.darkTheme, 'contrast', 'and High contrast is what is on the screen');
  assert.equal(nextTheme(settings), 'day');
  assert.equal(nextTheme({ ...settings, theme: 'day' }), 'contrast', 'not the night the restore wrote');
});

// -------------------------------------------------------------------- stats

test('a released puzzle is back in the pool but keeps its best time, until it is solved again', () => {
  store.clear();
  const id = { size: 9 as const, level: 1 as const, number: 7 };
  let history = recordFinish(id, 90000, 1, 0);
  assert.equal(unplayedNumbers(history, { size: 9, level: 1 }, 10).includes(7), false);
  assert.equal(finishedCount(history, { size: 9, level: 1 }, 10), 1);

  history = amendHistory((stored) => releasePuzzle(stored, id));
  assert.equal(unplayedNumbers(history, { size: 9, level: 1 }, 10).includes(7), true);
  assert.equal(finishedCount(history, { size: 9, level: 1 }, 10), 0);
  assert.equal(history['9-1-7']?.bestMs, 90000);

  history = recordFinish(id, 95000, 0, 0);
  assert.equal(history['9-1-7']?.released, false);
  assert.equal(history['9-1-7']?.bestMs, 90000);
  assert.equal(unplayedNumbers(history, { size: 9, level: 1 }, 10).includes(7), false);
});

test('the totals count every board and belt, with the best and solves per belt', () => {
  const day = 86_400_000;
  const now = new Date(2026, 8, 15, 12).getTime();
  const history = {
    '9-1-1': { finished: true, bestMs: 60000, bestAt: now - 2 * 3_600_000, hints: 1, checks: 0 },
    '12-3-4': { finished: true, bestMs: 45000, bestAt: now - day, hints: 0, checks: 2 },
    '20-6-9': { finished: true, bestMs: 300000, bestAt: now - 3 * day, hints: 0, checks: 0 },
    '16-2-5': { finished: false, startedAt: now - day },
  };
  const totals = totalStats(history);
  assert.equal(totals.played, 4);
  assert.equal(totals.finished, 3);
  assert.equal(totals.averageMs, Math.round((60000 + 45000 + 300000) / 3));
  assert.deepEqual(totals.best, { id: { size: 12, level: 3, number: 4 }, ms: 45000 });
  assert.deepEqual([totals.byLevel[1], totals.byLevel[3], totals.byLevel[6], totals.byLevel[2]], [1, 1, 1, 0]);
  assert.equal(totals.hints, 1);
  assert.equal(totals.checks, 2);
});

test('beating an old time leaves the streak alone, and a slower day still counts', () => {
  /*
   * Both of these used to come off the history, which holds one date for each
   * puzzle: that of its best time. Beating a time on Thursday moved Tuesday's
   * date to Thursday and took Tuesday out of the streak, and a Wednesday spent
   * failing to beat it was never a day at all.
   */
  const day = 86_400_000;
  const now = new Date(2026, 8, 15, 12).getTime();
  store.clear();
  const id = { size: 9 as const, level: 1 as const, number: 1 };

  recordFinish(id, 60_000, 0, 0, now - 2 * day);
  recordFinish(id, 90_000, 0, 0, now - day);
  recordFinish(id, 50_000, 0, 0, now);
  assert.deepEqual(loadDays(), [dayNumber(now - 2 * day), dayNumber(now - day), dayNumber(now)]);
  assert.equal(streak(now), 3);
  assert.equal(loadHistory()['9-1-1']?.bestMs, 50_000, 'and the best time is still the best');
});

test('the days come back from a backup, and a link adds the other device\u2019s', () => {
  const day = 86_400_000;
  const now = new Date(2026, 8, 15, 12).getTime();
  store.clear();
  recordFinish({ size: 9, level: 1, number: 1 }, 60_000, 0, 0, now);
  const mine = JSON.parse(JSON.stringify(exportBackup()));
  assert.deepEqual(mine.days, [dayNumber(now)]);

  // A link from a device that played on the two days before.
  const theirs = JSON.parse(JSON.stringify(mine));
  theirs.days = [dayNumber(now - 2 * day), dayNumber(now - day)];
  mergeBackup(theirs);
  assert.equal(streak(now), 3, 'the days of both devices stand');

  // Import replaces, this included.
  importBackup(mine);
  assert.deepEqual(loadDays(), [dayNumber(now)]);
});

test('a board and belt is summed on its own, and resetting it takes its unfinished games with it', () => {
  store.clear();
  const history = {
    '9-1-1': { finished: true, bestMs: 60000, bestAt: 1 },
    '9-1-2': { finished: false, startedAt: 1 },
    '9-2-1': { finished: true, bestMs: 30000, bestAt: 1 },
  };
  assert.deepEqual(poolStats(history, { size: 9, level: 1 }), { played: 2, finished: 1, averageMs: 60000 });

  putSave({ id: { size: 9, level: 1, number: 2 }, ...saveBody({}) } as Parameters<typeof putSave>[0]);
  putSave({ id: { size: 9, level: 2, number: 3 }, ...saveBody({}) } as Parameters<typeof putSave>[0]);
  assert.deepEqual(Object.keys(resetPool(history, { size: 9, level: 1 })), ['9-2-1']);
  assert.equal(dropSavesFor({ size: 9, level: 1 }), 1);
  assert.deepEqual(
    unfinishedSaves().map((save) => `${save.id.level}-${save.id.number}`),
    ['2-3'],
  );
});

/*
 * An empty record says nothing a missing one would not, so it is left out
 * rather than stored. With one in storage the stats screen could not add up
 * its hints and went blank.
 */
test('an empty record in a link is left out, and the totals still add up', () => {
  store.clear();
  const brought = mergeBackup(
    backupOf({
      '9-1-2': null,
      '9-1-3': { finished: true, bestMs: 60_000, bestAt: 1, hints: 1, checks: 0 },
    }),
  );
  assert.equal(brought.history, 1, 'only the record that says something counted');
  assert.deepEqual(Object.keys(loadHistory()), ['9-1-3']);
  assert.equal(totalStats(loadHistory(), 1).hints, 1);
});

test('an empty record already in storage is read as though it were not there', () => {
  store.clear();
  localStorage.setItem(
    'kk:v1:history',
    JSON.stringify({ '9-1-2': null, '9-1-5': 'solved', '9-1-4': { finished: false, startedAt: 5 } }),
  );
  assert.deepEqual(Object.keys(loadHistory()), ['9-1-4']);
  assert.equal(totalStats(loadHistory(), 1).played, 1);
});

test('nobody’s keypad moves by itself: a store from before the setting plays on the right', () => {
  store.clear();
  // Everything a player had chosen, written before the keypad had a side of
  // its own: the digits on the right, and no word about the column.
  localStorage.setItem('kk:v1:settings', JSON.stringify({ theme: 'night', keypadSide: 'right', showTimer: false }));
  const old = loadSettings();
  assert.equal(old.landscapeSide, 'right', 'the column stays where it has always been');
  assert.equal(old.keypadSide, 'right', 'and what they did choose is untouched');
  assert.equal(old.theme, 'night');

  // A hand-edited or damaged store says something that is not a side.
  store.clear();
  localStorage.setItem('kk:v1:settings', JSON.stringify({ landscapeSide: 'middle' }));
  assert.equal(loadSettings().landscapeSide, 'right');

  // And a side that was chosen is kept.
  store.clear();
  localStorage.setItem('kk:v1:settings', JSON.stringify({ landscapeSide: 'left' }));
  assert.equal(loadSettings().landscapeSide, 'left');
});

test('the totals of hints and checks count every solved round, not only the best', () => {
  /*
   * The row in Stats shows the round that set the time, which is a fact about
   * that round. The totals above it are about the player, so a puzzle solved
   * three times has three rounds of hints in them. They used to be the sum of
   * the best rounds, so solving something twice with four hints and once with
   * none counted none at all.
   */
  store.clear();
  const id = { size: 9 as const, level: 1 as const, number: 1 };
  recordFinish(id, 200_000, 4, 1);
  recordFinish(id, 100_000, 0, 0);

  const record = loadHistory()['9-1-1']!;
  assert.equal(record.hints, 0, 'the best round took none');
  assert.equal(record.allHints, 4, 'and four were taken on the way to it');
  assert.equal(record.allChecks, 1);

  const totals = totalStats(loadHistory());
  assert.equal(totals.hints, 4);
  assert.equal(totals.checks, 1);
});

test('a record written before the totals existed counts its best round', () => {
  store.clear();
  saveHistory({ '9-1-1': { finished: true, bestMs: 60_000, bestAt: 1, hints: 3, checks: 2 } });
  assert.equal(totalStats(loadHistory()).hints, 3);

  // And the next solve adds to it rather than starting again from nothing.
  recordFinish({ size: 9, level: 1, number: 1 }, 90_000, 1, 1);
  assert.equal(loadHistory()['9-1-1']?.allHints, 4);
});

test('a number with a game parked on it is not dealt as a new one', () => {
  store.clear();
  const pool = { size: 9 as const, level: 1 as const };
  putSave({ id: { ...pool, number: 2 }, ...saveBody({}) } as Parameters<typeof putSave>[0]);
  assert.deepEqual([...savedNumbers(pool)], [2]);
  assert.deepEqual([...savedNumbers({ size: 12, level: 1 })], [], 'another board has its own');
});

// ------------------------------------------------- the same game open twice

test('a change here keeps what another copy of the game has recorded', () => {
  store.clear();
  const mine = { size: 9 as const, level: 1 as const, number: 1 };
  const theirs = { size: 9 as const, level: 1 as const, number: 2 };

  // This copy read the list when it opened, with nothing in it.
  const readAtStart = loadHistory();
  assert.deepEqual(Object.keys(readAtStart), []);
  // The other copy then solved a puzzle.
  recordFinish(theirs, 61_000, 0, 0);

  // Writing the copy in memory would put the list back as it was read and
  // take the other puzzle with it. Reading, changing and writing keeps both.
  const after = amendHistory((stored) => withFinish(stored, mine, 90_000, 1, 0));
  assert.deepEqual(Object.keys(after).sort(), ['9-1-1', '9-1-2']);
  assert.deepEqual(Object.keys(loadHistory()).sort(), ['9-1-1', '9-1-2']);
  assert.equal(after['9-1-2'].bestMs, 61_000);
});

test('a start that is already recorded writes nothing at all', () => {
  store.clear();
  const id = { size: 9 as const, level: 1 as const, number: 3 };
  const first = recordStart(id);
  const startedAt = first['9-1-3'].startedAt;
  // Another copy records a finish between the two starts.
  recordFinish({ size: 9, level: 1, number: 4 }, 12_000, 0, 0);
  const second = recordStart(id);
  assert.equal(second['9-1-3'].startedAt, startedAt, 'the first start stands');
  assert.ok(second['9-1-4'], 'and the other copy is still there');
});

test('a copy with nothing to say writes its clock, and only over the same board', () => {
  store.clear();
  const id = { size: 9 as const, level: 1 as const, number: 5 };
  const played = new Array(81).fill(0);
  played[10] = 2;
  const stored = { id, ...saveBody({ values: played.slice(), elapsedMs: 60_000, savedAt: 10 }) };
  store.set(KEY, JSON.stringify({ '9-1-5': stored }));

  // The same board, a clock further on: the time is taken, nothing else.
  saveClock({ id, puzzle, values: played.slice(), marks: new Array(81).fill(0), elapsedMs: 75_000, hints: 0, checks: 0 });
  const after = JSON.parse(store.get(KEY) ?? '{}')['9-1-5'];
  assert.equal(after.elapsedMs, 75_000);
  assert.deepEqual(after.values, played);

  // A clock behind the stored one changes nothing.
  saveClock({ id, puzzle, values: played.slice(), marks: new Array(81).fill(0), elapsedMs: 5_000, hints: 0, checks: 0 });
  assert.equal(JSON.parse(store.get(KEY) ?? '{}')['9-1-5'].elapsedMs, 75_000);

  /*
   * And an older board, which is the copy that has been sitting in a forgotten
   * tab: its clock is ahead, but writing it would put the empty board back
   * over the digits played in the other copy. Nothing is written.
   */
  saveClock({ id, puzzle, values: new Array(81).fill(0), marks: new Array(81).fill(0), elapsedMs: 99_000, hints: 0, checks: 0 });
  const untouched = JSON.parse(store.get(KEY) ?? '{}')['9-1-5'];
  assert.equal(untouched.elapsedMs, 75_000);
  assert.deepEqual(untouched.values, played);

  // With nothing stored there is nothing to keep the clock of.
  store.clear();
  saveClock({ id, puzzle, values: played.slice(), marks: new Array(81).fill(0), elapsedMs: 75_000, hints: 0, checks: 0 });
  assert.equal(store.get(KEY), undefined, 'a game that is gone is not written back');
});

test('a write knows its own stamp, whatever the game carries', () => {
  store.clear();
  const id = { size: 9 as const, level: 1 as const, number: 6 };
  putSave({ id, ...saveBody({ savedAt: 5 }) } as Parameters<typeof putSave>[0], 4242);
  assert.equal(JSON.parse(store.get(KEY) ?? '{}')['9-1-6'].savedAt, 4242);
});

test('a storage event is ours when it is the saves, or the whole store going', () => {
  assert.equal(savesChanged(KEY), true);
  assert.equal(savesChanged(null), true);
  assert.equal(savesChanged('kk:v1:settings'), false);
});

test('the mark of the main page moves only when what it shows moves', () => {
  store.clear();
  const id = { size: 9 as const, level: 1 as const, number: 8 };
  const first = pageMark();
  assert.equal(pageMark(), first, 'nothing has happened, so nothing has moved');

  putSave({ id, ...saveBody({}) } as Parameters<typeof putSave>[0], 100);
  const parked = pageMark();
  assert.notEqual(parked, first, 'a game parked in another copy shows on the page');

  // The same game written again, further on: the page shows the same thing,
  // but the mark moves with the stamp, which is the cheaper mistake of the two.
  putSave({ id, ...saveBody({ elapsedMs: 9000 }) } as Parameters<typeof putSave>[0], 200);
  assert.notEqual(pageMark(), parked);

  dropSave(id);
  assert.equal(pageMark(), first, 'and back to where it started when the game goes');

  recordFinish(id, 61_000, 0, 0);
  assert.notEqual(pageMark(), first, 'a puzzle finished in another copy shows too');
});

test('a save the browser refuses is not taken for written', () => {
  store.clear();
  const id = { size: 9 as const, level: 1 as const, number: 9 };
  putSave({ id, ...saveBody({}) } as Parameters<typeof putSave>[0], 100);

  refusing = true;
  const refused = putSave({ id, ...saveBody({ elapsedMs: 9000 }) } as Parameters<typeof putSave>[0], 200);
  assert.equal(refused.stored, false, 'the browser said no');
  assert.equal(refused.pushedOut, null, 'and nothing was pushed out, since nothing was written');
  assert.equal(
    saveClock({ id, puzzle, values: new Array(81).fill(0), marks: new Array(81).fill(0), elapsedMs: 99_000, hints: 0, checks: 0 }),
    null,
    'a clock that could not be written is not one that was',
  );
  assert.equal(
    JSON.parse(store.get(KEY) ?? '{}')['9-1-9'].savedAt,
    100,
    'and the stored game is still the one that was there',
  );

  // Room again: the next try goes in, which is what the page keeps `unsaved`
  // for after a refusal.
  refusing = false;
  const taken = putSave({ id, ...saveBody({ elapsedMs: 9000 }) } as Parameters<typeof putSave>[0], 300);
  assert.equal(taken.stored, true);
  assert.equal(JSON.parse(store.get(KEY) ?? '{}')['9-1-9'].savedAt, 300);
});

test('a puzzle put back in the pool counts as unplayed, and still counts for the streak', () => {
  saveHistory({});
  const pool = { size: 9 as const, level: 3 as const };
  const one = { ...pool, number: 1 };
  const two = { ...pool, number: 2 };
  recordStart(one);
  recordFinish(one, 100_000, 1, 0);
  recordStart(two);
  recordFinish(two, 200_000, 0, 0);

  const before = totalStats(loadHistory());
  assert.equal(before.played, 2);
  assert.equal(before.finished, 2);
  assert.equal(streak(), 1);

  const history = amendHistory((h) => releasePuzzle(h, two));

  const after = totalStats(history);
  assert.equal(after.played, 1, 'a puzzle back in the pool was still counted as played');
  assert.equal(after.finished, 1);
  assert.equal(after.averageMs, 100_000, 'its time was still in the average');
  assert.equal(after.best?.id.number, 1);
  assert.equal(after.byLevel[3], 1);
  assert.equal(after.hints, 1);
  // The day it was solved on is not undone by putting it back.
  assert.equal(streak(), 1);

  const pooled = poolStats(history, pool);
  assert.equal(pooled.played, 1);
  assert.equal(pooled.finished, 1);
  // What the pool line says and what the count of what is left says, together.
  assert.equal(finishedCount(history, pool, 500), 1);

  // Solved again, it is back in every count.
  const back = amendHistory((h) => withFinish(h, two, 150_000, 0, 0));
  assert.equal(totalStats(back).finished, 2);
  assert.equal(poolStats(back, pool).played, 2);
});
