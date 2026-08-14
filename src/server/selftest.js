// Dev-only smoke test for the server layer: starts the real server bound to
// the real LAN NIC, and exercises MAC lookup against this machine's actual
// arp table plus whitelist enforcement, rate limiting, and the health check
// over real HTTP requests. Not part of the app itself — run manually via
// `npm run server:verify`.

const fs = require('node:fs');
const assert = require('node:assert/strict');
const { execSync } = require('node:child_process');
const { DB_PATH, closeDb } = require('../db');

fs.rmSync(DB_PATH, { force: true });

const { startServer } = require('.');
const ipWhitelistRepo = require('../db/repositories/ipWhitelist');
const { lookupMacAddress } = require('./macLookup');
const { pickBindAddress, listLanIPv4Addresses } = require('./networkInterfaces');

const PORT = 8099; // distinct from the app's real default (8080)

async function main() {
  // --- NIC picker ----------------------------------------------------
  const candidates = listLanIPv4Addresses();
  assert.ok(candidates.length > 0, 'expected at least one non-internal IPv4 interface');
  const host = pickBindAddress();
  console.log(`Using bind address: ${host}`);

  // --- MAC lookup, verified against this machine's real arp table -----
  const arpOutput = execSync('arp -a', { encoding: 'utf8' });
  const firstRow = arpOutput
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*(\d+\.\d+\.\d+\.\d+)\s+([0-9a-fA-F-]{17})\s+/))
    .find(Boolean);
  assert.ok(firstRow, "expected at least one entry in this machine's arp table to test against");
  const [, knownIp, knownMacDashed] = firstRow;
  const expectedMac = knownMacDashed.replace(/-/g, ':').toUpperCase();

  const resolvedMac = await lookupMacAddress(knownIp);
  assert.equal(resolvedMac, expectedMac, 'macLookup should match a known arp table entry');

  const nullResult = await lookupMacAddress('203.0.113.99'); // TEST-NET-3, never in arp cache
  assert.equal(nullResult, null, 'unresolvable IP should fail soft to null, not throw');
  console.log('PASS — MAC lookup parses real arp output correctly.');

  // --- Server: health check, whitelist, rate limiting ------------------
  const server = await startServer({ port: PORT });

  try {
    const base = `http://${host}:${PORT}`;

    const healthRes = await fetch(`${base}/health`);
    assert.equal(healthRes.status, 200, 'health check should work with no whitelist at all');

    const blockedRes = await fetch(`${base}/api/submissions`, { method: 'POST' });
    assert.equal(blockedRes.status, 403, 'deny-by-default: nothing whitelisted yet');

    ipWhitelistRepo.addWhitelistEntry(`${host}/32`, 'selftest');
    // No formId in the body, so the real handler (see Phase 5) correctly
    // 404s rather than saving anything — this just confirms the request
    // got PAST the whitelist to reach the handler at all. The full
    // submission flow itself is covered by formPageSelftest.js.
    const allowedRes = await fetch(`${base}/api/submissions`, { method: 'POST' });
    assert.equal(allowedRes.status, 404, 'whitelisted request should reach the real handler');

    // Default limit is 20/min; keep hitting the route until it trips.
    let lastStatus;
    for (let i = 0; i < 21; i++) {
      const res = await fetch(`${base}/api/submissions`, { method: 'POST' });
      lastStatus = res.status;
    }
    assert.equal(lastStatus, 429, 'expected the rate limiter to kick in');

    console.log('PASS — health check, IP whitelist, and rate limiting all behave as expected.');
  } finally {
    server.close();
  }
}

main()
  .catch((err) => {
    console.error('FAIL —', err.message);
    process.exitCode = 1;
  })
  .finally(() => {
    closeDb();
    fs.rmSync(DB_PATH, { force: true });
  });
