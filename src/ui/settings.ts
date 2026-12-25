import type { KeypadSide, LandscapeSide, Settings, Theme } from '../game/storage.ts';
import { POOL_SIZES, exportBackup, importBackup, saveSettings } from '../game/storage.ts';
import { openBackup, saveFile } from '../kit/stored.ts';
import { checkForUpdate, whenUpdateLands } from '../kit/updates.ts';
import type { AppContext } from './app-context.ts';
import { BACKGROUNDS, customPhoto, forgetPhoto, keepPhoto } from './backgrounds.ts';
import { buildStamp, clear, el, many } from '../kit/dom.ts';
import { confirmPanel, openOverlay, toast } from './overlay.ts';

/** Only the on/off settings are switches. */
type BooleanSetting = {
  [K in keyof Settings]: Settings[K] extends boolean ? K : never;
}[keyof Settings];

interface Toggle {
  key: BooleanSetting;
  title: string;
  detail: string;
}

/*
 * One short line under each name, since the screen is read while a puzzle
 * waits behind it. What a hold is, and which keys do what, is in How to play,
 * which has room to explain.
 */
const TOGGLES: Toggle[] = [
  { key: 'allowSingleMark', title: 'Allow single pencil marks', detail: 'A single digit you tap in stays a pencil mark.' },
  {
    key: 'autoRemoveMarks',
    title: 'Tidy pencil marks',
    detail: 'Holding a digit in as the answer removes it from the cells it rules out.',
  },
  { key: 'instantCheck', title: 'Flag broken runs at once', detail: 'A repeat or an overshoot, without waiting for Check.' },
  { key: 'showCombos', title: 'Leave the table up', detail: 'The combination table stays open as you move about.' },
  { key: 'showTimer', title: 'Show the timer', detail: 'The clock keeps running either way.' },
  { key: 'keepAwake', title: 'Keep the screen awake', detail: 'While a puzzle is open.' },
];

/**
 * The guarded tools: the five keys that answer a hold rather than a tap.
 *
 * Clear leads because it is the one that takes work away, and the rest follow
 * in the order they were added. They were once in the order they sit on the
 * bar, and the comment went on saying so after the bar was rearranged for the
 * laptop, where they now run Marks, Check, Hint, Undo, Clear.
 */
const HOLDS: { key: BooleanSetting; label: string }[] = [
  { key: 'clearNeedsHold', label: 'Clear' },
  { key: 'checkNeedsHold', label: 'Check' },
  { key: 'hintNeedsHold', label: 'Hint' },
  { key: 'undoNeedsHold', label: 'Undo' },
  { key: 'marksNeedsHold', label: 'Marks' },
];

const HIGHLIGHTS: { key: BooleanSetting; label: string }[] = [
  { key: 'highlightRuns', label: 'Runs' },
  { key: 'highlightSameDigit', label: 'Same digit' },
];

/*
 * Two settings, as all four DanDoku games now have them. One says which side
 * of the board the keypad stands on where it stands beside it, the other
 * which way round the digits and the tools are inside it. They used to be one
 * row called "Keypad side", which in Kakuro only ever did the second job.
 */
const LANDSCAPE_SIDES: { value: LandscapeSide; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
];

const KEYPAD_SIDES: { value: KeypadSide; label: string }[] = [
  { value: 'left', label: 'Numbers left' },
  { value: 'right', label: 'Numbers right' },
];

const THEMES: { value: Theme; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'night', label: 'Night' },
  { value: 'contrast', label: 'High contrast' },
];

/**
 * A row of buttons where exactly one is on — for the settings that are a
 * choice rather than a switch, and for the Game | Display switch itself.
 */
function picker<T extends string>(
  options: { value: T; label: string }[],
  current: () => T,
  choose: (value: T) => void,
): HTMLElement {
  const tabs = el('div', { class: 'tabs' });
  const draw = (): void => {
    clear(tabs);
    for (const option of options) {
      const on = current() === option.value;
      const button = el('button', {
        class: on ? 'on' : '',
        type: 'button',
        'aria-pressed': String(on),
        text: option.label,
      });
      button.addEventListener('click', () => {
        choose(option.value);
        draw();
      });
      tabs.append(button);
    }
  };
  draw();
  return tabs;
}

