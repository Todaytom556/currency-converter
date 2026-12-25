const test = require('node:test');
const assert = require('node:assert');
const src = require('fs').readFileSync(__dirname + '/../app.js', 'utf8');
const evaluate = new Function(src.slice(src.indexOf('function evaluate'), src.indexOf('const fmt')) + 'return evaluate;')();

for (const [input, want] of [
  ['', 0], ['50000', 50000], ['1.5', 1.5], ['5.', 5], ['2+3×4', 14], ['10−4÷2', 8],
  ['100+10%', 110], ['200−50%', 100], ['50%', 0.5], ['200×10%', 20], ['7+', 7], ['−5+8', 3],
]) test(`"${input}" = ${want}`, () => assert.strictEqual(evaluate(input), want));
