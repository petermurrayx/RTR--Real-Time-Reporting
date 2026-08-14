// Thin key/value helpers for the Settings table (company name, and any
// future Settings-screen fields).

const { getDb } = require('..');

function getSetting(key) {
  const row = getDb().prepare('SELECT Value FROM Settings WHERE Key = ?').get(key);
  return row ? row.Value : null;
}

function setSetting(key, value) {
  getDb()
    .prepare(
      `INSERT INTO Settings (Key, Value) VALUES (?, ?)
       ON CONFLICT(Key) DO UPDATE SET Value = excluded.Value`
    )
    .run(key, value);
}

module.exports = { getSetting, setSetting };
