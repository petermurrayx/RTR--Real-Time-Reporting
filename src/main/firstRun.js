// First-run setup, called once at app startup (idempotent — safe to call
// on every launch, not just the very first). If the IPWhitelist is empty —
// a brand-new install, or an admin who cleared every entry — this seeds one
// default entry covering the server's own LAN subnet, so the Form Page
// isn't a hard 403 for everyone (including the admin's own phone) the
// moment the app is first opened. See PROJECT_SPEC.md's "IP whitelist
// granularity" section for why a /24 subnet, not a /32, is the sane default.

const ipWhitelist = require('../db/repositories/ipWhitelist');
const { pickBindAddress } = require('../server/networkInterfaces');

function subnetCidrFor(ipv4Address) {
  const octets = ipv4Address.split('.');
  octets[3] = '0';
  return `${octets.join('.')}/24`;
}

function ensureDefaultWhitelistEntry() {
  if (ipWhitelist.listWhitelist().length > 0) return; // not a fresh install — never override admin choices

  let bindAddress;
  try {
    bindAddress = pickBindAddress();
  } catch (err) {
    // No LAN NIC found yet (e.g. networking still coming up at boot, or an
    // offline dev machine). Nothing sensible to seed — the admin can add an
    // entry manually from Settings once the network is available, and this
    // runs again next launch anyway.
    console.warn('Skipped default IP whitelist entry:', err.message);
    return;
  }

  const cidr = subnetCidrFor(bindAddress);
  ipWhitelist.addWhitelistEntry(cidr, 'Default: local subnet (auto-added on first run)');
  console.log(`First run: whitelisted local subnet ${cidr} so the Form Page is reachable immediately.`);
}

module.exports = { ensureDefaultWhitelistEntry, subnetCidrFor };
