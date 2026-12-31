/**
 * The drawings that only Kakuro has, with the kit's pen, so that they read as one set with
 * the rest of the keys. All the others are in ../kit/icons.ts.
 */
import { icon, line } from '../kit/icons.ts';

/** Two arrows pulling apart on the diagonal. */
export const zoomIcon = (): SVGSVGElement =>
  icon(undefined, line('M9.5 2.75h3.75V6.5'), line('M13.25 2.75l-4 4'), line('M6.5 13.25H2.75V9.5'), line('M2.75 13.25l4-4'));

/** The same arrows turned inward: zoomed in, the next press comes back out. */
export const unzoomIcon = (): SVGSVGElement =>
  icon(undefined, line('M9.25 3.25v3.5h3.5'), line('M13.25 2.75l-4 4'), line('M6.75 12.75v-3.5h-3.5'), line('M2.75 13.25l4-4'));

/** A table with a heading row: the combinations. */
export const tableIcon = (): SVGSVGElement =>
  icon(undefined, line('M3.2 2.8h9.6a1 1 0 0 1 1 1v8.4a1 1 0 0 1-1 1H3.2a1 1 0 0 1-1-1V3.8a1 1 0 0 1 1-1z'), line('M2.2 6.3h11.6M2.2 9.8h11.6M6.3 6.3v6.9'));
