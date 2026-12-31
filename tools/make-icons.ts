/**
 * Draws the four app icons into public/icons/, by hand and only when the drawing changes:
 *
 *   node tools/make-icons.ts
 *
 * How a picture is drawn and written is the kit's. The colours and what is on it are Kakuro's.
 */
import { FIGURES, writeAppIcons } from './kit/app-icons.ts';
import type { Canvas, Colour } from './kit/app-icons.ts';

/* The board's own palette: cream stock, ink rules, one ochre wash. */
const STOCK: Colour = [250, 246, 236, 255];
const INK: Colour = [22, 18, 12, 255];
const RULE: Colour = [168, 158, 141, 255];
const WASH: Colour = [190, 150, 60, 90];

/**
 * The corner of a kakuro. Cream stock, heavy ink at the frame, and the one thing that says
 * kakuro rather than any other grid of digits: a black clue cell split corner to corner, with
 * its total written in the upper triangle and the answer to it written in alongside.
 *
 * Two cells across rather than three. At 48px, the size in a task bar and the one that decides
 * whether an icon works, a 3x3 put five things on it and none of them could be read.
 */
function corner(canvas: Canvas, side: number, margin: number): void {
  const grid = side - margin * 2;
  const cell = grid / 2;

  // The clue cell, with its diagonal cut in the stock colour and its total, 15.
  canvas.rect(margin, margin, cell, cell, INK);
  canvas.line(margin, margin, margin + cell, margin + cell, side * 0.014, STOCK);
  const [x, y, high] = [margin + cell * 0.52, margin + cell * 0.12, cell * 0.32];
  const wide = high * 0.5;
  canvas.strokes(FIGURES[1], x, y, wide, high, side * 0.018, STOCK);
  canvas.strokes(FIGURES[5], x + wide * 1.35, y, wide, high, side * 0.018, STOCK);

  // The answer to it, on the cursor's wash.
  canvas.rect(margin + cell, margin, cell, cell, WASH);
  const h = cell * 0.56;
  canvas.strokes(FIGURES[7], margin + cell + (cell - h * 0.62) / 2, margin + (cell - h) / 2, h * 0.62, h, side * 0.042, INK);

  const hair = side * 0.012;
  canvas.rect(margin + cell - hair / 2, margin, hair, grid, RULE);
  canvas.rect(margin, margin + cell - hair / 2, grid, hair, RULE);
  canvas.frame(margin, margin, grid, side * 0.03, INK);
}

writeAppIcons({ background: STOCK, draw: corner });
