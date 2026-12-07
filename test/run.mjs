// Run every suite under Node: node test/run.mjs
import './core.test.js';
import { runAll } from './tiny-test.js';

const { passed, failed, results } = runAll();
for (const r of results) if (!r.ok) console.log(`FAIL ${r.suite} > ${r.name}\n${r.error}\n`);
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
