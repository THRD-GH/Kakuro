/**
 * What sits behind the screens. The patterns, the player's photo and the
 * drawing of both are in the kit, shared with the other DanDoku games; what
 * belongs to Kakuro is the key the photo is kept under, which is here so that
 * there is one place to look for it.
 */
import { backgroundsWith } from '../kit/backgrounds.ts';

export { BACKGROUNDS } from '../kit/backgrounds.ts';

/** Under Kakuro's own prefix: the DanDoku games share one address, and so one storage. */
export const { customPhoto, forgetPhoto, keepPhoto, applyBackground } = backgroundsWith('kk:v1:background');
