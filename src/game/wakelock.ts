/**
 * Keep the screen on while a puzzle is open. A kakuro is read as much as it is
 * played, and a phone that dims every thirty seconds while you count a run is
 * its own kind of difficulty.
 *
 * Two things make it fiddly. The lock needs a secure context, and the browser
 * drops it whenever the page is hidden — switching apps, locking the phone by
 * hand — without saying that it will not come back. So what the game wants is
 * kept here, and the lock is taken again whenever the page returns, for as
 * long as the caller still wants it.
 */
let sentinel: WakeLockSentinel | null = null;
let wanted = false;
let watching = false;

async function acquire(): Promise<void> {
  if (!wanted || sentinel !== null || document.hidden) return;
  if (!('wakeLock' in navigator)) return;
  try {
    const held = await navigator.wakeLock.request('screen');
    /*
     * Let go by the browser rather than by us, so that a later return to the
     * page asks for a fresh lock instead of trusting one that is already gone.
     */
    held.addEventListener('release', () => {
      if (sentinel === held) sentinel = null;
    });
    sentinel = held;
    /*
     * Wanted no longer, the request having been in flight when the player left
     * the puzzle. There was nothing to release at the moment they left, and
     * nothing looked again when the lock arrived, so leaving a puzzle quickly
     * held the screen awake with nothing open.
     */
    if (!wanted) void release();
  } catch {
    // Refused: no secure context, an unsupported browser, or a flat battery.
    // Nothing to tell the player about — the puzzle plays either way.
    sentinel = null;
  }
}

async function release(): Promise<void> {
  const held = sentinel;
  sentinel = null;
  try {
    await held?.release();
  } catch {
    // Already gone.
  }
}

/** Hold the screen awake, or stop holding it. Safe to call repeatedly. */
export function keepScreenAwake(on: boolean): void {
  wanted = on;
  if (!watching) {
    watching = true;
    document.addEventListener('visibilitychange', () => {
      // Let go here too: the browser is expected to, but is not obliged to.
      if (document.hidden) void release();
      else void acquire();
    });
  }
  if (on) void acquire();
  else void release();
}
