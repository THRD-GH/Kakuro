import { el } from '../kit/dom.ts';
import { closeTopOverlay, openOverlay as openPanel, toast as sayToast } from '../kit/panels.ts';

/**
 * The form a Kakuro panel takes: a heading with its note, a body, and a row of
 * buttons along the foot.
 *
 * What a panel *does* is the kit's — the shade, the keyboard, Escape, the tap
 * beside it, the back gesture, and the list of what is open. Only the shape is
 * here, because each of the four games draws its panels its own way.
 */

export interface PanelOptions {
  title: string;
  /** Shown under the title, in the quieter voice. */
  note?: string;
  /** Buttons along the bottom. The last one is the emphasised one. */
  actions?: { label: string; onClick?: () => void; keep?: boolean; primary?: boolean }[];
  /** A panel that only reports something can be dismissed by tapping outside. */
  dismissable?: boolean;
  /** Fired once the panel has gone, whichever way it went. */
  onClosed?: () => void;
  /** Extra class on the panel, for the ones that want their own shape. */
  panelClass?: string;
  /** Extra class on the shade behind it, for the ones that leave the page clear. */
  shadeClass?: string;
  /**
   * For a panel nobody asked for, such as the Solved box: a tap beside it does
   * not close it unread. `'all'` makes its buttons wait as well, for one that
   * arrives in the middle of play.
   */
  readFirst?: boolean | 'all';
}

let noteSerial = 0;

/**
 * Put a panel on the screen. Gives back the panel itself, for whatever has to
 * stand on it — the fireworks over the Solved box.
 */
export function openOverlay(body: HTMLElement, options: PanelOptions): HTMLElement {
  let panel!: HTMLElement;
  openPanel(
    (close) => {
      const noteId = options.note ? `kk-dialog-note-${++noteSerial}` : undefined;
      panel = el('div', {
        class: `panel${options.panelClass ? ` ${options.panelClass}` : ''}`,
        // The kit names the panel after its heading; the note is Kakuro's own.
        ...(noteId ? { 'aria-describedby': noteId } : {}),
      });

      const actions = options.actions ?? [{ label: 'Close' }];
      panel.append(
        el(
          'header',
          { class: 'panel-head' },
          el('h2', { text: options.title }),
          options.note ? el('p', { id: noteId, text: options.note }) : null,
        ),
        el('div', { class: 'panel-body' }, body),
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
              if (!action.keep) close();
            });
            return button;
          }),
        ),
      );
      return panel;
    },
    {
      // Both classes: `overlay` is what the kit works with, `shade` what the
      // stylesheet has always drawn.
      overlayClass: `shade${options.shadeClass ? ` ${options.shadeClass}` : ''}`,
      dismissable: options.dismissable,
      readFirst: options.readFirst,
      onClosed: options.onClosed,
    },
  );
  return panel;
}

/** Close every panel. Used when leaving the screen under them. */
export function closeAllOverlays(): void {
  while (closeTopOverlay());
}

/** A line of text that says what just happened, and then goes away. */
export const toast = (message: string, ms = 3200): void => sayToast(message, ms);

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

/**
 * The same for the parts of the kit that ask something. They have the whole question in one
 * piece, so what comes after the question mark goes into the note.
 */
export function ask(question: string, onYes: () => void, yesLabel = 'Yes'): void {
  const end = question.indexOf('?') + 1;
  confirmPanel(question.slice(0, end), question.slice(end).trim(), yesLabel, onYes);
}
