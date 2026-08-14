// Thin CRUD helpers for IPWhitelist. CIDR stores either a single IP
// ("192.168.1.42") or a range ("192.168.1.0/24") — the Express middleware
// in Phase 3 is what actually interprets/matches these against a request's
// source IP.

const { getDb } = require('..');

function listWhitelist() {
  return getDb().prepare('SELECT * FROM IPWhitelist ORDER BY DateAdded').all();
}

function addWhitelistEntry(cidr, description = null) {
  const result = getDb()
    .prepare(
      `INSERT INTO IPWhitelist (CIDR, Description, DateAdded) VALUES (?, ?, datetime('now'))`
    )
    .run(cidr, description);
  return Number(result.lastInsertRowid);
}

function removeWhitelistEntry(id) {
  getDb().prepare('DELETE FROM IPWhitelist WHERE ID = ?').run(id);
}

module.exports = { listWhitelist, addWhitelistEntry, removeWhitelistEntry };
