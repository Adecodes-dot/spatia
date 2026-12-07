/* ==========================================================================
   SPATIA — small dense linear algebra
   --------------------------------------------------------------------------
   Just enough to solve the 8x8 system behind a homography and to push 3-vectors
   around. Deliberately tiny and dependency-free; if this ever needs to grow
   past 3x3 / 8x8, reach for a real library instead of extending this.
   ========================================================================== */

/** @typedef {[number, number, number]} Vec3 */
/** @typedef {number[]} Mat3 Row-major, 9 entries. */

/**
 * Solve the dense linear system Ax = b by Gaussian elimination with partial
 * pivoting.
 *
 * @param {number[][]} A square coefficient matrix, modified in place
 * @param {number[]} b right-hand side, modified in place
 * @returns {number[]|null} solution vector, or null if the system is singular
 */
export function solveLinear(A, b) {
  const n = A.length;

  for (let col = 0; col < n; col++) {
    // Partial pivot: swap in the row with the largest magnitude in this column.
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivotRow][col])) pivotRow = r;
    }
    if (Math.abs(A[pivotRow][col]) < 1e-12) return null; // singular

    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
      [b[col], b[pivotRow]] = [b[pivotRow], b[col]];
    }

    // Eliminate below.
    for (let r = col + 1; r < n; r++) {
      const factor = A[r][col] / A[col][col];
      if (factor === 0) continue;
      for (let c = col; c < n; c++) A[r][c] -= factor * A[col][c];
      b[r] -= factor * b[col];
    }
  }

  // Back-substitute.
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = b[r];
    for (let c = r + 1; c < n; c++) sum -= A[r][c] * x[c];
    x[r] = sum / A[r][r];
  }
  return x;
}

/**
 * Cross product of two 3-vectors.
 * @param {Vec3} a
 * @param {Vec3} b
 * @returns {Vec3}
 */
export function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

/**
 * Dot product of two 3-vectors.
 * @param {Vec3} a
 * @param {Vec3} b
 * @returns {number}
 */
export function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * Scale a 3-vector.
 * @param {Vec3} v
 * @param {number} s
 * @returns {Vec3}
 */
export function scale3(v, s) {
  return [v[0] * s, v[1] * s, v[2] * s];
}

/**
 * Subtract two 3-vectors (a - b).
 * @param {Vec3} a
 * @param {Vec3} b
 * @returns {Vec3}
 */
export function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/**
 * Multiply two row-major 3x3 matrices.
 * @param {Mat3} a
 * @param {Mat3} b
 * @returns {Mat3}
 */
export function mat3Multiply(a, b) {
  const out = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] =
        a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
  }
  return out;
}

/**
 * Invert a row-major 3x3 matrix.
 * @param {Mat3} m
 * @returns {Mat3|null} null when the matrix is singular
 */
export function mat3Invert(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const inv = 1 / det;
  return [
    A * inv,
    (c * h - b * i) * inv,
    (b * f - c * e) * inv,
    B * inv,
    (a * i - c * g) * inv,
    (c * d - a * f) * inv,
    C * inv,
    (b * g - a * h) * inv,
    (a * e - b * d) * inv,
  ];
}
