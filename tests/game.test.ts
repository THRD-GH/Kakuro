// The board as the player edits it: writing, rubbing out, pencil marks, undo,
// and the save that has to survive the app being killed mid-puzzle.
import assert from 'node:assert/strict';
import test from 'node:test';

import { bit, digitsOf } from '../src/core/bits.ts';
import { generatePuzzle } from '../src/core/generator.ts';
import { Game } from '../src/game/state.ts';

const id = { size: 9, level: 1, number: 1 } as const;
const puzzle = generatePuzzle(id);

const newGame = () => new Game(id, puzzle);
const firstAnswerCell = () => puzzle.solution.findIndex((d) => d > 0);
const answerCells = puzzle.solution.flatMap((d, cell) => (d > 0 ? [cell] : []));
/** The same game after a break: out of storage, or out of a backup. */
const reopened = (game: Game) => new Game(id, puzzle, JSON.parse(JSON.stringify(game.toSave())));
/** Everything that is written on the board. */
const written = (game: Game) => JSON.stringify([game.values, game.marks]);
/** A digit that is not the answer. */
const wrongFor = (cell: number) => (puzzle.solution[cell] % 9) + 1;

test('writing a digit, and taking it out again', () => {
  const game = newGame();
  const cell = firstAnswerCell();

  game.write(cell, 5, false);
  assert.equal(game.values[cell], 5);
  game.write(cell, 0, false);
  assert.equal(game.values[cell], 0);
});

test('clue cells are not writable', () => {
  const game = newGame();
  const clue = puzzle.solution.findIndex((d) => d === 0);
  game.write(clue, 4, false);
  game.toggleMark(clue, 4);
  assert.equal(game.values[clue], 0);
  assert.equal(game.marks[clue], 0);
});

test('writing a digit tidies the pencil marks in both its runs', () => {
  const game = newGame();
  const cell = firstAnswerCell();
  const across = game.acrossRun(cell);
  const down = game.downRun(cell);
  const peers = [...new Set([...(across?.cells ?? []), ...(down?.cells ?? [])])].filter((c) => c !== cell);

  for (const peer of peers) game.toggleMark(peer, 7);
  game.write(cell, 7, true);

  for (const peer of peers) {
    assert.equal(game.marks[peer] & bit(7), 0, 'a 7 was left pencilled in the same run as a written 7');
  }
});

test('tidying can be switched off', () => {
  const game = newGame();
  const cell = firstAnswerCell();
  const peer = game.acrossRun(cell).cells.find((c) => c !== cell);
  game.toggleMark(peer, 7);
  game.write(cell, 7, false);
  assert.ok(game.marks[peer] & bit(7), 'marks should be left alone when tidying is off');
});

test('pencil marks toggle, and an answer hides but does not burn them', () => {
  const game = newGame();
  const cell = firstAnswerCell();

  game.toggleMark(cell, 3);
  game.toggleMark(cell, 8);
  assert.deepEqual(digitsOf(game.marks[cell]), [3, 8]);
  game.toggleMark(cell, 3);
  assert.deepEqual(digitsOf(game.marks[cell]), [8]);

  // The board shows the answer instead of the marks, but the thinking that led
  // there survives rubbing the answer out again. Only Clear empties both.
  game.write(cell, 4, false);
  assert.deepEqual(digitsOf(game.marks[cell]), [8]);
  game.write(cell, 0, false);
  assert.deepEqual(digitsOf(game.marks[cell]), [8]);
  game.erase(cell);
  assert.equal(game.marks[cell], 0, 'Clear empties both');
});

test('undo winds back to the empty grid, and redo puts it back', () => {
  const game = newGame();
  const cells = puzzle.solution.map((d, c) => (d ? c : -1)).filter((c) => c >= 0).slice(0, 6);

  for (const cell of cells) game.write(cell, puzzle.solution[cell], true);
  assert.ok(game.canUndo);
  assert.ok(!game.canRedo);

  while (game.undo());
  assert.ok(game.values.every((v) => v === 0), 'undo should reach the empty grid');
  assert.ok(!game.canUndo);

  while (game.redo());
  for (const cell of cells) assert.equal(game.values[cell], puzzle.solution[cell]);
});

