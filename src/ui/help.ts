import { TECHNIQUE_BLURBS, TECHNIQUE_NAMES } from '../core/solver.ts';
import type { Technique } from '../core/solver.ts';
import { el } from '../kit/dom.ts';
import { openOverlay } from './overlay.ts';

const LADDER: Technique[] = [
  'unique-combination',
  'combination-union',
  'hidden-single',
  'combination-filter',
  'combination-matching',
  'sum-difference',
];

export function openHelp(): void {
  const body = el('div', { class: 'help' });

  body.append(
    section(
      'The rules',
      [
        'Fill every white cell with a digit from 1 to 9.',
        'A clue is the total of the run it points at: the number in the top right of a black cell is the run going across from it, and the number in the bottom left is the run going down.',
        'No digit repeats inside a single run. It can repeat elsewhere. That is the difference between this and sudoku.',
        'Every puzzle has exactly one answer, and every one of them can be reasoned out. Nothing here ever needs to be guessed at.',
      ],
    ),
    section('Playing', [
      'A cell holds a set of digits: one shows as an answer, two or more show as pencil marks. Tap a cell to select it, then tap digits to put them in and out of that set. Tapping a second digit turns an answer into two marks, and crossing marks off until one is left answers the cell.',
      'Hold a digit, or double-tap it, to say straight out that it is the answer. Only that strikes the digit off the marks in the rest of both runs; a plain tap never changes anything outside its own cell.',
      'Hold Marks to pencil in what is possible in every cell at once: the digits not already in one of its runs that could still make that run add up. Narrowing them down from there is the puzzle, so it stops at what the rules allow, and it never widens a cell you have already narrowed yourself. Hold Clear to empty the cell.',
      'The tools beside the digits are drawn. Along the top: a table for the combinations, a pencil for Marks and a tick for Check. Through the middle: zoom, a bulb for Hint, and pause. Along the bottom: undo, redo and the rub-out key for Clear.',
      'Undo takes back your last move, then the one before it, and so on to the empty grid. Your moves are kept when you close the puzzle. Redo brings back what Undo or Rewind has taken back, until you enter something new.',
      'Pause stops the clock and takes the puzzle off the screen with it: the board, the table and any hint on it. The keys do nothing until you start again. Pause is for stepping away from the puzzle.',
      'The moon at the end of the bar swaps between day and night without leaving the puzzle. Settings has the third theme, high contrast, and the moon swaps against that one instead once it has been chosen.',
      'Keyboard: arrows move, 1 to 9 toggle, Shift and a digit, or a quick double press of it, forces, Delete or Backspace clears, M fills the marks, Z undoes and Y redoes. When Check or Hint is set to need a hold, the keyboard uses Shift with C or H. Clear and Marks are never guarded on a keyboard, where a key press is deliberate and either one undoes anyway.',
    ]),
    section('The table', [
      'The strip under the board lists every combination that still fits the two clues through the cell you are on. The digits already written in are taken out of both the total and the alphabet.',
      'So a 23 across with a 6 already in it shows the ways to make 17 in the cells that are left. The strip starts folded away: Table brings it up, and puts it away again. Settings can have it up from the start.',
      'On a phone it floats over the board. Drag it by a clue badge to park it at the top or the bottom, and it takes itself out of the way as you play: down in the bottom third of the grid it goes to the top, up in the top third it comes back down, and in between it stays where you put it.',
      'Tap a combination to pencil it into the run. Hold one to rule it out, and it is crossed off until you hold it again. A digit changing in that run clears it too, since a rule-out is about the cells as they stand.',
      'A run that can no longer come to its clue says which way it has gone: over by 3, or under by 3, counting the least and the most the empty cells could still hold. A full run that adds up says complete, and a run whose sums still work but whose digits the board will not take says nothing fits.',
    ]),
    section('Check and hint', [
      'Check marks digits that disagree with the unique answer, and offers Rewind: back to the last position where everything was still right. Rewind is in the puzzle menu as well. Check is counted against the puzzle, so it is held rather than tapped by default.',
      'Instant check is different: it only flags a digit that already repeats in a run or overshoots a clue, and never consults the answer.',
      'Hint names the technique that cracks the position, says why it works and tints the cells it is talking about. It only writes the digit in if you ask it to. Hint is a tap by default; hold can be turned on in Settings.',
      'A clue goes quiet when its run is full and adds up, and turns red when it is full and does not. That is arithmetic you can do yourself, so it gives nothing away.',
    ]),
    section('After a puzzle', [
      'Solving a puzzle takes its saved game away, so the board is kept in the page instead. A click beside the box closes it and the grid stays there to be looked at, and the main page then carries a button called "Finished board" that goes back to it.',
      'It is the last board solved, and it lasts as long as the page does: until another puzzle is opened, or until the game is closed. The clock on it has stopped and the digits do nothing, but Restart puts the same grid up empty with the clock from the beginning.',
    ]),
  );

  const ladder = el('div', { class: 'help-ladder' });
  for (const technique of LADDER) {
    ladder.append(
      el(
        'p',
        {},
        el('b', { text: TECHNIQUE_NAMES[technique] }),
        el('span', { text: TECHNIQUE_BLURBS[technique] }),
      ),
    );
  }
  body.append(
    el(
      'section',
      { class: 'help-section' },
      el('h3', { text: 'The techniques' }),
      el('p', {
        class: 'help-lede',
        text:
          'Every hint the game gives is one of these, and finishing a puzzle tells you which of them it really asked for. A belt is where a grid ranks against the other grids on its own board rather than a technique it promises, so a bigger board reaches further up this list to earn the same belt.',
      }),
      ladder,
    ),
  );

  openOverlay(body, {
    title: 'How to play',
    note: 'Kakuro: cross sums.',
    actions: [{ label: 'Close', primary: true }],
  });
}

function section(title: string, lines: string[]): HTMLElement {
  return el(
    'section',
    { class: 'help-section' },
    el('h3', { text: title }),
    ...lines.map((line) => el('p', { text: line })),
  );
}
