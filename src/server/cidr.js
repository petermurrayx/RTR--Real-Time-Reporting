// Minimal IPv4 CIDR matching — no dependency pulled in for this on purpose,
// it's about 15 lines of bit math. IPv6 is not handled; this app targets
// ordinary private-range office LANs, which are IPv4 in practice.

function ipToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    throw new Error(`Not a valid IPv4 address: ${ip}`);
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

// entry is either a bare IP ("192.168.1.42", treated as /32) or a CIDR
// range ("192.168.1.0/24").
function ipMatchesCidr(ip, entry) {
  const [rangeIp, prefixLenStr] = entry.includes('/') ? entry.split('/') : [entry, '32'];
  const prefixLen = Number(prefixLenStr);
  if (!Number.isInteger(prefixLen) || prefixLen < 0 || prefixLen > 32) {
    throw new Error(`Invalid CIDR prefix length: ${entry}`);
  }
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipToInt(ip) & mask) === (ipToInt(rangeIp) & mask);
}

module.exports = { ipToInt, ipMatchesCidr };
