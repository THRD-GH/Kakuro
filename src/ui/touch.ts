/**
 * What a finger does here that it does in no other DanDoku game.
 *
 * Taps, double taps and holds are the kit's `taps.ts`. These two are not: no
 * other game drags its board about, and none of them lights the key that is
 * being held.
 */

/** How far a finger may slide and still be on the key it landed on. The kit's own figure. */
const SLID_PX = 10;

/**
 * The light under a finger that is holding a key.
 *
 * On as the finger lands, out as it lifts, leaves the key, or the hold goes off
 * — which the caller says, from the hold itself. `keyOf` says which key an
 * element belongs to, for a control of several keys such as the keypad, or
 * null for no light at all. Gives back the way to put the light out.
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
  /*
   * Gone from the key it landed on, where the hold will not go off either. The kit's
   * own rule, so that the light says what the key will do: a finger that has rolled a
   * little is still on it, and beyond that it is where it is now that counts.
   */
  const follow = (x: number, y: number): void => {
    if (from === null || Math.hypot(x - from.x, y - from.y) <= SLID_PX) return;
    const under = document.elementFromPoint(x, y);
    if (under === null || !control.contains(under) || keyOf(under) !== lit) out();
  };
  control.addEventListener('pointerdown', (e) => {
    out();
    lit = keyOf(e.target as Element);
    from = { x: e.clientX, y: e.clientY };
    lit?.classList.add('holding');
  });
  control.addEventListener('pointermove', (e) => follow(e.clientX, e.clientY));
  // A mouse is not held to the key the way a finger is, so once it has left the control
  // nothing more is heard of it here and this is the last word on where it went.
  control.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') out();
  });
  /*
   * A finger the browser has taken for a scroll where nothing scrolls keeps its hold
   * from kit v9 on, but it sends no pointer events any more — and `pointercancel` and
   * `pointerleave` are how it says so. Its touches go on reporting to the element it
   * landed on, so they are what the light goes by from then on.
   */
  control.addEventListener('touchmove', (e) => follow(e.changedTouches[0].clientX, e.changedTouches[0].clientY), {
    passive: true,
  });
  for (const type of ['pointerup', 'touchend', 'touchcancel'] as const) control.addEventListener(type, out);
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
