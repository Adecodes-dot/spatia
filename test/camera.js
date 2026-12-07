/* ==========================================================================
   SPATIA — synthetic camera, for tests only
   --------------------------------------------------------------------------
   Projects a known rectangle through a known pinhole camera so the
   rectification code can be checked against ground truth instead of against
   whatever it happens to produce.
   ========================================================================== */

/**
 * Project the four corners of a wall-sized rectangle into image pixels.
 *
 * The rectangle lies in the plane Z = 0, centred on the origin. It is rotated
 * by yaw then pitch, pushed away from the camera along +Z, and projected.
 * Corners come back CLOCKWISE FROM TOP-LEFT, matching what `rectify` expects.
 *
 * @param {Object} spec
 * @param {number} spec.widthMm
 * @param {number} spec.heightMm
 * @param {number} spec.focalPx
 * @param {number} spec.cx principal point x
 * @param {number} spec.cy principal point y
 * @param {number} spec.distanceMm camera-to-wall distance
 * @param {number} spec.yawDeg rotation about the vertical axis
 * @param {number} spec.pitchDeg rotation about the horizontal axis
 * @returns {{x: number, y: number}[]}
 */
export function projectRectangle({
  widthMm,
  heightMm,
  focalPx,
  cx,
  cy,
  distanceMm,
  yawDeg,
  pitchDeg,
}) {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const hw = widthMm / 2;
  const hh = heightMm / 2;

  const corners = [
    { x: -hw, y: -hh }, // top-left
    { x: hw, y: -hh },  // top-right
    { x: hw, y: hh },   // bottom-right
    { x: -hw, y: hh },  // bottom-left
  ];

  return corners.map((p) => {
    const X = p.x;
    const Y = p.y;
    const Z = 0;

    // Rotate about the Y (vertical) axis.
    const x1 = X * Math.cos(yaw) + Z * Math.sin(yaw);
    const y1 = Y;
    const z1 = -X * Math.sin(yaw) + Z * Math.cos(yaw);

    // Rotate about the X (horizontal) axis.
    const x2 = x1;
    const y2 = y1 * Math.cos(pitch) - z1 * Math.sin(pitch);
    const z2 = y1 * Math.sin(pitch) + z1 * Math.cos(pitch) + distanceMm;

    return { x: (focalPx * x2) / z2 + cx, y: (focalPx * y2) / z2 + cy };
  });
}