test('undo goes back to the empty grid after 1,500 moves, with breaks in between', () => {
  // The same moves every time, so that a failure can be looked into.
  let seed = 7;
  const any = (below: number): number => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % below;
  };

  let game = newGame();
  const boards = [written(game)];
  while (boards.length <= 1500) {
    const cell = answerCells[any(answerCells.length)];
    const digit = 1 + any(9);
    const run = game.acrossRun(cell) ?? game.downRun(cell)!;
    const what = any(12);
    if (what === 0) game.erase(cell);
    else if (what === 1) game.forceDigit(cell, digit, true);
    else if (what === 2) game.toggleMark(cell, digit);
    else if (what === 3) game.pencilInto(run.cells, bit(digit) | bit(9));
    else if (what === 4) game.rubOut(run.cells.map((other) => [other, bit(digit)]));
    else if (what === 5) game.fillMarks(() => bit(digit) | bit(1) | bit(2));
    else if (what === 6) game.write(cell, any(10), true);
    else game.tapDigit(cell, digit, false);
    // However many cells a move reaches it is one, and one that changes nothing is none.
    if (written(game) !== boards.at(-1)) boards.push(written(game));
    if (any(100) === 0) game = reopened(game);
  }

  for (let at = boards.length - 2; at >= 0; at--) {
    assert.ok(game.undo(), `move ${at + 1} could not be taken back`);
    assert.equal(written(game), boards[at], `taking back move ${at + 1}`);
    if (at % 400 === 0) game = reopened(game);
  }
  assert.ok(game.values.every((v) => v === 0) && game.marks.every((m) => m === 0), 'the grid is empty');
  assert.ok(!game.canUndo, 'and that is the beginning');
  assert.ok(!game.undo());

  for (const board of boards.slice(1)) {
    assert.ok(game.redo());
    assert.equal(written(game), board);
  }
  assert.ok(!game.canRedo);
});

test('a game stored before its moves were kept opens as it was, and undo ends there', () => {
  const [a, b] = answerCells;
  const game = newGame();
  game.write(a, wrongFor(a), false);
  game.toggleMark(b, 4);
  const { past, future, ...older } = game.toSave();
  assert.equal(past.length, 2);
  assert.equal(future.length, 0);

  const opened = new Game(id, puzzle, older);
  assert.equal(written(opened), written(game));
  assert.ok(!opened.canUndo);
  assert.ok(!opened.canRedo);
  // The mistake is older than anything that is known, so there is no way back to before it.
  assert.equal(opened.sinceWrong, 0);

  opened.write(b, 2, false);
  while (opened.undo());
  assert.equal(written(opened), written(game), 'back to what was stored, and no further');
});

test('rewind goes back to the last grid with nothing wrong on it, and redo leads forward again', () => {
  const [a, b, c, d] = answerCells;
  const game = newGame();
  game.write(a, puzzle.solution[a], false);
  game.toggleMark(d, 4);
  const sound = written(game);
  assert.equal(game.sinceWrong, 0, 'nothing is wrong yet');

  game.write(b, wrongFor(b), false);
  game.write(c, puzzle.solution[c], false);
  game.toggleMark(d, 5);
  const mistaken = written(game);
  for (const cell of game.wrongCells()) game.flagged.add(cell);

  // After a break as well.
  for (const played of [game, reopened(game)]) {
    assert.deepEqual(played.wrongCells(), [b]);
    assert.deepEqual([...played.flagged], [b]);
    assert.equal(played.sinceWrong, 3);
    assert.equal(written(played), mistaken, 'counting the moves leaves the board alone');
    played.rewind();
    assert.equal(written(played), sound);
    assert.equal(played.flagged.size, 0);
    assert.equal(played.sinceWrong, 0);
    while (played.redo());
    assert.equal(written(played), mistaken);
  }
});

test('what Check has marked stays marked until that cell changes', () => {
  const [a, b] = answerCells;
  const game = newGame();
  game.write(a, wrongFor(a), false);
  game.write(b, puzzle.solution[b], false);
  game.flagged.add(a);

  game.undo();
  assert.ok(game.flagged.has(a), 'the move that was taken back was in another cell');
  game.forceDigit(a, wrongFor(a), true);
  assert.ok(game.flagged.has(a), 'the same wrong digit again is no change');
  game.undo();
  assert.ok(!game.flagged.has(a));
});

