// Picks which network interface the LAN-facing server binds to. We
// deliberately never bind to 0.0.0.0 — only a real, non-internal IPv4
// address — so the server is unreachable from anywhere except this
// machine's actual LAN adapter.

const os = require('node:os');

function listLanIPv4Addresses() {
  const interfaces = os.networkInterfaces();
  const candidates = [];
  for (const [interfaceName, addrs] of Object.entries(interfaces)) {
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        candidates.push({ interfaceName, address: addr.address });
      }
    }
  }
  return candidates;
}

// Picks the address to bind to. If a machine has more than one candidate
// NIC (e.g. Wi-Fi + Ethernet, or a VPN adapter), this just takes the first
// one and warns — a proper "choose your network interface" control in the
// admin panel is a reasonable future addition, not attempted here.
function pickBindAddress() {
  const candidates = listLanIPv4Addresses();

  if (candidates.length === 0) {
    throw new Error('No non-internal IPv4 network interface found to bind the server to.');
  }

  if (candidates.length > 1) {
    const list = candidates.map((c) => `${c.interfaceName} (${c.address})`).join(', ');
    console.warn(`Multiple network interfaces found; binding to the first one. Candidates: ${list}`);
  }

  return candidates[0].address;
}

module.exports = { listLanIPv4Addresses, pickBindAddress };
