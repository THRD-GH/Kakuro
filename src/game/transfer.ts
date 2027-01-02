/**
 * Carrying your games from one copy of Kakuro to another.
 *
 * The game is served from more than one address, and what a browser keeps is
 * kept per address: the history, the settings and the unfinished games on
 * `thrd-gh.github.io` are not the ones on `dandoku.com`, and no page on either
 * can read the other's. Moving house therefore means taking the data with
 * you, and the file in Export is a poor way to do it on a phone, where it
 * means a download, a file picker and two trips through Settings.
 *
 * So the games travel in the link itself. Everything Export writes is
 * squeezed and written into the fragment, the part after the `#`, which the
 * browser never puts in a request: the host at the other end serves its page
 * without ever being sent what the link is carrying. The copy at that address
 * reads it as it starts, takes the games in, and clears the link.
 */
import type { Backup } from './storage.ts';
import { exportBackup } from './storage.ts';

/** Where Kakuro is served, newest home first. */
export interface Copy {
  /** As it reads on a button: the address, not a name for it. */
  name: string;
  url: string;
}

/** Where the game lives. */
export const HOME: Copy = { name: 'dandoku.com', url: 'https://dandoku.com/kakuro/' };

/**
 * Where it used to live.
 *
 * These addresses still serve the game, since the same build is published to
 * both and the worker on a phone keeps its own copy of whichever one it was
 * installed from. What they no longer do is keep a player there: a page
 * served from one of them sends its visitor home, with this device's games if
 * it is holding any and they have not gone across already.
 */
export const OLD: Copy[] = [{ name: 'thrd-gh.github.io', url: 'https://thrd-gh.github.io/Kakuro/' }];

/** Whether this page is being served from an address the game has left. */
export function hasMovedOn(here: string): boolean {
  return OLD.some((copy) => here.startsWith(copy.url));
}

/**
 * Where games can be sent from here: home, unless this is home. An old
 * address is never offered, since anything sent there would be sent straight
 * back, and a development server is offered home like anywhere else, which is
 * how this is tried before it is needed.
 */
export function otherCopies(here: string): Copy[] {
  return here.startsWith(HOME.url) ? [] : [HOME];
}

/** The key the games travel under, and the format they are written in. */
const KEY = 'games';
const PLAIN = '1';
const SQUEEZED = '1z';

/**
 * Set on a link nobody chose to open: the old address sending a player on,
 * rather than a link they were given and followed. The games are the same
 * either way, and so is everything done with them; it decides only whether an
 * arrival that brings nothing is worth remarking on.
 */
const SENT = 'sent';

/**
 * A link long enough to be refused somewhere between the share sheet and the
 * address bar. Nobody is likely to hold that much: a dozen part-finished grids
 * of the largest size squeeze to half of it with a thousand moves in each, and
 * it takes about 2,700 in every one of them to fill it. It is here so that the
 * day something does, it says so instead of opening an address that was
 * quietly cut in half.
 */
const MAX_LINK = 200_000;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  // In chunks: the argument list of one call is not a place for a whole save.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  // URL-safe, and unpadded, so that nothing on the way rewrites it.
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Gzip, where the browser has it. Everything since 2023 does. */
const canSqueeze = (): boolean =>
  typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function squeeze(bytes: Uint8Array): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

async function open(bytes: Uint8Array): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

/** Everything this device holds, as the text that travels in a link. */
export async function packGames(): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(exportBackup()));
  if (!canSqueeze()) return `${PLAIN}.${toBase64(json)}`;
  return `${SQUEEZED}.${toBase64(await squeeze(json))}`;
}

/** And back again. Anything that is not one of ours is refused by name. */
export async function unpackGames(payload: string): Promise<unknown> {
  const dot = payload.indexOf('.');
  const format = dot < 0 ? '' : payload.slice(0, dot);
  if (format !== PLAIN && format !== SQUEEZED) {
    throw new Error('That link does not carry Kakuro games.');
  }

  let bytes: Uint8Array;
  try {
    bytes = fromBase64(payload.slice(dot + 1));
    if (format === SQUEEZED) bytes = await open(bytes);
  } catch {
    throw new Error('That link is damaged, so the games in it could not be read.');
  }

  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new Error('That link is damaged, so the games in it could not be read.');
  }
}

function capped(link: string): string {
  if (link.length > MAX_LINK) {
    throw new Error('There is too much here for a link. Export a file and import it there instead.');
  }
  return link;
}

/** The address of another copy, carrying what has already been packed. */
export function linkFor(copy: Copy, payload: string): string {
  return capped(`${copy.url}#${KEY}=${payload}`);
}

/**
 * Home, as reached from an address the game has left.
 *
 * Whatever the old address was asked for is asked of the new one: a link to a
 * particular puzzle is a query, so it travels as it stands and the player
 * lands on the grid they followed rather than the menu. The games ride in the
 * fragment beside anything already there.
 */
export function onwardsFrom(here: string, carrying: string | null): string {
  const from = new URL(here);
  const to = new URL(HOME.url);
  to.search = from.search;

  const fragment = new URLSearchParams(from.hash.replace(/^#/, ''));
  if (carrying !== null) {
    fragment.set(KEY, carrying);
    fragment.set(SENT, '1');
  }
  const left = fragment.toString();
  to.hash = left === '' ? '' : `#${left}`;

  return capped(to.toString());
}

/** The same, packing as it goes. */
export async function linkTo(copy: Copy): Promise<string> {
  return linkFor(copy, await packGames());
}

/** Whether the other copy is there to be moved to. */
export type Reception = 'ready' | 'missing' | 'unreachable';

/**
 * Asked before a move, because the address being right does not mean the game
 * is at it: a copy can be planned, or moved again, long before anyone edits
 * the list above. Both copies are served with `Access-Control-Allow-Origin`,
 * so the answer can be read from here, and a tap that would have landed on
 * somebody's 404 with a pocketful of games says so instead.
 */
export async function receptionAt(copy: Copy): Promise<Reception> {
  try {
    const answer = await fetch(copy.url, { method: 'HEAD', cache: 'no-store' });
    return answer.ok ? 'ready' : 'missing';
  } catch {
    // Offline, or a host that will not say. Either way the page at the other
    // end could not load to take the games in.
    return 'unreachable';
  }
}

/** What a link is carrying, if it is carrying anything. */
export function payloadInHash(hash: string): string | null {
  return new URLSearchParams(hash.replace(/^#/, '')).get(KEY);
}

export function gamesInLink(): string | null {
  return payloadInHash(window.location.hash);
}

/** Whether the games in the address were sent rather than asked for. */
export function sentInHash(hash: string): boolean {
  return new URLSearchParams(hash.replace(/^#/, '')).get(SENT) === '1';
}

export function wasSentOn(): boolean {
  return sentInHash(window.location.hash);
}

/**
 * Taken out of the address before anything is done with it, so that a refresh
 * cannot bring the same games in twice and the games are not left sitting in
 * the address bar afterwards.
 */
export function clearGamesLink(): void {
  const url = new URL(window.location.href);
  const rest = new URLSearchParams(url.hash.replace(/^#/, ''));
  if (!rest.has(KEY)) return;
  rest.delete(KEY);
  rest.delete(SENT);
  const left = rest.toString();
  url.hash = left ? `#${left}` : '';
  window.history.replaceState(null, '', url.toString());
}

/** For the tests: the shape that travels, without a round trip through a URL. */
export type { Backup };
