import { clear, el } from '../kit/dom.ts';
import { expectSecondTap } from './pointer.ts';

/**
 * Panels and toasts. Everything that covers the board goes through here, so
 * there is one place that knows what is on top — which is what the back
 * gesture spends, and what Escape closes.
 */

interface Overlay {
  shade: HTMLElement;
  close: (reason: 'action' | 'dismiss') => void;
  dismissable: boolean;
}

const stack: Overlay[] = [];
const openHandlers: (() => void)[] = [];
const closeHandlers: (() => void)[] = [];

export const overlaysOpen = (): number => stack.length;

export function onOverlayOpen(fn: () => void): void {
  openHandlers.push(fn);
}

export function onOverlayClose(fn: () => void): void {
  closeHandlers.push(fn);
}

/**
 * How long a panel that asks for it ignores presses after it appears.
 *
 * A panel opens because of a press, and it opens under the finger that made
 * it. The Solved box is the plain case: the last digit goes in, the box
 * arrives a moment later, and the second half of a hurried double press, which
 * is already on its way, lands on whatever has moved into that spot. On a
 * phone that is the box's own buttons or the shade beside them, so the box is
 * gone before it was read and the player never saw what they finished in.
 *
 * Matched to the double-press window in pointer.ts: inside it a press belongs
 * to the gesture that just happened rather than to what is now on screen.
 */
export const TAP_GUARD_MS = 400;

/** The press a click came from: where the finger went down, and when. */
export interface Press {
  /** Whether it went down on the panel or on the shade around it. */
  inside: boolean;
  /** Whether it went down on the shade itself, beside the panel. */
  onShade: boolean;
  /** Whether the panel was still guarding at that moment. */
  guarded: boolean;
}

/**
 * Whether the click of a press reaches the panel.
 *
 * Judged by where and when the press BEGAN, never by when its click arrived.
 * Asking at the click let a finger that went down inside the guarded moment
 * and lifted after it through, onto whatever had moved under it.
 *
 * Two presses never reach the panel. One that began on the shade while the
 * panel was still guarding: that is the ground beside the box, where the tail
 * of a hurried double press lands, and answering it would take the box away
 * before it was read. And one that began outside the panel altogether: that is
 * the finger that went down on a key the panel then arrived over, however long
 * it was held there.
 *
 * The panel's own buttons answer from the first moment it is on screen. The
 * Solved box waits 480 ms after the last digit for exactly that reason, so
 * that nothing is in flight by the time it arrives, and a Menu that has to be
 * pressed twice is the complaint that put the wait there. Guarding the buttons
 * as well would bring that back.
 *
 * A click with no press behind it, from a keyboard or a screen reader, has no
 * finger to judge and is answered where it is read.
 */
export const pressIsOurs = (press: Press | null): boolean =>
  press !== null && press.inside && !(press.onShade && press.guarded);

export interface PanelOptions {
  title: string;
  /** Shown under the title, in the quieter voice. */
  note?: string;
  /** Buttons along the bottom. The last one is the emphasised one. */
  actions?: { label: string; onClick?: () => void; keep?: boolean; primary?: boolean }[];
  /** A panel that only reports something can be dismissed by tapping outside. */
  dismissable?: boolean;
  /** Fired when the panel is dismissed, not when an action button closes it. */
  onDismiss?: () => void;
  /** Fired once the panel has gone, whichever way it went. */
  onClosed?: () => void;
  /** Extra class on the panel, for the ones that want their own shape. */
  panelClass?: string;
  /** Extra class on the shade behind it, for the ones that leave the page clear. */
  shadeClass?: string;
  /**
   * How long presses are ignored once it appears. Off by default; `TAP_GUARD_MS`
   * for a panel that must be read before it can be closed.
   */
  guardMs?: number;
}

let dialogSerial = 0;

function focusableIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
    (node) => !node.hasAttribute('disabled') && node.tabIndex !== -1,
  );
}

