import type { Settings } from '../game/storage.ts';
import { POOL_SIZES, exportBackup, importBackup, saveSettings } from '../game/storage.ts';
import { holdRow } from '../kit/holds.ts';
import { backgroundRow, buttons, choice, dataRow, sections, settingRow, switchRow, updateRow } from '../kit/settings.ts';
import { THEMES } from '../kit/theme.ts';
import type { AppContext } from './app-context.ts';
import * as backgrounds from './backgrounds.ts';
import { ask, openOverlay } from './overlay.ts';

/** Only the on/off settings are switches. */
type BooleanSetting = {
  [K in keyof Settings]: Settings[K] extends boolean ? K : never;
}[keyof Settings];

/**
 * Two sections, because one list had outgrown a phone: Game for how the puzzle
 * behaves and how you write into it, Display for how it looks and what the
 * device does.
 *
 * One short line under each name, since the screen is read while a puzzle
 * waits behind it. What a hold is, and which keys do what, is in How to play,
 * which has room to explain.
 */
export function openSettings(app: AppContext): void {
  const { settings } = app;

  const flip = (key: BooleanSetting): void => {
    settings[key] = !settings[key];
    saveSettings(settings);
    if (key === 'keepAwake') app.applyWakeLock();
    else app.refreshBoard();
  };
  const toggle = (key: BooleanSetting, title: string, detail: string): HTMLElement =>
    switchRow(title, detail, () => settings[key], () => flip(key));
  /** Switches that are one idea between them share a row of buttons. */
  const several = (...switches: [key: BooleanSetting, label: string][]): HTMLElement =>
    buttons(switches.map(([key, label]) => ({ label, on: () => settings[key], press: () => flip(key) })));
  /** Which side of the board the keypad is on, and which side of the keypad the digits are on. */
  const side = (key: 'landscapeSide' | 'keypadSide', left: string, right: string): HTMLElement =>
    choice(
      [
        { value: 'left', label: left },
        { value: 'right', label: right },
      ],
      () => settings[key],
      (value) => {
        settings[key] = value;
        saveSettings(settings);
        app.applyKeypadSide();
      },
    );

  const rows = sections({
    Game: [
      settingRow(
        'Puzzles per belt',
        'More adds new puzzles and keeps the ones you have.',
        choice(
          POOL_SIZES.map((value) => ({ value, label: value.toLocaleString('en-GB') })),
          () => settings.poolSize,
          (size) => {
            settings.poolSize = size;
            saveSettings(settings);
            // The menu behind this panel is counting what is left.
            app.refreshMenu();
          },
        ),
      ),
      toggle('allowSingleMark', 'Allow single pencil marks', 'A single digit you tap in stays a pencil mark.'),
      toggle('autoRemoveMarks', 'Tidy pencil marks', 'Holding a digit in as the answer removes it from the cells it rules out.'),
      toggle('instantCheck', 'Flag broken runs at once', 'A repeat or an overshoot, without waiting for Check.'),
      holdRow(
        settings,
        // Clear leads because it is the one that takes work away.
        [
          ['clearNeedsHold', 'Clear'],
          ['checkNeedsHold', 'Check'],
          ['hintNeedsHold', 'Hint'],
          ['undoNeedsHold', 'Undo'],
          ['marksNeedsHold', 'Marks'],
        ],
        () => saveSettings(settings),
      ),
      dataRow({
        app: 'kakuro',
        name: 'Kakuro',
        make: exportBackup,
        restore(data) {
          const restored = importBackup(data);
          if (!restored.settingsOnly) return restored;
          return { ...restored, said: 'Settings restored. That backup is from an older set of puzzles, so its history and games were left out.' };
        },
        // Settings closes on the way back to the menu.
        restored: () => app.reload(),
        ask,
      }),
      updateRow(),
    ],
    Display: [
      settingRow('Theme', null, choice(THEMES, () => settings.theme, (theme) => app.setTheme(theme))),
      backgroundRow(settings, backgrounds, () => {
        saveSettings(settings);
        app.applyBackground();
      }),
      // The name is the four games' shared one and says landscape, while in all
      // four the keypad now stands beside the board in more than a phone held
      // sideways. The line is the same in all four as well.
      settingRow('Keypad side in landscape', 'When the keypad is beside the board.', side('landscapeSide', 'Left', 'Right')),
      settingRow('Keypad orientation', null, side('keypadSide', 'Numbers left', 'Numbers right')),
      settingRow('Highlight', null, several(['highlightRuns', 'Runs'], ['highlightSameDigit', 'Same digit'])),
      toggle('showCombos', 'Leave the table up', 'The combination table stays open as you move about.'),
      toggle('showTimer', 'Show the timer', 'The clock keeps running either way.'),
      toggle('keepAwake', 'Keep the screen awake', 'While a puzzle is open.'),
    ],
  });

  openOverlay(rows, { title: 'Settings', actions: [{ label: 'Done', primary: true }] });
}
