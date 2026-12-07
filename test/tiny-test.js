/* ==========================================================================
   SPATIA — minimal test harness
   --------------------------------------------------------------------------
   Deliberately dependency-free so the geometry core can be verified before any
   toolchain exists. When Vitest arrives, `test/core.vitest.js` re-exports these
   same cases into it — the assertions do not get rewritten, they get adopted.
   ========================================================================== */

/** @typedef {{name: string, fn: () => void}} TestCase */
/** @typedef {{name: string, tests: TestCase[]}} Suite */

/** @type {Suite[]} */
export const suites = [];

/**
 * Declare a suite of test cases.
 * @param {string} name
 * @param {(t: (caseName: string, fn: () => void) => void) => void} body
 */
export function suite(name, body) {
  /** @type {TestCase[]} */
  const tests = [];
  body((caseName, fn) => tests.push({ name: caseName, fn }));
  suites.push({ name, tests });
}

/**
 * @param {boolean} condition
 * @param {string} message
 */
export function assert(condition, message) {
  if (!condition) throw new Error(message || 'assertion failed');
}

/**
 * @param {*} actual
 * @param {*} expected
 * @param {string} [message]
 */
export function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message || 'not equal'}\n  expected: ${expected}\n  actual:   ${actual}`);
  }
}

/**
 * Assert two numbers agree to within a relative tolerance.
 * @param {number} actual
 * @param {number} expected
 * @param {number} relativeTolerance e.g. 0.01 for one percent
 * @param {string} [message]
 */
export function assertClose(actual, expected, relativeTolerance, message) {
  const spread = Math.abs(expected) * relativeTolerance;
  if (!isFinite(actual) || Math.abs(actual - expected) > spread) {
    const errPct = ((Math.abs(actual - expected) / Math.abs(expected)) * 100).toFixed(3);
    throw new Error(
      `${message || 'not close enough'}\n  expected: ${expected} (+/- ${(relativeTolerance * 100).toFixed(2)}%)` +
        `\n  actual:   ${actual}\n  error:    ${errPct}%`
    );
  }
}

/**
 * Run every registered suite.
 * @returns {{passed: number, failed: number, results: Array<{suite: string, name: string, ok: boolean, error?: string}>}}
 */
export function runAll() {
  let passed = 0;
  let failed = 0;
  const results = [];

  for (const s of suites) {
    for (const t of s.tests) {
      try {
        t.fn();
        passed++;
        results.push({ suite: s.name, name: t.name, ok: true });
      } catch (err) {
        failed++;
        results.push({ suite: s.name, name: t.name, ok: false, error: String(err && err.message || err) });
      }
    }
  }

  return { passed, failed, results };
}
