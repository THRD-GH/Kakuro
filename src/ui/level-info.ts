import { TECHNIQUE_BLURBS, TECHNIQUE_NAMES } from '../core/solver.ts';
import type { Level } from '../core/types.ts';
import { BELTS, belt } from './belt.ts';
import { el } from '../kit/dom.ts';
import { openOverlay } from './overlay.ts';

type TechniqueKey = keyof typeof TECHNIQUE_NAMES;

/**
 * What each belt can ask of you, off Kakuro's own ladder rather than killer's.
 * The techniques are the solver's, named and explained in the solver's own
 * words, so this panel, a hint and the win screen all call the same step by
 * the same name.
 *
 * Can, not will, and the panel says so at the foot. A level is where a grid
 * ranks against the others on its own board, so the same belt reaches
 * different heights up this ladder on different boards: on the Small board
 * five Green belts in five, and four Blue belts in five, asked for nothing
 * past the White belt's three techniques, while on the Medium board every
 * Green belt wanted a digit with one home left. The leads describe how much
 * of the grid holds out, which is what a belt really says, and the list
 * underneath is what it may call for.
 *
 * Sum difference is not listed at any belt. It is a technique the game knows
 * and a hint will give it, but of sixty grids measured across the four boards
 * and all six belts, not one needed it, so a belt that named it was promising
 * something that does not come.
 */
const LEVEL_GUIDE: Record<Level, { lead: string; techniques: TechniqueKey[] }> = {
  1: {
    lead: 'The mildest grids this board has. Clues that can be written only one way, and the digits they leave to their neighbours.',
    techniques: ['unique-combination', 'naked-single', 'combination-union'],
  },
  2: {
    lead: 'The same reading, wanted over more of the grid before it gives.',
    techniques: ['unique-combination', 'naked-single', 'combination-union'],
  },
  3: {
    lead: 'More of the grid holds out. On the larger boards this is where a digit with only one home left starts to be needed.',
    techniques: ['hidden-single'],
  },
  4: {
    lead: 'The easy readings run out in places, and a sum that adds up has to be tried against the cells it would go in.',
    techniques: ['hidden-single', 'combination-filter'],
  },
  5: {
    lead: 'Little falls out by itself. On the larger boards the combinations have to be dealt out across a run, cell by cell.',
    techniques: ['combination-filter', 'combination-matching'],
  },
  6: {
    lead: 'The hardest grids this board has, holding out most of the way.',
    techniques: ['combination-matching'],
  },
};

/** The ? beside a belt: what it involves, before you commit to one. */
export function openLevelInfo(level: Level): void {
  const info = BELTS[level];
  const guide = LEVEL_GUIDE[level];

  const list = el('ul', { class: 'level-techniques' });
  for (const technique of guide.techniques) {
    list.append(
      el('li', {}, el('b', { text: TECHNIQUE_NAMES[technique] }), el('span', { text: TECHNIQUE_BLURBS[technique] })),
    );
  }

  const glyph = el('div', { class: 'level-info-belt' });
  glyph.append(belt(level, 96));

  const body = el(
    'div',
    { class: 'level-info' },
    glyph,
    el('p', { class: 'level-info-descriptor', text: info.descriptor }),
    el('p', { class: 'level-info-lead', text: guide.lead }),
    list,
    level > 1
      ? el('p', {
          class: 'level-info-foot',
          text: 'Each belt can also ask for anything introduced below it.',
        })
      : null,
    el('p', {
      class: 'level-info-foot',
      text: 'What a grid at this belt can call for, rather than a promise. The belt is where a grid ranks against the other grids on the same board, so a smaller board reaches it without reaching as far up this list.',
    }),
  );

  openOverlay(body, {
    title: `${info.name} · ${info.rank}`,
    actions: [{ label: 'Got it', primary: true }],
    panelClass: 'level-info-panel',
  });
}
