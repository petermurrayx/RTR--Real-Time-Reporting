// IP Whitelist management screen. This is the only thing standing between
// the LAN-facing Form Page and anyone on the network (see
// src/server/ipWhitelist.js) — deny by default, admin adds entries here.

window.Screens = window.Screens || {};

function isValidCidrInput(value) {
  const match = value.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/);
  if (!match) return false;
  const octets = match.slice(1, 5).map(Number);
  if (octets.some((n) => n > 255)) return false;
  if (match[5] !== undefined && Number(match[5]) > 32) return false;
  return true;
}

window.Screens.whitelist = {
  async render(container) {
    container.innerHTML = `
      <h2>IP Whitelist</h2>
      <p class="hint">
        Only devices whose IP matches an entry below can reach the Form Page.
        Enter a single IP ("192.168.1.42") or a CIDR range ("192.168.1.0/24").
      </p>
      <table class="data-table">
        <thead>
          <tr><th>CIDR / IP</th><th>Description</th><th>Added</th><th></th></tr>
        </thead>
        <tbody id="whitelist-tbody"></tbody>
      </table>

      <h3>Add entry</h3>
      <form id="whitelist-form">
        <label>CIDR or IP
          <input id="w-cidr" required placeholder="192.168.1.0/24" />
        </label>
        <label>Description
          <input id="w-desc" placeholder="Main office subnet" />
        </label>
        <div class="form-actions">
          <button type="submit">Add</button>
        </div>
      </form>
    `;

    const tbody = container.querySelector('#whitelist-tbody');
    const form = container.querySelector('#whitelist-form');
    const cidrField = container.querySelector('#w-cidr');
    const descField = container.querySelector('#w-desc');

    async function loadList() {
      const list = await window.rtr.whitelist.list();
      tbody.innerHTML = '';
      list.forEach((entry) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${escapeHtml(entry.CIDR)}</td>
          <td>${escapeHtml(entry.Description || '')}</td>
          <td>${entry.DateAdded}</td>
          <td></td>
        `;
        const actionsTd = tr.querySelector('td:last-child');
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.textContent = 'Remove';
        removeBtn.addEventListener('click', async () => {
          await window.rtr.whitelist.remove(entry.ID);
          await loadList();
        });
        actionsTd.appendChild(removeBtn);
        tbody.appendChild(tr);
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const cidr = cidrField.value.trim();
      if (!isValidCidrInput(cidr)) {
        alert('Enter a valid IPv4 address or CIDR range, e.g. 192.168.1.42 or 192.168.1.0/24.');
        return;
      }
      try {
        await window.rtr.whitelist.add(cidr, descField.value.trim() || null);
        form.reset();
        await loadList();
      } catch (err) {
        alert(`Could not add entry: ${friendlyErrorMessage(err)}`);
      }
    });

    await loadList();
  },
};
