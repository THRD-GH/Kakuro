import { defineConfig } from 'vite';
import { page } from './tools/kit/page.ts';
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
  // The head of the page: the colours it had last, before anything is drawn,
  // the card a shared link shows, and what is said if the game never starts.
  plugins: [page({ slug: 'kakuro', prefix: 'kk', app: 'kakuro' })],
  build: {
    target: 'es2022',
  },
});
