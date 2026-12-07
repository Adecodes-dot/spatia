/* ==========================================================================
   SPATIA — metric rectification
   --------------------------------------------------------------------------
   Turn "a photo of a wall" into "millimetres". This is the load-bearing wall of
   the whole product: every downstream number — the floor plan, the 3D model,
   the bill of materials the factory quotes from — inherits whatever error is
   made here.

   THE METHOD (Zhang & He, "Whiteboard Scanning and Image Enhancement", 2002)

   1. The user clicks the four corners of a real-world rectangle in the photo.
   2. Those four corners, plus the camera's focal length, determine the
      rectangle's true ASPECT RATIO. This is the non-obvious step: four points
      alone do not, because a homography can map any quad to any rectangle.
      Intrinsics are what break the ambiguity.
   3. A single known real dimension then fixes absolute SCALE.
   4. The resulting homography converts any point on that plane to millimetres.

   WHEN THERE ARE NO INTRINSICS
   We do not guess. Either the focal length is recovered from the quad itself
   (possible when the view is oblique enough), or the caller must supply two
   scale references — one across and one down — which pin the two axes
   independently. Guessing a focal length yields a plan that is wrong by a
   scale factor in exactly one direction, which is the most dangerous kind of
   wrong: it looks completely plausible.

   CORNER ORDER
   Callers pass corners CLOCKWISE from the top-left, because that is what
   people naturally click. The algorithm internally wants the diagonal partner
   last, so the order is rearranged on entry. Do not "fix" this by reordering
   the public API.
   ========================================================================== */

import { cross, dot, scale3, sub3 } from './matrix.js';
import { homographyFromPoints, applyHomography, homographyResidual } from './homography.js';
import { focalFromOrthogonalVanishingPoints } from './intrinsics.js';

/** @typedef {{x: number, y: number}} Pt */
/** @typedef {import('./intrinsics.js').Intrinsics} Intrinsics */

/**
 * A known real-world distance between two points visible in the photo.
 * @typedef {Object} ScaleRef
 * @property {Pt} a image-space point
 * @property {Pt} b image-space point
 * @property {number} knownMm the real distance between them
 * @property {string} [label]
 */

/** Common objects people can hold against a wall to give the photo a scale. */
export const SCALE_PRESETS = [
  { id: 'a4-long', label: "A4 sheet, long edge", mm: 297 },
  { id: 'a4-short', label: "A4 sheet, short edge", mm: 210 },
  { id: 'letter-long', label: "US Letter, long edge", mm: 279.4 },
  { id: 'letter-short', label: "US Letter, short edge", mm: 215.9 },
  { id: 'door-us', label: "Door leaf height (US, 6' 8\")", mm: 2032 },
  { id: 'door-uk', label: "Door leaf height (UK, 6' 6\")", mm: 1981 },
  { id: 'door-eu', label: "Door leaf height (EU)", mm: 2000 },
  { id: 'credit-card', label: "Credit card, long edge", mm: 85.6 },
];

/**
 * Compute the vanishing directions of a rectangle's two edge pairs.
 *
 * Given the rectangle corners, the 3D relation M4 = M2 + M3 - M1 holds. Pushing
 * that through the camera and eliminating the unknown depths yields two vectors
 * which are the vanishing points of the two edge directions.
 *
 * @param {Pt[]} corners clockwise from top-left
 * @returns {{n2: number[], n3: number[]}|null} null if the quad is degenerate
 */
export function vanishingDirections(corners) {
  if (!corners || corners.length !== 4) return null;

  // Clockwise [TL, TR, BR, BL] -> algorithm order [origin, across, down, diagonal]
  const [tl, tr, br, bl] = corners;
  const m1 = [tl.x, tl.y, 1];
  const m2 = [tr.x, tr.y, 1];
  const m3 = [bl.x, bl.y, 1];
  const m4 = [br.x, br.y, 1];

  const c41 = cross(m4, m1);
  const k2Denominator = dot(cross(m4, m2), m3);
  const k3Denominator = dot(cross(m4, m3), m2);
  if (Math.abs(k2Denominator) < 1e-9 || Math.abs(k3Denominator) < 1e-9) return null;

  const k2 = dot(c41, m3) / k2Denominator;
  const k3 = dot(c41, m2) / k3Denominator;

  return {
    n2: sub3(scale3(m2, k2), m1),
    n3: sub3(scale3(m3, k3), m1),
  };
}

/**
 * Translate a homogeneous vanishing direction so the principal point sits at
 * the origin.
 * @param {number[]} n
 * @param {Pt} principal
 * @returns {number[]}
 */