/**
 * Switches that belong together, as one row of buttons rather than a row
 * apiece: five ways to guard a tool, two things to tint. They are built like
 * the pickers above and are not pickers — any number can be on at once — so
 * each button says `aria-pressed` for itself instead of claiming to be the
 * one choice made.
 */
function switchGroup(app: AppContext, items: { key: BooleanSetting; label: string }[], after: () => void): HTMLElement {
  const group = el('div', { class: 'tabs' });
  const draw = (): void => {
    clear(group);
    for (const item of items) {
      const on = Boolean(app.settings[item.key]);
      const button = el('button', { class: on ? 'on' : '', type: 'button', 'aria-pressed': String(on), text: item.label });
      button.addEventListener('click', () => {
        app.settings[item.key] = !app.settings[item.key];
        saveSettings(app.settings);
        draw();
        after();
      });
      group.append(button);
    }
  };
  draw();
  return group;
}

/**
 * The background picker: a grid of thumbnails — none, the six drawn patterns
 * and the player's own photo — with a dim slider under it. Each thumbnail is
 * the image itself at small size, so the choice is made by looking rather than
 * by reading a name. Taken from killer-sudoku as written.
 */
function backgroundPicker(app: AppContext): HTMLElement {
  const grid = el('div', { class: 'bg-grid', role: 'group', 'aria-label': 'Background' });
  const file = el('input', { type: 'file', accept: 'image/*' });
  file.hidden = true;

  const choose = (id: string): void => {
    app.settings.background = id;
    saveSettings(app.settings);
    app.applyBackground();
    draw();
  };

  const thumb = (id: string, label: string, image: string | null): HTMLButtonElement => {
    const on = app.settings.background === id;
    const button = el(
      'button',
      { class: on ? 'bg-thumb on' : 'bg-thumb', type: 'button', 'aria-pressed': String(on) },
      el('span', { text: label }),
    );
    if (image !== null) button.style.backgroundImage = `url("${image}")`;
    return button;
  };

  const draw = (): void => {
    clear(grid);
    const none = thumb('none', 'None', null);
    none.addEventListener('click', () => choose('none'));
    grid.append(none);
    for (const choice of BACKGROUNDS) {
      const button = thumb(choice.id, choice.name, choice.image);
      button.addEventListener('click', () => choose(choice.id));
      grid.append(button);
    }
    const photo = customPhoto();
    const own = thumb('custom', photo === null ? 'Upload…' : 'Your photo', photo);
    own.addEventListener('click', () => (photo === null ? file.click() : choose('custom')));
    grid.append(own);
  };

  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    keepPhoto(chosen)
      .then((kept) => {
        if (!kept) {
          toast('Could not keep that photo. Storage is full or private.');
          return;
        }
        choose('custom');
        toast('Your photo is the background.');
      })
      .catch(() => toast('Could not read that image.'));
  });

  const upload = el('button', { type: 'button', text: 'Upload a photo' });
  upload.addEventListener('click', () => file.click());
  const remove = el('button', { type: 'button', text: 'Remove photo' });
  remove.addEventListener('click', () => {
    forgetPhoto();
    if (app.settings.background === 'custom') choose('none');
    else draw();
  });

  const percent = Math.round(app.settings.backgroundDim * 100);
  const dim = el('input', {
    type: 'range',
    min: '0',
    max: '100',
    value: String(percent),
    'aria-label': 'Background dim',
  });
  const readout = el('output', { text: `${percent}%` });
  dim.addEventListener('input', () => {
    app.settings.backgroundDim = Number(dim.value) / 100;
    readout.textContent = `${dim.value}%`;
    saveSettings(app.settings);
    app.applyBackground();
  });

  draw();
  return el(
    'div',
    {},
    grid,
    el('label', { class: 'bg-dim' }, 'Dim', dim, readout),
    el('div', { class: 'tabs bg-photo' }, upload, remove, file),
  );
}

