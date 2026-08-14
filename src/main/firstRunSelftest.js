// Dev-only smoke test for the first-run default-whitelist-entry flow. Not
// part of the app itself — run manually via `npm run firstrun:verify`.

const fs = require('node:fs');
const assert = require('node:assert/strict');
const { DB_PATH, closeDb } = require('../db');

// Start from a clean slate so this is safe to re-run.
fs.rmSync(DB_PATH, { force: true });

const ipWhitelist = require('../db/repositories/ipWhitelist');
const { ensureDefaultWhitelistEntry, subnetCidrFor } = require('./firstRun');

function main() {
  assert.equal(subnetCidrFor('192.168.1.56'), '192.168.1.0/24');

  assert.equal(ipWhitelist.listWhitelist().length, 0, 'fresh db should start with an empty whitelist');

  ensureDefaultWhitelistEntry();
  const afterFirstRun = ipWhitelist.listWhitelist();
  assert.equal(afterFirstRun.length, 1, 'first run should seed exactly one default entry');
  assert.match(afterFirstRun[0].CIDR, /\/24$/, 'default entry should be a /24 subnet');

  // Idempotent: this runs on every app launch, not just the first — must
  // not add a second entry once one already exists.
  ensureDefaultWhitelistEntry();
  assert.equal(ipWhitelist.listWhitelist().length, 1, 'should not seed again once an entry exists');

  // Must never override an admin's own configuration.
  ipWhitelist.removeWhitelistEntry(afterFirstRun[0].ID);
  ipWhitelist.addWhitelistEntry('10.0.0.0/16', 'Admin-configured range');
  ensureDefaultWhitelistEntry();
  const afterAdminConfig = ipWhitelist.listWhitelist();
  assert.equal(afterAdminConfig.length, 1, 'should not add a default entry once the admin has configured one');
  assert.equal(afterAdminConfig[0].CIDR, '10.0.0.0/16', 'should leave the admin-configured entry untouched');

  console.log('PASS — first-run default whitelist entry behaves as expected.');
}

try {
  main();
} finally {
  // Close the connection before deleting the file — Windows keeps an
  // exclusive lock on it while open, so an rm here would otherwise fail.
  closeDb();
  fs.rmSync(DB_PATH, { force: true });
}
