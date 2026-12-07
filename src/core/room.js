/* ==========================================================================
   SPATIA — room model
   --------------------------------------------------------------------------
   A room is a parametric shape (rectangle or L) turned into a floor outline in
   millimetres. Walls are the outline's edges, in order.
   ========================================================================== */

import { perimeter, signedArea } from './polygon.js';
import { validateOpening as openingProblems } from './layout.js';

/** @typedef {{x: number, y: number}} Pt */

/** Smallest room dimension we accept; anything under this is a typo. */
export const MIN_ROOM_MM = 500;

/**
 * @param {{type: 'rect'|'L', w: number, l: number, nw?: number, nl?: number}} s
 *   w/l are the overall width and length; nw/nl the corner cut out of an L.
 * @returns {Pt[]} positively wound, so each wall's left-hand normal points
 *   into the room (the 2D plan and the 3D walls both rely on this)
 */
export function outlineFromShape(s) {
  const w = Math.max(MIN_ROOM_MM, s.w);
  const l = Math.max(MIN_ROOM_MM, s.l);
  let pts;
  if (s.type === 'L') {
    // The notch can never swallow a whole side.
    const nw = Math.min(Math.max(100, s.nw || 0), w - 100);
    const nl = Math.min(Math.max(100, s.nl || 0), l - 100);
    pts = [
      { x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: l - nl },
      { x: w - nw, y: l - nl }, { x: w - nw, y: l }, { x: 0, y: l },
    ];
  } else {
    pts = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: l }, { x: 0, y: l }];
  }
  return signedArea(pts) < 0 ? pts.reverse() : pts;
}

/**
 * @param {Pt[]} outline
 * @returns {Array<{a: Pt, b: Pt, lengthMm: number, label: string}>}
 */
export function wallsOf(outline) {
  return outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length];
    return { a, b, lengthMm: Math.hypot(b.x - a.x, b.y - a.y), label: String.fromCharCode(65 + i) };
  });
}

/**
 * Paintable wall area: every wall, minus doors and windows.
 * @param {Pt[]} outline
 * @param {number} heightMm
 * @param {Array<{widthMm: number, heightMm: number}>} [openings]
 * @returns {number} square metres
 */
export function wallAreaSqM(outline, heightMm, openings = []) {
  const holes = openings.reduce((sum, o) => sum + o.widthMm * o.heightMm, 0);
  return Math.max(0, perimeter(outline) * heightMm - holes) / 1e6;
}

/**
 * Openings that physically fit: on a real wall, inside its length and under
 * the ceiling, and not overlapping an earlier opening on the same wall.
 * Anything else is skipped by the plan, the 3D view and the paint estimate
 * (the form shows why), so a half-typed door never breaks the model.
 *
 * @param {{shape: Object, heightMm: number, openings: Object[]}} room
 * @returns {Object[]} sorted by wall, then offset
 */
export function usableOpenings(room) {
  const walls = wallsOf(outlineFromShape(room.shape));
  const sorted = [...room.openings].sort((a, b) => a.wall - b.wall || a.offsetMm - b.offsetMm);
  const out = [];
  for (const o of sorted) {
    const wall = walls[o.wall];
    if (!wall || openingProblems(o, wall.lengthMm, room.heightMm).length) continue;
    const prev = out[out.length - 1];
    if (prev && prev.wall === o.wall && o.offsetMm < prev.offsetMm + prev.widthMm) continue;
    out.push(o);
  }
  return out;
}
