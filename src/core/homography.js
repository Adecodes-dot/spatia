/* ==========================================================================
   SPATIA — planar homography
   --------------------------------------------------------------------------
   A homography maps one plane to another through a pinhole camera. Given four
   point correspondences it is fully determined (8 degrees of freedom, 4 points
   x 2 coordinates = 8 equations).

   IMPORTANT: a homography alone does NOT tell you the real-world aspect ratio
   of the thing you photographed. It happily maps any quadrilateral onto any
   rectangle. Recovering true proportions needs camera intrinsics — see
   `rectify.js`. Mixing these two ideas up is the single easiest way to produce
   a floor plan that is silently wrong in one axis.
   ========================================================================== */

import { solveLinear, mat3Invert } from './matrix.js';

/** @typedef {{x: number, y: number}} Pt */
/** @typedef {number[]} Mat3 Row-major, 9 entries. */

/**
 * Compute the homography H mapping four source points onto four destination
 * points, via the Direct Linear Transform.
 *
 * H is normalised so that h33 = 1.
 *
 * @param {Pt[]} src four source points
 * @param {Pt[]} dst four destination points, in the same order
 * @returns {Mat3|null} row-major 3x3, or null if the points are degenerate
 *   (three collinear points, duplicates, etc.)
 */
export function homographyFromPoints(src, dst) {
  if (src.length !== 4 || dst.length !== 4) return null;

  const A = [];
  const b = [];

  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: X, y: Y } = dst[i];
    // X = (h0 x + h1 y + h2) / (h6 x + h7 y + 1)
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y]);
    b.push(X);
    // Y = (h3 x + h4 y + h5) / (h6 x + h7 y + 1)
    A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]);
    b.push(Y);
  }

  const h = solveLinear(A, b);
  if (!h || h.some((v) => !isFinite(v))) return null;
  return [...h, 1];
}

/**
 * Apply a homography to a point.
 * @param {Mat3} H row-major 3x3
 * @param {Pt} p
 * @returns {Pt|null} null when the point maps to infinity
 */
export function applyHomography(H, p) {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  if (Math.abs(w) < 1e-12) return null;
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) / w,
    y: (H[3] * p.x + H[4] * p.y + H[5]) / w,
  };
}

/**
 * Invert a homography, giving the map back the other way.
 * @param {Mat3} H
 * @returns {Mat3|null}
 */
export function invertHomography(H) {
  return mat3Invert(H);
}

/**
 * Round-trip residual: push the source points through H and measure how far
 * they land from the intended destinations.
 *
 * Surfaced in the UI so a sloppy corner click shows up as a warning rather
 * than as a plausible-looking but wrong measurement.
 *
 * @param {Mat3} H
 * @param {Pt[]} src
 * @param {Pt[]} dst
 * @returns {number} RMS error in destination units
 */
export function homographyResidual(H, src, dst) {
  let sum = 0;
  for (let i = 0; i < src.length; i++) {
    const mapped = applyHomography(H, src[i]);
    if (!mapped) return Infinity;
    sum += (mapped.x - dst[i].x) ** 2 + (mapped.y - dst[i].y) ** 2;
  }
  return Math.sqrt(sum / src.length);
}
