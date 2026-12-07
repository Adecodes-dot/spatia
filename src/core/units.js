/* ==========================================================================
   SPATIA — units
   --------------------------------------------------------------------------
   Every length in this application is stored as an INTEGER NUMBER OF
   MILLIMETRES. Not floats, not mixed units, not "whatever the input was".

   Imperial is a presentation concern only: convert at the edge, on the way to
   a screen or a PDF, and never store the result. A spec pack that a factory
   quotes from cannot afford accumulated rounding drift.
   ========================================================================== */

/** Millimetres in one inch. Exact by international definition since 1959. */
export const MM_PER_INCH = 25.4;

/** Millimetres in one foot. */
export const MM_PER_FOOT = MM_PER_INCH * 12;

/**
 * Convert millimetres to inches.
 * @param {number} mm
 * @returns {number} inches, unrounded
 */
export function mmToInches(mm) {
  return mm / MM_PER_INCH;
}

/**
 * Convert inches to millimetres, rounded to the nearest whole millimetre.
 * @param {number} inches
 * @returns {number} integer millimetres
 */
export function inchesToMm(inches) {
  return Math.round(inches * MM_PER_INCH);
}

/**
 * Greatest common divisor, used to reduce fractional inches.
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

/**
 * Format millimetres as feet-and-inches with a vulgar fraction, the way a
 * dimension string appears on a construction drawing.
 *
 *   1829 -> `6' 0"`      914 -> `3' 0"`      2032 -> `6' 8"`
 *   100  -> `3 15/16"`   (under a foot, feet are omitted)
 *
 * @param {number} mm
 * @param {number} [denominator=16] fraction precision; 16 means nearest 1/16"
 * @returns {string}
 */
export function formatImperial(mm, denominator = 16) {
  const negative = mm < 0;
  const totalSixteenths = Math.round((Math.abs(mm) / MM_PER_INCH) * denominator);

  let feet = Math.floor(totalSixteenths / (12 * denominator));
  let remainder = totalSixteenths - feet * 12 * denominator;
  let inches = Math.floor(remainder / denominator);
  let numerator = remainder - inches * denominator;

  let denom = denominator;
  if (numerator > 0) {
    const g = gcd(numerator, denom);
    numerator /= g;
    denom /= g;
  }

  const sign = negative ? '-' : '';
  const fraction = numerator > 0 ? `${numerator}/${denom}` : '';

  // Under a foot, drop the feet component entirely.
  if (feet === 0) {
    const whole = inches > 0 || !fraction ? `${inches}` : '';
    return `${sign}${[whole, fraction].filter(Boolean).join(' ')}"`;
  }

  const inchPart = [inches > 0 || fraction ? `${inches}` : '', fraction]
    .filter(Boolean)
    .join(' ');

  return inchPart ? `${sign}${feet}' ${inchPart}"` : `${sign}${feet}'`;
}

/**
 * Format millimetres for display in the requested unit system.
 * @param {number} mm
 * @param {'mm'|'in'} units
 * @returns {string}
 */
export function formatLength(mm, units) {
  return units === 'in' ? formatImperial(mm) : `${Math.round(mm)} mm`;
}

/**
 * Format a length in BOTH systems, which is what a bilingual spec pack needs
 * on every dimension line.
 * @param {number} mm
 * @returns {string} e.g. `2032 mm (6' 8")`
 */
export function formatDual(mm) {
  return `${Math.round(mm)} mm (${formatImperial(mm)})`;
}

/**
 * Parse a human-typed length into integer millimetres. Accepts, generously:
 *
 *   `2032`, `2032mm`, `203.2 cm`, `2.032 m`
 *   `80"`, `80 in`, `6' 8"`, `6'8"`, `5' 4 1/2"`, `3/4"`, `6ft`
 *
 * Bare numbers are interpreted as millimetres — the storage unit.
 *
 * @param {string} input
 * @returns {number|null} integer millimetres, or null if unparseable
 */
export function parseLength(input) {
  if (typeof input !== 'string') return null;
  const s = input.trim().toLowerCase();
  if (!s) return null;

  // Metric with an explicit unit.
  const metric = s.match(/^(-?[\d.]+)\s*(mm|cm|m)$/);
  if (metric) {
    const value = parseFloat(metric[1]);
    if (!isFinite(value)) return null;
    const factor = { mm: 1, cm: 10, m: 1000 }[metric[2]];
    return Math.round(value * factor);
  }

  // Imperial: optional feet, optional whole inches, optional fraction.
  const imperial = s.match(
    /^(?:(-?[\d.]+)\s*(?:'|ft|feet))?\s*(?:([\d.]+)\s*)?(?:(\d+)\s*\/\s*(\d+))?\s*(?:"|in|inch(?:es)?)?$/
  );
  if (imperial) {
    const [, ft, inch, num, den] = imperial;
    const mentionsImperial = /['"]|ft|feet|in\b|inch/.test(s);
    if (mentionsImperial && (ft || inch || num)) {
      const feetVal = ft ? parseFloat(ft) : 0;
      const inchVal = inch ? parseFloat(inch) : 0;
      const fracVal = num && den ? parseInt(num, 10) / parseInt(den, 10) : 0;
      const sign = feetVal < 0 ? -1 : 1;
      const total = Math.abs(feetVal) * 12 + inchVal + fracVal;
      if (!isFinite(total)) return null;
      return Math.round(sign * total * MM_PER_INCH);
    }
  }

  // Bare number -> millimetres.
  const bare = parseFloat(s);
  if (isFinite(bare) && /^-?[\d.]+$/.test(s)) return Math.round(bare);

  return null;
}
