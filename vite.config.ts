import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

function git(args: string): string {
  return execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] })
    .toString()
    .trim();
}

/**
 * Short commit of the build, with a `+` when the tree it was built from had
 * uncommitted work in it, or 'dev' outside a git checkout.
 */
function commit(): string {
  try {
    const sha = git('rev-parse --short HEAD');
    return git('status --porcelain') === '' ? sha : `${sha}+`;
  } catch {
    return 'dev';
  }
}

/**
 * When the commit was made, which is not when this build ran, and the
 * difference is the point.
 *
 * Vite names each asset after a hash of its contents, and the stamp rides in
 * the main chunk, so a clock in here means two builds of one commit are two
 * different builds as far as everything downstream can tell: a new file name,
 * a new worker version, a precache of bytes the device already has, the
 * "A new version is ready" toast, and Check for updates answering that there
 * is one, because what it compares is the names of the files a page asks for.
 * dandoku.com rebuilds every game on every deploy of its own, so a line of
 * copy changed on the hub's front page would have pushed all of that to a
 * phone with nothing in this game changed at all.
 *
 * Taken from the commit instead, the whole dist is byte for byte the same
 * every time it is built from the same source, and all of that stays quiet
 * until something has actually moved.
 */
function committedAt(): string {
  try {
    return new Date(git('log -1 --format=%cI')).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

// `base` is relative so the built site works from any sub-path. dandoku.com
// serves this game from /kakuro/, and its own Pages site serves it from
// /Kakuro/ — the same dist has to run from both.
export default defineConfig({
  base: './',
  define: {
    __BUILD_COMMIT__: JSON.stringify(commit()),
    __BUILD_TIME__: JSON.stringify(committedAt()),
  },
  build: {
    target: 'es2022',
  },
});
