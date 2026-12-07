/* ==========================================================================
   SPATIA — camera intrinsics
   --------------------------------------------------------------------------
   To recover real-world proportions from a single photograph we need to know
   the camera's focal length in PIXELS. EXIF gives focal length in millimetres,
   which is useless on its own — it has to be combined with the sensor size and
   the image resolution.

       focalPx = focalMm * imageWidthPx / sensorWidthMm

   Three sources, in descending order of trust:
     1. EXIF FocalPlaneXResolution (rare, but exact).
     2. EXIF FocalLength + FocalLengthIn35mmFilm (very common, good).
     3. A per-model preset table (fallback).
     4. Nothing -> caller must fall back to two scale references.
   ========================================================================== */

/**
 * 35mm-equivalent film is 36mm wide. When EXIF reports a 35mm-equivalent focal
 * length, that is the sensor width the equivalence is defined against.
 */
const FILM_WIDTH_MM = 36;

/**
 * Typical sensor widths, used only when EXIF is partially stripped. These are
 * approximations for common phone main cameras and exist to degrade
 * gracefully, not to be precise.
 * @type {Record<string, number>}
 */
export const SENSOR_WIDTH_PRESETS = {
  'phone-main-1/1.3': 9.8,
  'phone-main-1/1.7': 7.5,
  'phone-ultrawide': 5.6,
  'compact-1in': 13.2,
  'aps-c': 23.5,
  'full-frame': 36,
};

/**
 * @typedef {Object} Intrinsics
 * @property {number} focalPx focal length in pixels
 * @property {{x: number, y: number}} principalPt usually the image centre
 * @property {'exif-focal-plane'|'exif-35mm'|'exif-sensor'|'preset'} source
 */

/**
 * Derive camera intrinsics from EXIF-ish fields plus the image dimensions.
 *
 * Returns null when there is not enough information — callers MUST treat null
 * as "ask the user for a second scale reference", never as "assume something
 * reasonable". A guessed focal length produces a confidently wrong floor plan.
 *
 * @param {Object} exif
 * @param {number} [exif.focalLengthMm]
 * @param {number} [exif.focalLengthIn35mm]
 * @param {number} [exif.focalPlaneXResolution] pixels per resolution unit
 * @param {number} [exif.focalPlaneResolutionUnit] 2 = inch, 3 = cm
 * @param {number} [exif.sensorWidthMm] explicit override
 * @param {number} pxWidth
 * @param {number} pxHeight
 * @returns {Intrinsics|null}
 */
export function intrinsicsFromExif(exif, pxWidth, pxHeight) {
  if (!exif || !pxWidth || !pxHeight) return null;
  const principalPt = { x: pxWidth / 2, y: pxHeight / 2 };

  // 1. Focal plane resolution — the most direct route when present.
  if (exif.focalLengthMm && exif.focalPlaneXResolution) {
    const unitMm = exif.focalPlaneResolutionUnit === 3 ? 10 : 25.4;
    const pxPerMm = exif.focalPlaneXResolution / unitMm;
    const sensorWidthMm = pxWidth / pxPerMm;
    if (sensorWidthMm > 0.5 && sensorWidthMm < 100) {
      return {
        focalPx: (exif.focalLengthMm * pxWidth) / sensorWidthMm,
        principalPt,
        source: 'exif-focal-plane',
      };
    }
  }

  // 2. 35mm equivalent — the common case on phones.
  if (exif.focalLengthIn35mm) {
    return {
      // 36 mm is the film's LONG side; a portrait photo's long side is its height.
      focalPx: (exif.focalLengthIn35mm * Math.max(pxWidth, pxHeight)) / FILM_WIDTH_MM,
      principalPt,
      source: 'exif-35mm',
    };
  }

  // 3. Explicit sensor width supplied by the caller.
  if (exif.focalLengthMm && exif.sensorWidthMm) {
    return {
      focalPx: (exif.focalLengthMm * pxWidth) / exif.sensorWidthMm,
      principalPt,
      source: 'exif-sensor',
    };
  }

  return null;
}

/**
 * Build intrinsics from a named sensor preset plus a focal length.
 * @param {number} focalLengthMm
 * @param {keyof typeof SENSOR_WIDTH_PRESETS} presetKey
 * @param {number} pxWidth
 * @param {number} pxHeight
 * @returns {Intrinsics|null}
 */
export function intrinsicsFromPreset(focalLengthMm, presetKey, pxWidth, pxHeight) {
  const sensorWidthMm = SENSOR_WIDTH_PRESETS[presetKey];
  if (!sensorWidthMm || !focalLengthMm || !pxWidth || !pxHeight) return null;
  return {
    focalPx: (focalLengthMm * pxWidth) / sensorWidthMm,
    principalPt: { x: pxWidth / 2, y: pxHeight / 2 },
    source: 'preset',
  };
}

/**
 * Estimate focal length directly from the image of a rectangle, using the
 * constraint that the rectangle's two edge directions are orthogonal.
 *
 * This is Zhang & He's focal estimate. It is a genuine measurement rather than
 * a guess, but it is numerically fragile: when the rectangle is viewed close to
 * head-on, both vanishing points run off to infinity and the estimate blows up.
 * The caller gets null in that case rather than a wild number.
 *
 * @param {import('./matrix.js').Vec3} n2 vanishing direction of one edge pair
 * @param {import('./matrix.js').Vec3} n3 vanishing direction of the other
 * @returns {number|null} focal length in pixels, principal point at origin
 */
export function focalFromOrthogonalVanishingPoints(n2, n3) {
  const denominator = n2[2] * n3[2];
  if (Math.abs(denominator) < 1e-9) return null; // near head-on: unrecoverable
  const fSquared = -(n2[0] * n3[0] + n2[1] * n3[1]) / denominator;
  if (!isFinite(fSquared) || fSquared <= 0) return null;
  return Math.sqrt(fSquared);
}