test('a double tap is one move, and nothing of its two taps is left behind', () => {
  const cell = firstAnswerCell();
  const game = newGame();
  const doubleTap = (digit: number): void => {
    game.tapDigit(cell, digit, false);
    game.tapDigit(cell, digit, false);
    game.takeBack(2);
    game.forceDigit(cell, digit, true);
  };

  doubleTap(5);
  assert.equal(game.values[cell], 5);
  // On the digit that is the answer already, so it changes nothing. The taps used to stand in Redo.
  doubleTap(5);
  assert.equal(game.values[cell], 5);
  assert.ok(!game.canRedo, 'Redo would have taken the digit out');
  assert.ok(game.undo());
  assert.equal(game.values[cell], 0);
  assert.ok(!game.canUndo);
});

test('a damaged file puts nothing into a clue square, now or with Undo', () => {
  const clue = puzzle.solution.findIndex((d) => d === 0);
  const cell = firstAnswerCell();
  const game = newGame();
  game.write(cell, 5, false);
  game.write(cell, 6, false);
  game.undo();
  const save = game.toSave();

  const scribbled = { ...save, values: save.values.with(clue, 7), marks: save.marks.with(clue, bit(3)) };
  const cleaned = new Game(id, puzzle, scribbled);
  assert.equal(written(cleaned), written(game));
  assert.ok(cleaned.canUndo && cleaned.canRedo, 'the moves were sound');

  const damaged = [
    [[cell, 0, 0], [clue, 7, 0]],
    [[cell, 0, 0, clue, 0, bit(3)]],
    [[puzzle.solution.length, 1, 0]],
    [[cell, 10, 0]],
    [[cell, 1]],
    [null],
    'none',
    null,
  ];
  for (const moves of damaged) {
    const opened = new Game(id, puzzle, { ...save, past: moves, future: moves } as never);
    assert.equal(written(opened), written(game), 'the board itself is as it was stored');
    assert.ok(!opened.canUndo && !opened.canRedo, `taken for moves: ${JSON.stringify(moves)}`);
  }
});

test('a new move abandons the redo stack', () => {
  const game = newGame();
  const [a, b] = puzzle.solution.map((d, c) => (d ? c : -1)).filter((c) => c >= 0);
  game.write(a, 1, false);
  game.undo();
  assert.ok(game.canRedo);
  game.write(b, 2, false);
  assert.ok(!game.canRedo, 'redo should not survive a fresh move');
});

test('completion is the whole grid being right, not merely full', () => {
  const game = newGame();
  const cells = puzzle.solution.map((d, c) => (d ? c : -1)).filter((c) => c >= 0);

  for (const cell of cells) game.write(cell, puzzle.solution[cell], true);
  assert.ok(game.complete);
  assert.deepEqual(game.wrongCells(), []);
  assert.deepEqual(game.emptyCells(), []);

  const wrong = ((puzzle.solution[cells[0]] + 1) % 9) + 1;
  game.write(cells[0], wrong, false);
  assert.ok(!game.complete, 'a full grid with a wrong digit is not complete');
  assert.deepEqual(game.wrongCells(), [cells[0]]);
});

test('run progress reports what is left, and flags a repeat', () => {
  const game = newGame();
  const run = puzzle.runs[0];

  const before = game.progress(run);
  assert.equal(before.left, run.sum);
  assert.ok(!before.full);

  for (const cell of run.cells) game.write(cell, puzzle.solution[cell], false);
  const after = game.progress(run);
  assert.ok(after.full);
  assert.equal(after.left, 0);
  assert.ok(!after.repeated);

  if (run.cells.length >= 2) {
    game.write(run.cells[1], puzzle.solution[run.cells[0]], false);
    assert.ok(game.progress(run).repeated, 'a repeated digit in a run should be flagged');
  }
});

test('a game survives being saved and reopened', () => {
  const game = newGame();
  const cells = puzzle.solution.map((d, c) => (d ? c : -1)).filter((c) => c >= 0);
  game.write(cells[0], puzzle.solution[cells[0]], true);
  game.toggleMark(cells[1], 4);
  game.toggleMark(cells[1], 9);
  game.hints = 2;
  game.checks = 1;
  game.start();

  const save = JSON.parse(JSON.stringify(game.toSave()));
  const reopened = new Game(id, puzzle, save);

  assert.deepEqual(reopened.values, game.values);
  assert.deepEqual(reopened.marks, game.marks);
  assert.equal(reopened.hints, 2);
  assert.equal(reopened.checks, 1);
  assert.ok(reopened.elapsedMs >= 0);
  assert.deepEqual(digitsOf(reopened.marks[cells[1]]), [4, 9]);
});

