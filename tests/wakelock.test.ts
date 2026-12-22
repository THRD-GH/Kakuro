// The screen lock, against a stand-in for the browser: a phone is the only
// place to see it work, but the fiddly part is the bookkeeping, and that can
// be read here.
import assert from 'node:assert/strict';
import test from 'node:test';

type Listener = () => void;

const log: string[] = [];

/** A lock as the browser hands it over, including letting go of it itself. */
class FakeLock {
  released = false;
  private listeners: Listener[] = [];

  addEventListener(type: string, fn: Listener): void {
    if (type === 'release') this.listeners.push(fn);
  }

  async release(): Promise<void> {
    this.released = true;
    log.push('let go');
    this.taken();
  }

  /** The browser taking the lock back of its own accord. */
  taken(): void {
    for (const fn of this.listeners) fn();
  }
}

const page = {
  hidden: false,
  listeners: [] as Listener[],
  addEventListener(_type: string, fn: Listener): void {
    this.listeners.push(fn);
  },
  /** A visibility change, as the document reports one. */
  turn(hidden: boolean): void {
    this.hidden = hidden;
    for (const fn of this.listeners) fn();
  },
};

let pending: ((lock: FakeLock) => void) | null = null;

const wakeLock = {
  request(type: string): Promise<FakeLock> {
    log.push(`asked for ${type}`);
    return new Promise((resolve) => {
      pending = resolve;
    });
  },
};

(globalThis as { document?: unknown }).document = page;
Object.defineProperty(globalThis, 'navigator', {
  value: { wakeLock },
  configurable: true,
  writable: true,
});

const { keepScreenAwake } = await import('../src/game/wakelock.ts');

/** Let the promises inside the module run out. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i += 1) await Promise.resolve();
};

/** The browser granting the lock that was asked for. */
async function grant(): Promise<FakeLock> {
  const waiting = pending;
  assert.ok(waiting, 'a lock was asked for');
  pending = null;
  const lock = new FakeLock();
  waiting(lock);
  await settle();
  return lock;
}

/** Back to no puzzle open, no lock held and nothing in the log. */
async function fresh(): Promise<void> {
  keepScreenAwake(false);
  page.hidden = false;
  await settle();
  pending = null;
  log.length = 0;
}

test('a lock is asked for while a puzzle is open and let go when it closes', async () => {
  await fresh();
  keepScreenAwake(true);
  assert.deepEqual(log, ['asked for screen']);
  const lock = await grant();

  keepScreenAwake(false);
  await settle();
  assert.ok(lock.released);
  assert.deepEqual(log, ['asked for screen', 'let go']);
});

/*
 * The fault Dan found: the screen stayed awake after leaving a puzzle quickly.
 * Asking for a lock takes a moment, and a player who opens a puzzle and goes
 * straight back out is gone before the answer comes.
 */
test('a lock that arrives after the puzzle was left is let go, not kept', async () => {
  await fresh();
  keepScreenAwake(true);
  keepScreenAwake(false);
  const lock = await grant();
  assert.ok(lock.released, 'the lock that turned up late was let go');

  // Nothing is being held, so the next puzzle asks for its own.
  keepScreenAwake(true);
  await settle();
  assert.deepEqual(log, ['asked for screen', 'let go', 'asked for screen']);
});

test('a lock the browser takes back is asked for again', async () => {
  await fresh();
  keepScreenAwake(true);
  const lock = await grant();

  // The browser letting go on its own, with the puzzle still open.
  lock.taken();
  await settle();
  keepScreenAwake(true);
  await settle();
  assert.deepEqual(log, ['asked for screen', 'asked for screen'], 'asked again');
});

test('a hidden page holds nothing, and the lock comes back with the player', async () => {
  await fresh();
  page.hidden = true;
  keepScreenAwake(true);
  await settle();
  assert.deepEqual(log, [], 'a hidden page is not worth a lock');

  page.turn(false);
  await grant();
  assert.deepEqual(log, ['asked for screen']);

  // Hidden again: the browser does this for us, but it is not obliged to.
  page.turn(true);
  await settle();
  assert.deepEqual(log, ['asked for screen', 'let go']);

  // And back, with the puzzle still open.
  page.turn(false);
  await grant();
  assert.deepEqual(log, ['asked for screen', 'let go', 'asked for screen']);
});
