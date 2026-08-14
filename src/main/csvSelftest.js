// Unit test for the CSV writer — pure function, no Electron/dialog
// involved, so this runs under plain node. Run via `npm run csv:verify`.

const assert = require('node:assert/strict');
const { toCsv } = require('./csv');

const columns = [
  { key: 'name', label: 'Name' },
  { key: 'note', label: 'Note' },
];

// Plain values need no quoting.
let csv = toCsv([{ name: 'Jane Doe', note: 'All quiet' }], columns);
assert.equal(csv, 'Name,Note\r\nJane Doe,All quiet');

// Commas, quotes, and newlines all require quoting + escaping.
csv = toCsv(
  [{ name: 'Smith, John', note: 'Said "fine" then\nleft.' }],
  columns
);
assert.equal(csv, 'Name,Note\r\n"Smith, John","Said ""fine"" then\nleft."');

// null/undefined become empty fields, not the string "null"/"undefined".
csv = toCsv([{ name: 'No Note', note: null }], columns);
assert.equal(csv, 'Name,Note\r\nNo Note,');

// Empty row set still produces just the header.
csv = toCsv([], columns);
assert.equal(csv, 'Name,Note');

console.log('PASS — CSV writer escapes/quotes correctly.');