function shiftPrincipal(n, principal) {
  return [n[0] - principal.x * n[2], n[1] - principal.y * n[2], n[2]];
}

/**
 * Average of a set of points.
 * @param {Pt[]} pts
 * @returns {Pt}
 */
function centroid(pts) {
  const sum = pts.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
  return { x: sum.x / pts.length, y: sum.y / pts.length };
}

/**
 * Decide where the principal point is.
 *
 * Order of preference matters. Real intrinsics win. Failing that, the CENTRE OF
 * THE IMAGE is the standard assumption and is very close to true for virtually
 * every camera. The centroid of the clicked quad is a distant last resort — a
 * wall photographed from one side has a centroid nowhere near the optical axis,
 * and using it skews the recovered aspect ratio. It is only here so that a
 * caller who has lost the image dimensions still gets an answer rather than a
 * crash.
 *
 * @param {Pt[]} corners
 * @param {Intrinsics|null} intrinsics
 * @param {{width: number, height: number}|null} imageSize
 * @returns {Pt}
 */
function resolvePrincipalPoint(corners, intrinsics, imageSize) {
  if (intrinsics) return intrinsics.principalPt;
  if (imageSize && imageSize.width && imageSize.height) {
    return { x: imageSize.width / 2, y: imageSize.height / 2 };
  }
  return centroid(corners);
}

/**
 * Recover the true width-to-height ratio of a photographed rectangle.
 *
 * @param {Pt[]} corners clockwise from top-left
 * @param {Intrinsics|null} intrinsics when null, the focal length is estimated
 *   from the quad itself
 * @param {{width: number, height: number}|null} [imageSize] used to locate the
 *   principal point when intrinsics are unavailable — pass it whenever you have
 *   it, the estimate is materially better with it
 * @returns {{aspect: number, focalPx: number, focalEstimated: boolean}|null}
 */
export function rectangleAspect(corners, intrinsics, imageSize = null) {
  const directions = vanishingDirections(corners);
  if (!directions) return null;

  // Work with the principal point at the origin; it makes the conic identity
  // diag(1, 1, f^2) rather than a full dense matrix.
  const principal = resolvePrincipalPoint(corners, intrinsics, imageSize);

  const n2 = shiftPrincipal(directions.n2, principal);
  const n3 = shiftPrincipal(directions.n3, principal);

  let focalPx = intrinsics ? intrinsics.focalPx : null;
  let focalEstimated = false;

  if (focalPx == null) {
    focalPx = focalFromOrthogonalVanishingPoints(n2, n3);
    focalEstimated = true;
  }
  if (!focalPx || !isFinite(focalPx) || focalPx <= 0) return null;

  const f2 = focalPx * focalPx;
  const widthTerm = n2[0] * n2[0] + n2[1] * n2[1] + f2 * n2[2] * n2[2];
  const heightTerm = n3[0] * n3[0] + n3[1] * n3[1] + f2 * n3[2] * n3[2];
  if (heightTerm <= 1e-12 || widthTerm <= 1e-12) return null;

  const aspect = Math.sqrt(widthTerm / heightTerm);
  if (!isFinite(aspect) || aspect <= 0) return null;

  return { aspect, focalPx, focalEstimated };
}

/**
 * @typedef {Object} Rectification
 * @property {number[]} H image pixels -> millimetres on the plane
 * @property {number} widthMm recovered width of the clicked rectangle
 * @property {number} heightMm recovered height of the clicked rectangle
 * @property {number} residualPx how well the corners fit, in pixels
 * @property {boolean} focalEstimated true if focal came from the quad, not EXIF
 * @property {'intrinsics'|'two-refs'} method
 */

/**
 * @typedef {Object} RectifyFailure
 * @property {null} H
 * @property {string} error machine-readable reason
 * @property {string} message operator-facing explanation
 */

/**
 * @param {string} error
 * @param {string} message
 * @returns {RectifyFailure}
 */
function fail(error, message) {
  return { H: null, error, message };
}

/**
 * Fallback when the aspect ratio cannot be recovered: pin each axis with its
 * own known dimension.
 *
 * @param {Pt[]} corners
 * @param {ScaleRef[]} scaleRefs
 * @returns {Rectification|RectifyFailure}
 */
