/* ==========================================================================
   SPATIA — floor polygon assembly
   --------------------------------------------------------------------------
   Walls are measured one at a time, each from its own photograph. This module
   is what turns that pile of independent measurements into a single closed
   room outline.

   A room whose walls do not meet is REPORTED, never silently patched. Real
   rooms measured by hand rarely close perfectly, and the size of the gap is
   diagnostic information the designer needs to see: a 15 mm gap is measurement
   noise, a 400 mm gap means a wall was mistyped or missed.
   ========================================================================== */

/** @typedef {{x: number, y: number}} Pt */

/** Corners within this many degrees of square are treated as intended square. */
export const SQUARE_SNAP_TOLERANCE_DEG = 4;

/** A closure gap at or under this is noise; above it, something is wrong. */
export const CLOSURE_TOLERANCE_MM = 50;

/**
 * Build a closed floor outline from a run of wall lengths and turn angles.
 *
 * This is the "walk the room" model: start at the origin facing along +X, walk
 * the first wall, turn, walk the next, and so on.
 *
 * @param {Array<{lengthMm: number, turnDeg: number}>} walls
 * @param {Object} [options]
 * @param {boolean} [options.snapSquare=true] pull near-90 degree turns to exactly 90
 * @returns {{points: Pt[], closureGapMm: number, closed: boolean, snapped: number}}
 */
export function traceOutline(walls, { snapSquare = true } = {}) {
  const points = [{ x: 0, y: 0 }];
  let heading = 0;
  let snapped = 0;

  for (const wall of walls) {
    let turn = wall.turnDeg ?? 0;
    if (snapSquare) {
      const nearest = Math.round(turn / 90) * 90;
      if (turn !== nearest && Math.abs(turn - nearest) <= SQUARE_SNAP_TOLERANCE_DEG) {
        turn = nearest;
        snapped++;
      }
    }
    heading += turn;
    const rad = (heading * Math.PI) / 180;
    const last = points[points.length - 1];
    points.push({
      x: last.x + Math.cos(rad) * wall.lengthMm,
      y: last.y + Math.sin(rad) * wall.lengthMm,
    });
  }

  // The last point should land back on the first.
  const first = points[0];
  const last = points[points.length - 1];
  const closureGapMm = Math.hypot(last.x - first.x, last.y - first.y);

  return {
    points: points.slice(0, -1),
    closureGapMm,
    closed: closureGapMm <= CLOSURE_TOLERANCE_MM,
    snapped,
  };
}

/**
 * Signed area of a polygon by the shoelace formula. Positive means the points
 * wind counter-clockwise.
 * @param {Pt[]} points
 * @returns {number} square millimetres, signed
 */
export function signedArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

/**
 * Floor area of a room outline.
 * @param {Pt[]} points
 * @returns {number} square millimetres, always positive
 */
export function area(points) {
  return Math.abs(signedArea(points));
}

/**
 * Floor area in square metres, which is how anyone actually discusses a room.
 * @param {Pt[]} points
 * @returns {number}
 */
export function areaSqM(points) {
  return area(points) / 1e6;
}

/**
 * Total length around the outline.
 * @param {Pt[]} points
 * @returns {number} millimetres
 */
export function perimeter(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return sum;
}

/**
 * Distribute a small closure error evenly around the outline, so the room
 * closes without any single wall absorbing all of the correction.
 *
 * Refuses to act when the gap is large — that is a mistake to be fixed by the
 * operator, not smeared out until it disappears.
 *
 * @param {Pt[]} points
 * @param {number} gapMm the closure gap reported by `traceOutline`
 * @returns {{points: Pt[], applied: boolean, reason?: string}}
 */
export function distributeClosureError(points, gapMm) {
  if (gapMm <= 0.01) return { points, applied: false, reason: 'already-closed' };
  if (gapMm > CLOSURE_TOLERANCE_MM) {
    return { points, applied: false, reason: 'gap-too-large' };
  }

  const first = points[0];
  const last = points[points.length - 1];
  const dx = first.x - last.x;
  const dy = first.y - last.y;
  const n = points.length - 1;
  if (n <= 0) return { points, applied: false, reason: 'too-few-points' };

  return {
    points: points.map((p, i) => ({
      x: p.x + (dx * i) / n,
      y: p.y + (dy * i) / n,
    })),
    applied: true,
  };
}

/**
 * Is a point inside a polygon? Ray casting, used for furniture placement
 * checks.
 * @param {Pt} point
 * @param {Pt[]} polygon
 * @returns {boolean}
 */
export function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    const intersects =
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Axis-aligned bounding box of an outline.
 * @param {Pt[]} points
 * @returns {{minX: number, minY: number, maxX: number, maxY: number, widthMm: number, depthMm: number}}
 */
export function bounds(points) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  return { minX, minY, maxX, maxY, widthMm: maxX - minX, depthMm: maxY - minY };
}
