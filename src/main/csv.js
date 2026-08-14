// Minimal CSV writer, RFC 4180-ish — quotes/escapes only the fields that
// need it. No dependency pulled in for this; it's a handful of lines.
// Kept as a pure function (no dialog/fs involved) specifically so it's
// unit-testable — the native Save dialog that consumes it in
// ipcHandlers.js can't be driven by an automated test.

function csvEscape(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// columns: [{ key, label }] — key reads from each row object, label is the
// header text.
function toCsv(rows, columns) {
  const header = columns.map((c) => csvEscape(c.label)).join(',');
  const lines = rows.map((row) => columns.map((c) => csvEscape(row[c.key])).join(','));
  return [header, ...lines].join('\r\n');
}

module.exports = { toCsv, csvEscape };
