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
  HOME,
  OLD,
  hasMovedOn,
  linkFor,
  onwardsFrom,
  otherCopies,
  packGames,
  payloadInHash,
  sentInHash,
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
  recordFinish(id, 61_000, 0, 0);
  putSave({
    id,
    puzzle,
    values: new Array(81).fill(0),
    marks: new Array(81).fill(0),
    past: [[10, 0, 0]],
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
    saves: { past: number[][] }[];
    settings: { theme: string };
  };

  assert.equal(back.app, 'kakuro');
  assert.equal(back.settings.theme, 'night');
  assert.equal(Object.keys(back.history).length, 1);
  assert.equal(back.saves.length, 1);
  assert.deepEqual(back.saves[0].past, [[10, 0, 0]]);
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

test('home is where games go, and home itself is offered nowhere', () => {
  assert.deepEqual(otherCopies(`${HOME.url}?p=20-5-382`), []);
  assert.deepEqual(otherCopies(OLD[0]!.url), [HOME]);
  // A development server is neither, and is offered home like anywhere else.
  assert.deepEqual(otherCopies('http://127.0.0.1:5175/'), [HOME]);
});

test('the link is the other address with the games after the hash', () => {
  const link = linkFor(HOME, '1z.AAA');
  assert.equal(link, `${HOME.url}#games=1z.AAA`);
  assert.equal(payloadInHash(new URL(link).hash), '1z.AAA');
});

test('too much to carry is said plainly, not sent as a broken address', () => {
  assert.throws(() => linkFor(HOME, 'A'.repeat(200_001)), /Export a file/);
});

// --------------------------------------------------- the address it moved from

test('only the addresses the game left send anyone on', () => {
  assert.ok(hasMovedOn(OLD[0]!.url));
  assert.ok(hasMovedOn(`${OLD[0]!.url}?p=20-5-382&g=1`));
  // Home does not send people home: that is the circle to avoid.
  assert.ok(!hasMovedOn(HOME.url));
  assert.ok(!hasMovedOn(`${HOME.url}#games=1z.AAA`));
  // Nor does a development server, where the game has not moved from.
  assert.ok(!hasMovedOn('http://127.0.0.1:5175/?p=20-5-382'));
});

test('the puzzle someone followed a link to travels with them', () => {
  const onwards = onwardsFrom(`${OLD[0]!.url}?p=20-5-382&g=1`, '1z.AAA');
  const url = new URL(onwards);
  assert.equal(url.origin + url.pathname, HOME.url.replace(/\/$/, '') + '/');
  assert.equal(url.searchParams.get('p'), '20-5-382');
  assert.equal(url.searchParams.get('g'), '1');
  assert.equal(payloadInHash(url.hash), '1z.AAA');
});

test('a device with nothing to carry is simply sent on', () => {
  const url = new URL(onwardsFrom(OLD[0]!.url, null));
  assert.equal(url.hash, '');
  assert.equal(url.search, '');
  assert.equal(url.toString(), HOME.url);
});

test('whatever was already in the fragment goes too', () => {
  const url = new URL(onwardsFrom(`${OLD[0]!.url}#tab=stats`, '1z.AAA'));
  assert.equal(payloadInHash(url.hash), '1z.AAA');
  assert.equal(new URLSearchParams(url.hash.slice(1)).get('tab'), 'stats');
});

test('games too big for an address stop the move rather than being dropped', () => {
  assert.throws(() => onwardsFrom(OLD[0]!.url, 'A'.repeat(200_001)), /Export a file/);
});

test('games sent on are marked as sent, and a link someone was given is not', () => {
  const sent = new URL(onwardsFrom(OLD[0]!.url, '1z.AAA'));
  assert.ok(sentInHash(sent.hash), 'the old address sent these');
  assert.equal(payloadInHash(sent.hash), '1z.AAA');

  // A link made to be handed to someone, who opens it because they chose to.
  assert.ok(!sentInHash(new URL(linkFor(HOME, '1z.AAA')).hash));
  // Nothing carried, nothing to mark.
  assert.ok(!sentInHash(new URL(onwardsFrom(OLD[0]!.url, null)).hash));
});