test('the clock runs, pauses and does not go backwards', () => {
  const game = newGame();
  assert.equal(game.time, 0);
  assert.ok(!game.running);

  game.start();
  assert.ok(game.running);
  const first = game.time;
  game.pause();
  const paused = game.time;
  assert.ok(paused >= first);
  assert.ok(!game.running);
  assert.equal(game.time, paused, 'a paused clock must not keep counting');
});

test('restart empties the grid, the pile and what the puzzle has cost', () => {
  const game = newGame();
  const cell = firstAnswerCell();
  game.write(cell, puzzle.solution[cell], true);
  game.toggleMark(cell, 3);
  game.hints = 2;
  game.checks = 1;

  game.restart();
  assert.ok(game.values.every((v) => v === 0));
  assert.ok(game.marks.every((m) => m === 0));
  assert.equal(game.hints, 0);
  assert.equal(game.checks, 0);
  assert.ok(!game.canUndo, 'a restart is a fresh start, not one more move to take back');
  assert.ok(!game.canRedo);

  game.undo();
  assert.ok(game.values.every((v) => v === 0), 'undo after a restart brings nothing back');
});

test('the clock can be put back to nothing, for a restart after a solve', () => {
  const game = newGame();
  game.start();
  game.pause();
  game.elapsedMs = 90_000;
  game.resetClock();
  assert.equal(game.time, 0);
  assert.ok(!game.running);
});

/*
 * The modeless keypad: the cell holds a set of digits, one showing as an
 * answer and two or more as pencil marks. These are the rules that replaced
 * the Notes mode, so they are worth pinning down.
 */
test('a second digit turns an answer into two pencil marks', () => {
  const game = newGame();
  const cell = firstAnswerCell();

  game.tapDigit(cell, 4, false);
  assert.equal(game.values[cell], 4, 'one digit is an answer');
  assert.equal(game.marks[cell], 0);

  game.tapDigit(cell, 7, false);
  assert.equal(game.values[cell], 0, 'two digits are candidates, not an answer');
  assert.equal(game.marks[cell], bit(4) | bit(7));
});

test('crossing marks off until one is left answers the cell', () => {
  const game = newGame();
  const cell = firstAnswerCell();

  for (const digit of [2, 5, 8]) game.tapDigit(cell, digit, false);
  assert.equal(game.marks[cell], bit(2) | bit(5) | bit(8));

  game.tapDigit(cell, 2, false);
  game.tapDigit(cell, 8, false);
  assert.equal(game.values[cell], 5, 'the survivor becomes the answer');
  assert.equal(game.marks[cell], 0);
});

test('a lone mark stays a mark when the player asks for it', () => {
  const game = newGame();
  const cell = firstAnswerCell();

  game.tapDigit(cell, 3, true);
  assert.equal(game.values[cell], 0);
  assert.equal(game.marks[cell], bit(3));

  // Crossing off still resolves, whatever the setting says.
  game.tapDigit(cell, 6, true);
  game.tapDigit(cell, 3, true);
  assert.equal(game.values[cell], 6);
});

test('tapping the digit already in the cell takes it out', () => {
  const game = newGame();
  const cell = firstAnswerCell();

  game.tapDigit(cell, 9, false);
  game.tapDigit(cell, 9, false);
  assert.equal(game.values[cell], 0);
  assert.equal(game.marks[cell], 0);
});

test('a plain tap never touches marks elsewhere, but forcing does', () => {
  const game = newGame();
  const cell = firstAnswerCell();
  const run = game.acrossRun(cell) ?? game.downRun(cell)!;
  const peers = run.cells.filter((c) => c !== cell);

  for (const peer of peers) game.toggleMark(peer, 6);

  game.tapDigit(cell, 6, false);
  for (const peer of peers) {
    assert.equal(game.marks[peer] & bit(6), bit(6), 'a tap is too easy to make by accident');
  }

  game.forceDigit(cell, 6, true);
  assert.equal(game.values[cell], 6);
  for (const peer of peers) assert.equal(game.marks[peer] & bit(6), 0);
});

