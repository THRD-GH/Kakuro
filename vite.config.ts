import { defineConfig } from 'vite';
import { buildStamp } from './tools/kit/stamp.ts';

// `base` is relative so the built site works from any sub-path. dandoku.com
// serves this game from /kakuro/, and its own Pages site serves it from
// /Kakuro/ — the same dist has to run from both.
export default defineConfig({
  base: './',
  // The commit and the time it was made, rather than the time of the build,
  // so that two builds of one commit are the same build byte for byte and
  // nothing downstream calls it a new version. Why that matters in full:
  // tools/kit/stamp.ts.
  define: buildStamp(),
  build: {
    target: 'es2022',
  },
});
