/**
 * What a finger does here that it does in no other DanDoku game.
 *
 * Taps, double taps and holds are the kit's `taps.ts`. These two are not: no
 * other game drags its board about, and none of them lights the key that is
 * being held.
 */

/** How far a finger may slide and still be on the key it landed on. The kit's own figure. */
export const SLID_PX = 10;

/**
 * The light under a finger that is holding a key.
 *
 * On as the finger lands, out as it lifts, slides off the key, or the hold goes
 * off — which the caller says, from the hold itself. `keyOf` says which key an
 * element belongs to, for a control of several keys such as the keypad. Gives
 * back the way to put the light out.
 */
export function holdLight(
  control: HTMLElement,
  keyOf: (node: Element) => HTMLElement | null = () => control,
): () => void {
  let lit: HTMLElement | null = null;
  let from: { x: number; y: number } | null = null;
  const out = (): void => {
    lit?.classList.remove('holding');
    lit = null;
    from = null;
  };
  control.addEventListener('pointerdown', (e) => {
    out();
    lit = keyOf(e.target as Element);
    from = { x: e.clientX, y: e.clientY };
    lit?.classList.add('holding');
  });
  // Slid off the key it landed on, where the hold will not go off either.
  control.addEventListener('pointermove', (e) => {
    if (from !== null && Math.hypot(e.clientX - from.x, e.clientY - from.y) > SLID_PX) out();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) control.addEventListener(type, out);
  return out;
}

/**
 * Drag to pan a scrolling pane, for the zoomed board.
 *
 * Touch is left alone: a finger already pans the pane natively, with momentum,
 * and handling it here as well would move it twice. This is for the mouse,
 * where the only way to move a zoomed board was the scrollbar — and the
 * combination bar sits over the bottom edge of the pane, which is exactly
 * where the horizontal one lives.
 */
export function bindPan(pane: HTMLElement): void {
  let from: { x: number; y: number; left: number; top: number } | null = null;

  pane.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    if (e.button !== 0) return;
    from = { x: e.clientX, y: e.clientY, left: pane.scrollLeft, top: pane.scrollTop };
  });

  pane.addEventListener('pointermove', (e) => {
    if (!from) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    // Below the threshold this is still a click on a cell, not a drag.
    if (!pane.classList.contains('panning') && Math.abs(dx) + Math.abs(dy) < 6) return;
    pane.classList.add('panning');
    pane.setPointerCapture(e.pointerId);
    pane.scrollLeft = from.left - dx;
    pane.scrollTop = from.top - dy;
    e.preventDefault();
  });

  const release = (e: PointerEvent): void => {
    from = null;
    pane.classList.remove('panning');
    if (pane.hasPointerCapture(e.pointerId)) pane.releasePointerCapture(e.pointerId);
  };
  pane.addEventListener('pointerup', release);
  pane.addEventListener('pointercancel', release);
}