export function openOverlay(body: HTMLElement, options: PanelOptions): HTMLElement {
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const titleId = `kk-dialog-title-${++dialogSerial}`;
  const noteId = options.note ? `kk-dialog-note-${dialogSerial}` : undefined;

  const panel = el('div', {
    class: `panel${options.panelClass ? ` ${options.panelClass}` : ''}`,
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': titleId,
    ...(noteId ? { 'aria-describedby': noteId } : {}),
  });
  const shade = el('div', { class: `shade${options.shadeClass ? ` ${options.shadeClass}` : ''}` }, panel);

  panel.append(
    el(
      'header',
      { class: 'panel-head' },
      el('h2', { id: titleId, text: options.title }),
      options.note ? el('p', { id: noteId, text: options.note }) : null,
    ),
    el('div', { class: 'panel-body' }, body),
  );

  const guardMs = options.guardMs ?? 0;
  let guarding = guardMs > 0;

  /*
   * Every press is written down as it lands, before anything on the panel
   * hears of it, so that its click can be judged by where and when the finger
   * went down. On the document, because the press that matters most is the one
   * that began on a key before this panel arrived over it.
   */
  let press: Press | null = null;
  const watchPress = (e: PointerEvent): void => {
    press = {
      inside: shade.contains(e.target as Node),
      onShade: e.target === shade,
      guarded: guarding,
    };
  };
  document.addEventListener('pointerdown', watchPress, true);

  /*
   * And the tail of the gesture that opened the panel, swallowed on the way
   * down and again when the browser makes a click of it, since preventDefault
   * on a pointer event does not stop the click everywhere. Immediate, because
   * the panel's buttons are under this node and the shade's own dismissal is
   * on it. On the way down only the shade is held: a press on a button is the
   * player answering the panel and is let through from the first moment.
   */
  const hold = (e: Event): void => {
    if (e.type === 'pointerdown') {
      if (!guarding || e.target !== shade) return;
    } else if ((e as MouseEvent).detail === 0 || pressIsOurs(press)) {
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  if (guarding) {
    shade.addEventListener('pointerdown', hold, true);
    shade.addEventListener('click', hold, true);
  }

  /*
   * One of its own buttons has closed it, whichever it was: the second tap of
   * a hurried pair would press whatever stood behind the panel. Not for a tap
   * beside the panel, which lands on the shade and never reaches here: the
   * next tap there is meant and answers at once.
   */
  panel.addEventListener('click', () => {
    if (!panel.isConnected) expectSecondTap();
  });

  const overlay: Overlay = {
    shade,
    dismissable: options.dismissable !== false,
    close: () => undefined,
  };
  const close = (reason: 'action' | 'dismiss' = 'action'): void => {
    const at = stack.indexOf(overlay);
    if (at < 0) return;
    stack.splice(at, 1);
    shade.remove();
    document.removeEventListener('pointerdown', watchPress, true);
    for (const fn of closeHandlers) fn();
    if (reason === 'dismiss') options.onDismiss?.();
    options.onClosed?.();
    if (previous && document.body.contains(previous)) previous.focus({ preventScroll: true });
  };
  overlay.close = close;

  const actions = options.actions ?? [{ label: 'Close' }];
  panel.append(
    el(
      'div',
      { class: 'panel-foot' },
      ...actions.map((action) => {
        const button = el('button', {
          class: action.primary ? 'primary' : '',
          type: 'button',
          text: action.label,
        });
        button.addEventListener('click', () => {
          action.onClick?.();
          if (!action.keep) close('action');
        });
        return button;
      }),
    ),
  );

  if (options.dismissable !== false) {
    shade.addEventListener('click', (e) => {
      if (e.target !== shade) return;
      // A keyboard or a screen reader has no finger to judge, and means it.
      if (e.detail !== 0 && !(press !== null && press.onShade && pressIsOurs(press))) return;
      close('dismiss');
    });
  }

  shade.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const focusable = focusableIn(panel);
    if (focusable.length === 0) {
      e.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      last.focus();
      e.preventDefault();
    } else if (!e.shiftKey && document.activeElement === last) {
      first.focus();
      e.preventDefault();
    }
  });

  document.body.append(shade);
  stack.push(overlay);
  for (const fn of openHandlers) fn();
  /*
   * Counted from the first frame that shows the panel. Laying it out can take a
   * good part of the window on a phone, and the finger does not wait for it.
   */
  if (guarding) {
    requestAnimationFrame(() => {
      window.setTimeout(() => {
        guarding = false;
      }, guardMs);
    });
  }
  const first = focusableIn(panel)[0];
  if (first) first.focus();
  else {
    panel.tabIndex = -1;
    panel.focus();
  }
  return shade;
}

/** Close whatever is on top. Returns false when nothing was open or it cannot be dismissed. */
export function closeTopOverlay(): boolean {
  const top = stack[stack.length - 1];
  if (!top || !top.dismissable) return false;
  top.close('dismiss');
  return true;
}

/** Close every panel. Used when leaving the screen under them. */
export function closeAllOverlays(): void {
  while (stack.length > 0) stack[stack.length - 1].close('action');
}

let toastNode: HTMLElement | null = null;
let toastTimer: number | null = null;

/** A line of text that says what just happened, and then goes away. */
export function toast(message: string, ms = 3200): void {
  if (!toastNode) {
    toastNode = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastNode);
  }
  clear(toastNode);
  toastNode.append(el('span', { text: message }));
  toastNode.classList.add('showing');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastNode?.classList.remove('showing'), ms);
}

/** A yes/no that reads as a sentence rather than a dialog. */
export function confirmPanel(
  title: string,
  note: string,
  confirmLabel: string,
  onConfirm: () => void,
): void {
  openOverlay(el('div'), {
    title,
    note,
    actions: [
      { label: 'Cancel' },
      { label: confirmLabel, onClick: onConfirm, primary: true },
    ],
  });
}
