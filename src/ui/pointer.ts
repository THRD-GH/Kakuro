/**
 * Tap, long-press and double-tap, done properly.
 *
 * The naive version — `click` for a tap, `dblclick` for a force, a timer for a
 * hold — misbehaves on a phone in three ways that all look like the game
 * ignoring you:
 *
 * 1. A tap that drifts a pixel can be reinterpreted as a scroll. The pointer is
 *    cancelled, no `pointerup` ever arrives, and the tap simply never happens.
 *    On the grid that means the next digit lands in the previously selected
 *    cell, which reads as the game putting a number in the wrong place.
 * 2. `dblclick` fires on the second, fourth, sixth click of a run, so one stray
 *    tap elsewhere puts the count out of phase and the next deliberate
 *    double-tap arrives as two singles.
 * 3. Waiting to see whether a second tap follows makes every entry feel laggy.
 *
 * So: the grid fires on *pointerdown* — it only moves the cursor, nothing is
 * committed, and there is nothing to want back — while buttons fire on release,
 * where sliding off is how you take an action back. A tap is delivered
 * immediately either way, and a double-tap arrives *after* one, so a caller
 * that acts on both is expected to undo the tap first.
 */

export interface TapOptions {
  onTap?: () => void;
  /** Long-press, and double-tap, which are the same intent by different means. */
  onHold?: () => void;
  /**
   * Whether a quick second tap stands in for a hold. On by default: on a digit
   * it is the quicker way to force an answer. Off for a guarded tool, where a
   * hold is asked for precisely so that nothing quick sets it off.
   */
  doubleTap?: boolean;
  /** Fire the tap as the finger lands rather than when it lifts. */
  tapOnDown?: boolean;
  /**
   * Deliver the tap even if the finger slid a little between down and up.
   * Right for a grid, wrong for a button.
   */
  forgiveDrift?: boolean;
  holdMs?: number;
}

const HOLD_MS = 450;
/** Two taps closer together than this are one double-tap. */
export const DOUBLE_MS = 400;
/** How far a finger may slide and still count as a tap, in CSS pixels. */
const DRIFT_PX = 10;
/**
 * The browser sends its click straight after the finger lifts. One that comes
 * later than this, or with no finger before it at all, is a press of another
 * kind: Enter or Space on a focused button, or a screen reader's press.
 */
const CLICK_AFTER_POINTER_MS = 1000;

/** When a finger or a mouse last touched anything on the page. */
let lastPointer = -Infinity;
/** The control whose press has been dealt with, until the next press. */
let dealtWith: HTMLElement | null = null;
/** Where the finger last landed, anywhere in the app. */
let lastDown: { x: number; y: number; at: number } | null = null;

/** A second tap this soon after the page changed, and this near the first, belongs to the first. */
const SECOND_TAP_MS = 400;
const SECOND_TAP_PX = 48;

/** The press that changed the page, for as long as its second half may still come. */
let spent: { x: number; y: number; until: number } | null = null;
/** Not on the page, so a press dealt with by it has its click nowhere. */
let nowhere: HTMLElement | null = null;

/**
 * Whether a press is the second half of the gesture that put this page up:
 * soon enough after it, and near enough to where the finger was.
 *
 * Both edges count as apart rather than together, so a tap exactly 400 ms or
 * 48 px away is a tap of its own and answers at once.
 */
export const belongsToPageChange = (
  changed: { x: number; y: number; until: number } | null,
  press: { x: number; y: number; at: number },
): boolean =>
  changed !== null &&
  press.at < changed.until &&
  Math.hypot(press.x - changed.x, press.y - changed.y) < SECOND_TAP_PX;

/**
 * Call it when a new page stands in the place of another.
 *
 * A finger that taps twice by habit left the old page with the first tap, and
 * the second lands on whatever this page has in that place: in Kakuro, Resume
 * tapped twice wrote a digit on the board it had just opened, and so did Done
 * in Settings over a puzzle. The second press does nothing, neither the press
 * nor the click the browser makes of it. If a key or a screen reader brought
 * the page up there is no second tap to wait for.
 *
 * Only where the page really changes. A main page merely drawn again — another
 * board size, a setting changed under an open panel, something stored by
 * another copy — must not arm it, or two quick taps on the same switch would
 * count as one.
 */
export const expectSecondTap = (): void => {
  // The listeners are what remembers the finger, so they have to be on before
  // the first page as well as after it.
  watchPointers();
  const now = performance.now();
  spent =
    lastDown !== null && now - lastPointer < CLICK_AFTER_POINTER_MS
      ? { x: lastDown.x, y: lastDown.y, until: now + SECOND_TAP_MS }
      : null;
};

/** A finger's or a mouse's click. A key and a screen reader send 0 for `detail`. */
const fromPointer = (e: MouseEvent): boolean =>
  e.detail !== 0 && performance.now() - lastPointer < CLICK_AFTER_POINTER_MS;

let watching = false;

