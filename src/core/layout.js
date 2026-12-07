/* ==========================================================================
   SPATIA — layout validation
   --------------------------------------------------------------------------
   Furniture that overlaps, doors that cannot open, and corridors too narrow to
   walk down are all mistakes that are cheap to catch here and ruinously
   expensive to catch after a container has shipped from Guangzhou.

   Clearances below are sensible hospitality defaults, not building code. They
   are advisory: the designer can overrule any of them, but should have to do
   it deliberately.
   ========================================================================== */

import { pointInPolygon } from './polygon.js';

/** @typedef {{x: number, y: number}} Pt */

/**
 * Advisory clearances, in millimetres.
 * @type {Record<string, {mm: number, label: string}>}
 */
export const CLEARANCES = {
  walkway: { mm: 900, label: 'Main walkway' },
  bedSide: { mm: 600, label: 'Access beside a bed' },
  doorSwing: { mm: 800, label: 'Door swing' },
  seatPullout: { mm: 750, label: 'Chair pull-out behind a seat' },
  wardrobeFront: { mm: 900, label: 'Wardrobe door opening' },
};

/**
 * An oriented rectangle occupying floor space.
 * @typedef {Object} Footprint
 * @property {string} id
 * @property {Pt} centreMm
 * @property {number} widthMm
 * @property {number} depthMm
 * @property {number} rotationDeg
 */

/**
 * The four corners of an oriented footprint, in world millimetres.
 * @param {Footprint} f
 * @returns {Pt[]}
 */
export function footprintCorners(f) {
  const rad = (f.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = f.widthMm / 2;
  const hd = f.depthMm / 2;
  return [
    { x: -hw, y: -hd },
    { x: hw, y: -hd },
    { x: hw, y: hd },
    { x: -hw, y: hd },
  ].map((p) => ({
    x: f.centreMm.x + p.x * cos - p.y * sin,
    y: f.centreMm.y + p.x * sin + p.y * cos,
  }));
}

/**
 * Project a set of points onto an axis and return the interval they cover.
 * @param {Pt[]} points
 * @param {Pt} axis unit vector
 * @returns {{min: number, max: number}}
 */
function projectOnto(points, axis) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    const v = p.x * axis.x + p.y * axis.y;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max };
}

/**
 * Do two oriented rectangles overlap? Separating Axis Theorem — for two
 * rectangles it suffices to test the four edge normals.
 *
 * @param {Footprint} a
 * @param {Footprint} b
 * @param {number} [gapMm=0] treat the pieces as this much larger on every side
 * @returns {boolean}
 */
export function footprintsOverlap(a, b, gapMm = 0) {
  const pad = (f) => ({ ...f, widthMm: f.widthMm + gapMm * 2, depthMm: f.depthMm + gapMm * 2 });
  const cornersA = footprintCorners(gapMm ? pad(a) : a);
  const cornersB = footprintCorners(gapMm ? pad(b) : b);

  for (const { rotationDeg } of [a, b]) {
    const rad = (rotationDeg * Math.PI) / 180;
    const axes = [
      { x: Math.cos(rad), y: Math.sin(rad) },
      { x: -Math.sin(rad), y: Math.cos(rad) },
    ];
    for (const axis of axes) {
      const pa = projectOnto(cornersA, axis);
      const pb = projectOnto(cornersB, axis);
      if (pa.max < pb.min || pb.max < pa.min) return false; // separating axis found
    }
  }
  return true;
}

/**
 * Is every corner of a footprint inside the room outline?
 * @param {Footprint} f
 * @param {Pt[]} outline
 * @returns {boolean}
 */
export function footprintInsideRoom(f, outline) {
  return footprintCorners(f).every((c) => pointInPolygon(c, outline));
}

/**
 * @typedef {Object} LayoutIssue
 * @property {'overlap'|'outside-room'|'clearance'} kind
 * @property {'error'|'warning'} severity
 * @property {string[]} footprintIds
 * @property {string} message
 */

/**
 * Check a room layout and report everything wrong with it.
 *
 * Overlaps and out-of-room placements are errors: they are physically
 * impossible. Tight clearances are warnings: they are legal, just unpleasant.
 *
 * @param {Footprint[]} footprints
 * @param {Pt[]} outline room floor polygon
 * @param {Object} [options]
 * @param {number} [options.walkwayMm] override the default walkway clearance
 * @returns {LayoutIssue[]}
 */
export function validateLayout(footprints, outline, { walkwayMm = CLEARANCES.walkway.mm } = {}) {
  const issues = [];

  for (let i = 0; i < footprints.length; i++) {
    const a = footprints[i];

    if (outline && outline.length >= 3 && !footprintInsideRoom(a, outline)) {
      issues.push({
        kind: 'outside-room',
        severity: 'error',
        footprintIds: [a.id],
        message: `${a.id} extends beyond the room outline.`,
      });
    }

    for (let j = i + 1; j < footprints.length; j++) {
      const b = footprints[j];

      if (footprintsOverlap(a, b)) {
        issues.push({
          kind: 'overlap',
          severity: 'error',
          footprintIds: [a.id, b.id],
          message: `${a.id} and ${b.id} occupy the same floor space.`,
        });
        continue; // a clearance warning on top of an overlap is just noise
      }

      // Not touching, but are they close enough to block passage?
      if (footprintsOverlap(a, b, walkwayMm / 2)) {
        issues.push({
          kind: 'clearance',
          severity: 'warning',
          footprintIds: [a.id, b.id],
          message: `Less than ${walkwayMm} mm between ${a.id} and ${b.id}.`,
        });
      }
    }
  }

  return issues;
}

/**
 * Validate an opening against the wall it sits on.
 * @param {{offsetMm: number, widthMm: number, heightMm: number, sillMm: number}} opening
 * @param {number} wallLengthMm
 * @param {number} ceilingHeightMm
 * @returns {string[]} human-readable problems; empty means fine
 */
export function validateOpening(opening, wallLengthMm, ceilingHeightMm) {
  const problems = [];
  if (opening.offsetMm < 0) problems.push('Opening starts before the wall does.');
  if (opening.offsetMm + opening.widthMm > wallLengthMm) {
    problems.push('Opening runs past the end of the wall.');
  }
  if (opening.sillMm + opening.heightMm > ceilingHeightMm) {
    problems.push('Opening is taller than the ceiling allows.');
  }
  if (opening.widthMm <= 0 || opening.heightMm <= 0) {
    problems.push('Opening has a zero or negative dimension.');
  }
  return problems;
}
