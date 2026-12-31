import { LEVELS, SIZES, SIZE_LABELS, displayPuzzleId } from '../core/types.ts';
import type { Level, Size } from '../core/types.ts';
import { finishedCount, unfinishedSaves } from '../game/storage.ts';
import { openResumePicker } from './resume-picker.ts';
import type { AppContext } from './app-context.ts';
import { BELTS, belt } from './belt.ts';
import { buildStamp, el } from '../kit/dom.ts';
import { helpIcon, settingsIcon, statsIcon } from '../kit/icons.ts';
import { themeToggle } from '../kit/theme.ts';
import { resumeWords } from '../kit/unfinished.ts';
import { openLevelInfo } from './level-info.ts';

export function buildMenu(app: AppContext): HTMLElement {
  const node = el('div', { class: 'menu' });

  // Stats, Help and Settings stay one tap away rather than going behind a ☰ as
  // they do in killer: with only three of them, a menu would only add a tap.
  // The moon goes in front of them — the one thing in Settings worth reaching
  // without opening Settings, since the light in the room changes while a game
  // is open.
  const stats = el('button', { class: 'icon-button', type: 'button', 'aria-label': 'Stats', title: 'Stats' });
  stats.append(statsIcon());
  stats.addEventListener('click', () => app.goStats(1));
  const help = el('button', { class: 'icon-button', type: 'button', 'aria-label': 'How to play', title: 'How to play' });
  help.append(helpIcon());
  help.addEventListener('click', () => app.openHelp());
  const settings = el('button', { class: 'icon-button', type: 'button', 'aria-label': 'Settings', title: 'Settings' });
  settings.append(settingsIcon());
  settings.addEventListener('click', () => app.openSettings());

  node.append(
    el(
      'header',
      { class: 'titlebar' },
      el('span', { class: 'id', text: 'Kakuro' }),
      el(
        'div',
        { class: 'titlebar-actions' },
        themeToggle(() => app.settings, (theme) => app.setTheme(theme)),
        stats,
        help,
        settings,
      ),
    ),
    /*
     * The kicker names the family, as the other DanDoku games do. Two choices
     * on this screen where killer has one, so the standfirst says what each
     * of them is for — the same split the README makes: a board for how long
     * you want to be here, a belt for how hard.
     */
    el(
      'div',
      { class: 'hero' },
      el('p', { class: 'kicker', text: 'DanDoku · Kakuro' }),
      el('h1', { text: 'Pick your puzzle.' }),
      el('p', { text: 'A bigger board takes longer. A higher belt is harder.' }),
    ),
    buildSizePicker(app),
    el(
      'section',
      { class: 'levels' },
      el('h2', { text: 'Choose a belt' }),
      ...LEVELS.map((level) => levelRow(app, level)),
    ),
  );

  /*
   * Under the levels, not over them: see `.resume-open` in the stylesheet.
   * One game goes straight back to it, as killer does; several open the
   * picker, where each has its bin. Beside it, when there is one, the board
   * last finished: it is kept until another puzzle is opened, and this is the
   * way back to it from here. Resume stays the main thing, so the finished
   * board is the plain one of the two, and they share the row wherever both
   * of them fit on it.
   */
  const parked = unfinishedSaves();
  const kept = app.finishedBoard;
  if (parked.length > 0 || kept !== null) {
    const row = el('div', { class: 'carry-on' });
    if (parked.length > 0) {
      const resume = el('button', {
        class: 'resume-open',
        type: 'button',
        text: resumeWords(parked.map((save) => displayPuzzleId(save.id))),
      });
      resume.addEventListener('click', () => {
        const saves = unfinishedSaves();
        if (saves.length === 1) app.playPuzzle(saves[0].id);
        else if (saves.length > 1) openResumePicker(app);
      });
      row.append(resume);
    }
    if (kept !== null) {
      const again = el('button', {
        class: 'resume-open plain',
        type: 'button',
        text: 'Finished board',
        // The words alone say which board only to somebody looking at it.
        'aria-label': `Finished board ${displayPuzzleId(kept.save.id)}`,
      });
      again.addEventListener('click', () => app.showFinished());
      row.append(again);
    }
    node.append(row);
  }

  // A block at the foot, so that with a picture behind the menu the build
  // stamp sits on a tile of its own rather than on the image.
  node.append(
    el(
      'div',
      { class: 'menu-tail' },
      el('footer', { class: 'menu-foot' }, el('span', { text: buildStamp() })),
    ),
  );
  return node;
}

/**
 * The board picker. Size sits above the levels rather than inside them,
 * because it is a different question: how long do you want to be here, not how
 * hard do you want it to be.
 */
function buildSizePicker(app: AppContext): HTMLElement {
  const row = el('div', { class: 'size-row', role: 'radiogroup', 'aria-label': 'Board size' });
  for (const size of SIZES) {
    const chosen = size === app.size;
    const button = el(
      'button',
      {
        class: `size-choice${chosen ? ' on' : ''}`,
        type: 'button',
        role: 'radio',
        'aria-checked': String(chosen),
      },
      el('i', { class: `size-glyph size-${size}`, 'aria-hidden': 'true' }),
      el('b', { text: SIZE_LABELS[size] }),
      el('span', { text: `${size}×${size}` }),
    );
    button.addEventListener('click', () => app.setSize(size));
    row.append(button);
  }
  return el('section', { class: 'sizes' }, el('h2', { text: 'Choose a board' }), row);
}

/**
 * One belt: killer's three lines down the left — the belt and its name, the
 * rank and what it stands for, what the puzzles will ask — with what is left
 * against the right-hand edge, and its question mark at the end.
 *
 * Two buttons in one tile. The belt starts a puzzle, as the whole row always
 * has; the ? explains the belt first. Killer puts its ? inside the belt's own
 * lines, because there the lines are the explain button and the pools beside
 * them are what play — here the lines are what play, and a button cannot sit
 * inside a button, so the ? has a cell of its own.
 */
function levelRow(app: AppContext, level: Level): HTMLElement {
  const info = BELTS[level];
  const size: Size = app.size;
  const done = finishedCount(app.history, { size, level }, app.poolSize);
  const left = app.poolSize - done;

  const line = el('span', { class: 'belt-line' });
  line.append(belt(level, 40), el('span', { class: 'name', text: info.name }));

  const play = el('button', {
    class: 'level-play',
    type: 'button',
    'aria-label': `Play ${info.name}, ${info.rank}: ${info.asks}. ${left} left.`,
  });
  play.append(
    el(
      'span',
      { class: 'level-head' },
      line,
      el('span', { class: 'rank', text: `${info.rank} · ${info.descriptor}` }),
      el('span', { class: 'level-asks', text: info.asks }),
    ),
    el(
      'span',
      { class: 'level-meta' },
      /*
       * What is left rather than what is done. `unplayed` said nothing about
       * how much there was, and `1 done` said nothing about how much was not
       * — neither answers the question the row is actually asked, which is
       * whether there is more of this to play.
       */
      el('span', { class: 'level-left', text: `${left} left` }),
      el('span', { class: 'level-done', text: done > 0 ? `${done} done` : '' }),
    ),
  );
  play.addEventListener('click', () => app.playRandom(level));

  const explain = el(
    'button',
    {
      class: 'level-info',
      type: 'button',
      'aria-label': `What the ${info.name} asks`,
      title: `What the ${info.name} asks`,
    },
    el('span', { class: 'level-info-badge', 'aria-hidden': 'true', text: '?' }),
  );
  explain.addEventListener('click', () => openLevelInfo(level));

  return el('div', { class: 'level-row' }, play, explain);
}