function rectifyFromTwoReferences(corners, scaleRefs) {
  const unit = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const Hunit = homographyFromPoints(corners, unit);
  if (!Hunit) return fail('degenerate-quad', 'Those four corners are collinear or duplicated.');

  let widthMm = null;
  let heightMm = null;

  for (const ref of scaleRefs) {
    const a = applyHomography(Hunit, ref.a);
    const b = applyHomography(Hunit, ref.b);
    if (!a || !b) continue;
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    if (dx < 1e-9 && dy < 1e-9) continue;

    // Assign each reference to whichever axis it predominantly runs along.
    if (dx >= dy && dx > 1e-9) widthMm = ref.knownMm / dx;
    else if (dy > 1e-9) heightMm = ref.knownMm / dy;
  }

  if (widthMm == null || heightMm == null) {
    return fail(
      'insufficient-references',
      'Without camera focal length, two scale references are needed — one running ' +
        'across the plane and one running down it. Supplying only one would make ' +
        'the measurement wrong by an unknown stretch in one direction.'
    );
  }

  const H = Hunit.map((v, i) => {
    if (i < 3) return v * widthMm;
    if (i < 6) return v * heightMm;
    return v;
  });
  const metricTarget = unit.map((p) => ({ x: p.x * widthMm, y: p.y * heightMm }));

  return {
    H,
    widthMm,
    heightMm,
    residualPx: homographyResidual(H, corners, metricTarget),
    focalEstimated: false,
    method: 'two-refs',
  };
}

/**
 * Build the metric rectification for a photographed plane.
 *
 * @param {Object} options
 * @param {Pt[]} options.corners four corners, clockwise from top-left
 * @param {Intrinsics|null} [options.intrinsics]
 * @param {ScaleRef[]} options.scaleRefs at least one with intrinsics, at least
 *   two (one per axis) without
 * @param {{width: number, height: number}|null} [options.imageSize] pixel
 *   dimensions of the source photo; improves the no-intrinsics estimate
 * @returns {Rectification|RectifyFailure}
 */
export function rectify({ corners, intrinsics = null, scaleRefs = [], imageSize = null }) {
  if (!corners || corners.length !== 4) {
    return fail('bad-corners', 'Four corners are required to rectify a plane.');
  }
  if (!scaleRefs.length) {
    return fail(
      'no-scale-reference',
      'At least one known real-world dimension is needed to set the scale.'
    );
  }

  const aspectResult = rectangleAspect(corners, intrinsics, imageSize);

  // --- Path A: we know (or recovered) the aspect ratio. One reference is enough.
  if (aspectResult) {
    const { aspect, focalEstimated } = aspectResult;

    // Map the quad onto a rectangle of relative size (aspect x 1).
    const relative = [
      { x: 0, y: 0 },
      { x: aspect, y: 0 },
      { x: aspect, y: 1 },
      { x: 0, y: 1 },
    ];
    const Hrel = homographyFromPoints(corners, relative);
    if (!Hrel) return fail('degenerate-quad', 'Those four corners are collinear or duplicated.');

    // One scale reference converts relative units to millimetres.
    const scales = [];
    for (const ref of scaleRefs) {
      const a = applyHomography(Hrel, ref.a);
      const b = applyHomography(Hrel, ref.b);
      if (!a || !b) continue;
      const relDist = Math.hypot(b.x - a.x, b.y - a.y);
      if (relDist < 1e-9) continue;
      scales.push(ref.knownMm / relDist);
    }
    if (!scales.length) {
      return fail('unusable-reference', 'The scale reference has zero length on the plane.');
    }

    const scaleMm = scales.reduce((a, b) => a + b, 0) / scales.length;
    const H = Hrel.map((v, i) => (i < 6 ? v * scaleMm : v));

    const widthMm = aspect * scaleMm;
    const heightMm = scaleMm;
    const metricTarget = relative.map((p) => ({ x: p.x * scaleMm, y: p.y * scaleMm }));

    return {
      H,
      widthMm,
      heightMm,
      residualPx: homographyResidual(H, corners, metricTarget),
      focalEstimated,
      method: 'intrinsics',
    };
  }

  // --- Path B: no aspect ratio available. Two axis-aligned references required.
  return rectifyFromTwoReferences(corners, scaleRefs);
}

/**
 * Measure the real distance between two image points on a rectified plane.
 * @param {number[]} H metric homography from `rectify`
 * @param {Pt} a
 * @param {Pt} b
 * @returns {number|null} millimetres
 */
export function measureMm(H, a, b) {
  const pa = applyHomography(H, a);
  const pb = applyHomography(H, b);
  if (!pa || !pb) return null;
  return Math.hypot(pb.x - pa.x, pb.y - pa.y);
}
