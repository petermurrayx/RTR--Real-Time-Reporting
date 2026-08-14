// Resolves a device's MAC address by reading the OS ARP cache — this is
// the only way a server can learn a client's MAC (browsers never expose
// it). Only works when the client is on the same network segment as this
// machine, since ARP entries only exist for devices Windows has directly
// talked to at Layer 2. Callers must treat a null result as expected, not
// an error — most requests from other subnets/VLANs will get null.

const { execFile } = require('node:child_process');

// Parses `arp -a` output for a specific IP's row, e.g.:
//   192.168.1.42          aa-bb-cc-dd-ee-ff     dynamic
function parseArpOutput(output, targetIp) {
  const escapedIp = targetIp.replace(/\./g, '\\.');
  const ipRegex = new RegExp(`^\\s*${escapedIp}\\s+([0-9a-fA-F-]{17})\\s+`, 'm');
  const match = output.match(ipRegex);
  return match ? match[1].replace(/-/g, ':').toUpperCase() : null;
}

function lookupMacAddress(ip) {
  return new Promise((resolve) => {
    execFile('arp', ['-a', ip], (err, stdout) => {
      // A non-zero exit (e.g. IP has no ARP entry) is an expected outcome
      // here, not a real error — fail soft to null rather than rejecting.
      if (err) {
        resolve(null);
        return;
      }
      resolve(parseArpOutput(stdout, ip));
    });
  });
}

module.exports = { lookupMacAddress, parseArpOutput };