/** A labelled row whose control sits underneath rather than beside it. */
const stacked = (title: string, detail: string | null, control: HTMLElement): HTMLElement =>
  el(
    'div',
    { class: 'setting stacked' },
    el('span', { class: 'label' }, title, detail === null ? null : el('small', { text: detail })),
    control,
  );

export function openSettings(app: AppContext): void {
  /*
   * Two sections, because one list had outgrown a phone — as killer-sudoku
   * found and split it: Game for how the puzzle behaves and how you write into
   * it, Display for how it looks and what the device does. The rows are built
   * once and re-homed on switch, so a toggle keeps its state across tabs.
   */
  const themeRow = stacked(
    'Theme',
    null,
    picker(
      THEMES,
      () => app.settings.theme,
      (theme) => app.setTheme(theme),
    ),
  );

  const backgroundRow = stacked(
    'Background',
    'Behind every screen. Your own photo stays on this device.',
    backgroundPicker(app),
  );

  const landscapeRow = stacked(
    'Keypad side in landscape',
    // The name is the four games' shared one and says landscape, while in all
    // four the keypad now stands beside the board in more than a phone held
    // sideways. The line is the same in all four as well.
    'When the keypad is beside the board.',
    picker(
      LANDSCAPE_SIDES,
      () => app.settings.landscapeSide,
      (side) => {
        app.settings.landscapeSide = side;
        saveSettings(app.settings);
        app.applyKeypadSide();
      },
    ),
  );

  const keypadRow = stacked(
    'Keypad orientation',
    null,
    picker(
      KEYPAD_SIDES,
      () => app.settings.keypadSide,
      (side) => {
        app.settings.keypadSide = side;
        saveSettings(app.settings);
        app.applyKeypadSide();
      },
    ),
  );


  /*
   * The house switch: a square track framed in ink, a square knob that slides
   * across, the whole thing inked in when on. Still a real button with a
   * switch role, so a keyboard and a screen reader can work it — killer draws
   * its rows as plain clickable boxes, and this is the one place Kakuro keeps
   * its own way.
   */
  const toggleRow = (toggle: Toggle): HTMLElement => {
    const knob = el('span', { class: 'switch', 'aria-hidden': 'true' });
    const row = el(
      'button',
      { class: 'setting', type: 'button', role: 'switch' },
      el('span', { class: 'label' }, toggle.title, el('small', { text: toggle.detail })),
      knob,
    );
    const paint = (): void => {
      const on = Boolean(app.settings[toggle.key]);
      knob.classList.toggle('on', on);
      row.setAttribute('aria-checked', String(on));
    };
    row.addEventListener('click', () => {
      app.settings[toggle.key] = !app.settings[toggle.key];
      saveSettings(app.settings);
      paint();
      if (toggle.key === 'keepAwake') app.applyWakeLock();
      else app.refreshBoard();
    });
    paint();
    return row;
  };

  const holdRow = stacked(
    'Needs a hold',
    'So a stray tap does nothing.',
    switchGroup(app, HOLDS, () => app.refreshBoard()),
  );

  const highlightRow = stacked(
    'Highlight',
    null,
    switchGroup(app, HIGHLIGHTS, () => app.refreshBoard()),
  );

  const rows = (keys: BooleanSetting[]): HTMLElement[] =>
    keys.map((key) => {
      const toggle = TOGGLES.find((t) => t.key === key);
      if (!toggle) throw new Error(`no such setting: ${key}`);
      return toggleRow(toggle);
    });

  /*
   * Puzzles per belt, first under Game as killer-sudoku has it. Every grid is
   * made from its number, so a bigger pool adds grids and changes none.
   */
  const poolRow = stacked(
    'Puzzles per belt',
    'More adds new puzzles and keeps the ones you have.',
    picker(
      POOL_SIZES.map((n) => ({ value: String(n), label: n.toLocaleString('en-GB') })),
      () => String(app.settings.poolSize),
      (size) => {
        app.settings.poolSize = Number(size);
        saveSettings(app.settings);
        // The menu behind this panel is counting what is left.
        app.refreshMenu();
      },
    ),
  );

  /*
   * Your data, at the foot of the Game tab. killer-sudoku puts it under both
   * sections; here it stays off Display, which is about how the game looks.
   */
  const exportData = el('button', { type: 'button', text: 'Export data' });
  exportData.addEventListener('click', () => {
    saveFile('kakuro-backup.json', exportBackup());
    toast('Backup downloaded.');
  });

  const file = el('input', { type: 'file', accept: 'application/json,.json' });
  file.hidden = true;
  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    /*
     * The kit opens it and says what is wrong with a file that is not one of
     * these, where a wrong file used to be answered in the browser's own words:
     * "Unexpected token 'h', \"hello\" is not valid JSON".
     */
    void openBackup(chosen, 'kakuro', 'Kakuro', (data) => importBackup(data))
      .then((restored) => {
        // Settings closes on the way back to the menu.
        app.reload();
        const left = restored.damaged === 0 ? '' : ` ${many(restored.damaged, 'game')} in it could not be read and stayed out.`;
        toast(
          restored.settingsOnly
            ? 'Settings restored. That backup is from an older set of puzzles, so its history and games were left out.'
            : `Restored ${many(restored.history, 'puzzle')} and ${many(restored.saves, 'game')}.${left}`,
        );
      })
      .catch((err: unknown) => toast(err instanceof Error ? err.message : 'Could not read that file.'));
  });

  const importData = el('button', { type: 'button', text: 'Import data' });
  importData.addEventListener('click', () =>
    confirmPanel(
      'Replace your data with a backup?',
      'Your history, settings and unfinished games here are replaced by the ones in the file.',
      'Choose file',
      () => file.click(),
    ),
  );

  const dataRow = stacked(
    'Your data',
    'History, settings and unfinished games as a file you keep, apart from the background photo.',
    el('div', { class: 'tabs' }, exportData, importData, file),
  );

  const update = el('button', { type: 'button', text: 'Check for updates' });
  update.addEventListener('click', () => void askForUpdate(update));
  const updateRow = stacked(
    'This app',
    `${buildStamp()}. This asks the site now, and restarts the app if there is a new version.`,
    el('div', { class: 'tabs' }, update),
  );

  const gameRows = [poolRow, ...rows(['allowSingleMark', 'autoRemoveMarks', 'instantCheck']), holdRow, dataRow, updateRow];
  const displayRows = [themeRow, backgroundRow, landscapeRow, keypadRow, highlightRow, ...rows(['showCombos', 'showTimer', 'keepAwake'])];

  let section: 'game' | 'display' = 'game';
  const list = el('div', { class: 'settings-rows' });
  const drawList = (): void => {
    clear(list);
    list.append(...(section === 'game' ? gameRows : displayRows));
  };
  const sections = picker(
    [
      { value: 'game', label: 'Game' },
      { value: 'display', label: 'Display' },
    ],
    () => section,
    (value) => {
      section = value;
      drawList();
    },
  );
  drawList();

  openOverlay(el('div', { class: 'settings' }, el('div', { class: 'section-tabs' }, sections), list), {
    title: 'Settings',
    actions: [{ label: 'Done', primary: true }],
  });
}

/**
 * The update command: ask, say what came of it, and get out of the way.
 *
 * A reload is the only way the running page can become the new version, so
 * `updating` ends in one — after the new worker has taken over, or it would
 * reload into the old cache and nothing would have happened. The game is
 * saved on the way out by the `pagehide` handler in main.ts, so a puzzle in
 * progress survives it.
 */
async function askForUpdate(button: HTMLButtonElement): Promise<void> {
  const label = button.textContent ?? 'Check for updates';
  button.disabled = true;
  button.textContent = 'Checking…';
  const found = await checkForUpdate();
  button.textContent = label;

  if (found === 'updating') {
    // It may be downloading or already in the cache with only the page behind;
    // either way the player asked for the new one and is about to be on it.
    toast('A new version is here. The app will restart.');
    void whenUpdateLands(() => window.location.reload());
    return;
  }
  button.disabled = false;
  if (found === 'offline') toast('No answer from the server. Try again on a connection.');
  else if (found === 'none') toast('Nothing installed here to update. A reload has the latest.');
  else toast('This is the latest version.');
}