/**
 * The page's half of a tap: when a finger last touched anything, and what it
 * pressed.
 *
 * A tap is delivered as the finger lifts, and the browser's click comes after
 * that, to whatever is under the finger by then. Where the tap opened a puzzle
 * or a panel, that is a button nobody has pressed: killer-sudoku and variants
 * both set a tool off that way, by tapping a row where a tool came up under
 * the finger as the screen changed. So the click that belongs to a tap already
 * delivered stops here.
 *
 * Put on with the first control bound, or by the app as it starts, rather than
 * when this file is read, so that the modules around it can still be read
 * outside a browser, as the tests do.
 */
export const watchPointers = (): void => {
  if (watching) return;
  watching = true;
  nowhere = document.createElement('i');
  const early = { capture: true, passive: true };
  window.addEventListener(
    'pointerdown',
    (e) => {
      lastPointer = performance.now();
      lastDown = { x: e.clientX, y: e.clientY, at: lastPointer };
      dealtWith = null;
    },
    early,
  );
  /*
   * After the listener above, which clears `dealtWith`, so this one has the
   * last word on the second of two hurried taps. The time is when the finger
   * went down and not when the page heard of it: a slow phone delivers the
   * second tap only once the new page stands, and judging it by the clock then
   * would let it through.
   */
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!belongsToPageChange(spent, { x: e.clientX, y: e.clientY, at: e.timeStamp })) return;
      e.stopImmediatePropagation();
      dealtWith = nowhere;
    },
    early,
  );
  window.addEventListener(
    'pointerup',
    () => {
      lastPointer = performance.now();
    },
    early,
  );
  window.addEventListener(
    'click',
    (e) => {
      if (dealtWith === null || !fromPointer(e) || dealtWith.contains(e.target as Node)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
};

export function bindTap(node: HTMLElement, options: TapOptions): void {
  watchPointers();
  const holdMs = options.holdMs ?? HOLD_MS;
  let timer: number | undefined;
  let held = false;
  /**
   * Whether the press being lifted began here at all.
   *
   * A press swallowed as the second of two hurried taps never reached this
   * control, and one that began beside a panel ends on whatever the panel was
   * covering. Claiming the click for either would hand it to a button nobody
   * pressed.
   */
  let began = false;
  let start: { x: number; y: number } | null = null;
  let lastTapAt = 0;

  const stopTimer = (): void => {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = undefined;
    node.classList.remove('holding');
  };

  const fireHold = (): void => {
    held = true;
    stopTimer();
    options.onHold?.();
  };

  const fireTap = (): void => {
    const now = performance.now();
    // A second tap inside the window is the same gesture as a long press. The
    // caller has already had the first tap and is expected to undo it.
    if (options.onHold && options.doubleTap !== false && now - lastTapAt < DOUBLE_MS) {
      lastTapAt = 0;
      options.onHold();
      return;
    }
    lastTapAt = now;
    options.onTap?.();
  };

  node.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    held = false;
    began = true;
    start = { x: e.clientX, y: e.clientY };
    if (options.onHold) {
      node.classList.add('holding');
      timer = window.setTimeout(fireHold, holdMs);
    }
    if (options.tapOnDown) {
      stopTimer();
      // The hold timer still has to run, so re-arm it after the tap lands.
      if (options.onHold) {
        node.classList.add('holding');
        timer = window.setTimeout(fireHold, holdMs);
      }
      fireTap();
    }
  });

  node.addEventListener('pointermove', (e) => {
    if (!start) return;
    const drifted = Math.abs(e.clientX - start.x) > DRIFT_PX || Math.abs(e.clientY - start.y) > DRIFT_PX;
    if (drifted) {
      stopTimer();
      if (!options.forgiveDrift) start = null;
    }
  });

  node.addEventListener('pointerup', () => {
    if (!began) return;
    began = false;
    dealtWith = node;
    stopTimer();
    const pressed = start !== null;
    start = null;
    if (held || options.tapOnDown || !pressed) return;
    fireTap();
  });

  const abandon = (): void => {
    stopTimer();
    began = false;
    start = null;
  };
  node.addEventListener('pointercancel', abandon);
  node.addEventListener('pointerleave', abandon);

  /*
   * A press with no finger or mouse behind it: Enter or Space on a focused
   * button, or a screen reader's press. The browser sends a click for those
   * and no pointer events at all, so nothing above hears them, and the keypad,
   * Marks, Check, Hint and Clear simply did nothing from a keyboard. The click
   * that follows a finger or a mouse has already been dealt with by the
   * listeners above and is left alone here. A press of this kind is a tap: a
   * hold has no keyboard equivalent, and the tools that ask for one answer it
   * with their reminder.
   */
  node.addEventListener('click', (e) => {
    if (fromPointer(e)) return;
    options.onTap?.();
  });

  // The browser's own double-click would arrive on top of ours.
  node.addEventListener('dblclick', (e) => e.preventDefault());
  node.addEventListener('contextmenu', (e) => e.preventDefault());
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
