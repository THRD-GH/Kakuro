// Games carried from one copy of Kakuro to another, in the link itself.
import assert from 'node:assert/strict';
import test from 'node:test';

import { generatePuzzle } from '../src/core/generator.ts';
import {
  loadHistory,
  loadSettings,
  putSave,
  recordFinish,
  saveHistory,
  saveSettings,
} from '../src/game/storage.ts';
import {
  COPIES,
  linkFor,
  otherCopies,
  packGames,
  payloadInHash,
  unpackGames,
} from '../src/game/transfer.ts';

// A minimal localStorage, since node has none.
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};

/** A device with something on it: a finished puzzle, a parked one, a setting. */
function aDeviceWithGames(): void {
  store.clear();
  const id = { size: 9 as const, level: 1 as const, number: 4 };
  const puzzle = generatePuzzle(id);
  saveHistory(recordFinish(loadHistory(), id, 61_000, 0, 0));
  putSave({
    id,
    puzzle,
    values: new Array(81).fill(0),
    marks: new Array(81).fill(0),
    elapsedMs: 12_000,
    hints: 0,
    checks: 0,
    savedAt: 1,
  });
  const settings = loadSettings();
  settings.theme = 'night';
  saveSettings(settings);
}

test('everything a device holds rides in the link and comes back whole', async () => {
  aDeviceWithGames();
  const payload = await packGames();
  const back = (await unpackGames(payload)) as {
    app: string;
    history: Record<string, unknown>;
    saves: unknown[];
    settings: { theme: string };
  };

  assert.equal(back.app, 'kakuro');
  assert.equal(back.settings.theme, 'night');
  assert.equal(Object.keys(back.history).length, 1);
  assert.equal(back.saves.length, 1);
});

test('the games are squeezed, so a full device still fits in an address', async () => {
  aDeviceWithGames();
  const payload = await packGames();
  // A 9x9 save alone is a few thousand characters of JSON.
  assert.ok(payload.startsWith('1z.'), 'gzip is used where the platform has it');
  assert.ok(payload.length < 2000, `a small device packs small, got ${payload.length}`);
  // And nothing in it needs escaping on the way through a share sheet.
  assert.match(payload.slice(3), /^[A-Za-z0-9_-]+$/);
});

test('a link that is not ours is refused by name, not by exception', async () => {
  await assert.rejects(unpackGames('have some games'), /does not carry Kakuro games/);
  await assert.rejects(unpackGames('2.AAAA'), /does not carry Kakuro games/);
});

test('a link of ours that has been cut in half says it is damaged', async () => {
  aDeviceWithGames();
  const payload = await packGames();
  await assert.rejects(unpackGames(payload.slice(0, payload.length - 20)), /damaged/);
});

test('the payload is found in a fragment that carries other things too', () => {
  assert.equal(payloadInHash('#games=1z.AAA'), '1z.AAA');
  assert.equal(payloadInHash('#from=here&games=1z.AAA'), '1z.AAA');
  assert.equal(payloadInHash('#somethingelse=1'), null);
  assert.equal(payloadInHash(''), null);
});

test('the copy you are on is not offered as somewhere to move to', () => {
  const here = COPIES[0]!;
  const away = otherCopies(`${here.url}?p=20-5-382`);
  assert.equal(away.length, COPIES.length - 1);
  assert.ok(!away.some((copy) => copy.url === here.url));
  // A development server is neither, so both are there to be tried.
  assert.equal(otherCopies('http://127.0.0.1:5175/').length, COPIES.length);
});

test('the link is the other address with the games after the hash', () => {
  const link = linkFor(COPIES[0]!, '1z.AAA');
  assert.equal(link, `${COPIES[0]!.url}#games=1z.AAA`);
  assert.equal(payloadInHash(new URL(link).hash), '1z.AAA');
});

test('too much to carry is said plainly, not sent as a broken address', () => {
  assert.throws(() => linkFor(COPIES[0]!, 'A'.repeat(200_001)), /Export a file/);
});
