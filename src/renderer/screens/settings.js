// Settings screen: company name + the IP Whitelist (moved here from its
// own top-level tab — it's a setting, not a frequent-use screen). Reuses
// whitelist.js's render() directly rather than duplicating it.

window.Screens = window.Screens || {};

window.Screens.settings = {
  async render(container) {
    container.innerHTML = `
      <h2>Settings</h2>

      <section class="settings-section">
        <h3>Company Name</h3>
        <div id="company-name-editor"></div>
      </section>

      <section class="settings-section">
        <h3>IP Whitelist</h3>
        <div id="whitelist-section"></div>
      </section>
    `;

    const companyNameEditor = container.querySelector('#company-name-editor');
    const currentName = (await window.rtr.settings.get('CompanyName')) || '';

    companyNameEditor.innerHTML = `
      <label>Company name <input id="settings-company-name" value="${escapeHtml(currentName)}" /></label>
      <div class="form-actions">
        <button type="button" id="settings-save-company-btn">Save</button>
      </div>
    `;
    companyNameEditor.querySelector('#settings-save-company-btn').addEventListener('click', async () => {
      const name = companyNameEditor.querySelector('#settings-company-name').value.trim();
      if (!name) {
        alert('Enter a company name.');
        return;
      }
      await window.rtr.settings.set('CompanyName', name);
      if (typeof window.refreshCompanyName === 'function') {
        await window.refreshCompanyName(); // updates the sidebar immediately
      }
      alert('Saved.');
    });

    await window.Screens.whitelist.render(container.querySelector('#whitelist-section'));
  },
};