test('every keypad tap is one undo', () => {
  const game = newGame();
  const cell = firstAnswerCell();

  game.tapDigit(cell, 1, false);
  game.tapDigit(cell, 2, false);
  assert.equal(game.marks[cell], bit(1) | bit(2));

  game.undo();
  assert.equal(game.values[cell], 1);
  game.undo();
  assert.equal(game.values[cell], 0);
  assert.equal(game.marks[cell], 0);
});

test('a solved game, saved and built again, is finished and keeps its time', () => {
  // What the kept finished board rests on: the board comes back from its save
  // complete, with the clock standing at the time it was solved in, and the
  // puzzle is not timed or played a second time.
  const game = newGame();
  game.start();
  for (const [cell, digit] of puzzle.solution.entries()) {
    if (digit > 0) game.write(cell, digit, false);
  }
  assert.equal(game.complete, true);
  game.pause();
  const saved = game.toSave();
  assert.ok(saved.elapsedMs >= 0);

  const again = new Game(id, puzzle, saved);
  assert.equal(again.complete, true);
  assert.deepEqual(again.values, game.values);
  // Nothing has started it, so the clock stands where the save left it.
  assert.equal(again.time, saved.elapsedMs);
  const was = again.time;
  for (let i = 0; i < 2_000_000; i++) void i;
  assert.equal(again.time, was);
});

test('a game taken in from another copy of the page', () => {
  // The forgotten tab, shown again: it holds an older board, and what it must
  // do is take in the newer one rather than write its own over it.
  const mine = newGame();
  mine.start();
  const cell = firstAnswerCell();
  mine.write(cell, 5, false);

  const theirs = new Game(id, puzzle);
  const second = puzzle.solution.findIndex((d, i) => d > 0 && i !== cell);
  theirs.write(cell, puzzle.solution[cell], false);
  theirs.write(second, puzzle.solution[second], false);
  theirs.hints = 2;
  theirs.checks = 1;
  theirs.elapsedMs = 90_000;
  const save = theirs.toSave();

  assert.equal(mine.samePosition(save), false);
  mine.adopt(save);
  assert.deepEqual(mine.values, theirs.values);
  assert.deepEqual(mine.marks, theirs.marks);
  assert.equal(mine.hints, 2);
  assert.equal(mine.checks, 1);
  assert.equal(mine.samePosition(save), true);
  // Its moves as well, in place of my own: back to where the other copy began.
  const taken = new Game(id, puzzle);
  taken.write(cell, 5, false);
  taken.adopt(save);
  assert.ok(taken.undo());
  assert.equal(taken.values[second], 0);
  assert.equal(taken.values[cell], puzzle.solution[cell]);
  assert.ok(taken.undo());
  assert.ok(taken.values.every((v) => v === 0));
  assert.ok(!taken.canUndo);
  assert.ok(theirs.canUndo, 'and the moves over there are still there');
  // The clock came with it, and the game it was taken into is still running.
  assert.ok(mine.time >= 90_000);
  assert.equal(mine.running, true);

  // A clock of its own, over the same board, leaves the board alone.
  const board = mine.values.slice();
  mine.setClock(120_000);
  assert.ok(mine.time >= 120_000);
  assert.deepEqual(mine.values, board);

  // A paused game stays paused.
  const parked = new Game(id, puzzle);
  parked.adopt(save);
  assert.equal(parked.running, false);
  assert.equal(parked.time, 90_000);
});

test('filling the marks narrows what is in a cell and never widens it', () => {
  const game = newGame();
  const cell = firstAnswerCell();
  const allowed = bit(1) | bit(2) | bit(7) | bit(8) | bit(9);

  // Narrowed by hand, to two of the five the rules allow.
  game.marks[cell] = bit(8) | bit(9);
  game.fillMarks((at) => (at === cell ? allowed : 0));
  assert.equal(game.marks[cell], bit(8) | bit(9), 'the work done by hand was thrown away');

  // A cell with nothing in it is filled.
  const empty = puzzle.solution.findIndex((digit, at) => digit > 0 && at !== cell);
  game.fillMarks((at) => (at === empty ? allowed : game.marks[at]));
  assert.equal(game.marks[empty], allowed);
});

test('marks the rules rule out entirely are replaced rather than left empty', () => {
  const game = newGame();
  const cell = firstAnswerCell();
  const allowed = bit(1) | bit(2);

  game.marks[cell] = bit(8) | bit(9);
  game.fillMarks((at) => (at === cell ? allowed : 0));
  assert.equal(game.marks[cell], allowed, 'a cell was left with nothing in it');
});
