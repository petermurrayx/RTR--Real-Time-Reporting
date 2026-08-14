// Express middleware enforcing the IP whitelist. Deny by default: an empty
// IPWhitelist table means nobody gets through. This is intentional, not a
// bootstrapping bug — the Admin panel (native, IPC-only, never gated by
// this) is how an admin adds the first entries before anyone can submit.

const ipWhitelistRepo = require('../db/repositories/ipWhitelist');
const { ipMatchesCidr } = require('./cidr');

// Express's req.ip can come back as an IPv4-mapped IPv6 address
// ("::ffff:192.168.1.42") depending on how Node's net stack sees the
// connection — normalize that down to plain IPv4 before matching.
function normalizeIp(ip) {
  return ip && ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}

function ipWhitelistMiddleware(req, res, next) {
  const clientIp = normalizeIp(req.ip);
  const entries = ipWhitelistRepo.listWhitelist();

  const allowed = entries.some((entry) => {
    try {
      return ipMatchesCidr(clientIp, entry.CIDR);
    } catch {
      // A malformed whitelist entry should never widen access — skip it
      // rather than let it accidentally match everything.
      return false;
    }
  });

  if (!allowed) {
    console.warn(`Blocked request from non-whitelisted IP: ${clientIp}`);
    return res.status(403).send('Forbidden: this device is not on the network whitelist.');
  }

  next();
}

module.exports = { ipWhitelistMiddleware, normalizeIp };
