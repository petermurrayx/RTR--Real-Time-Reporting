// Wires up the sidebar nav and renders whichever admin screen is active.
// No framework/bundler — each screen module attaches itself to
// window.Screens (see screens/*.js, loaded before this file in index.html)
// and exposes a render(container) function.

const viewContainer = document.getElementById('view');
const navButtons = document.querySelectorAll('.nav-btn');
const companyNameEl = document.getElementById('company-name');
const firstRunRoot = document.getElementById('first-run-root');

function showView(viewName) {
  navButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.view === viewName));
  viewContainer.innerHTML = '';
  window.Screens[viewName].render(viewContainer);
}

async function refreshCompanyName() {
  const companyName = await window.rtr.settings.get('CompanyName');
  companyNameEl.textContent = companyName || '';
}
// Exposed explicitly so settings.js can refresh the sidebar immediately
// after editing the company name, without a full app reload.
window.refreshCompanyName = refreshCompanyName;

navButtons.forEach((btn) => {
  btn.addEventListener('click', () => showView(btn.dataset.view));
});

// First run: block the rest of the app behind a single "what's your
// company name?" prompt if none is set yet. Everything else (nav, screens)
// only starts once this resolves, since the sidebar displays it immediately.
async function initApp() {
  const existingName = await window.rtr.settings.get('CompanyName');

  if (!existingName) {
    await new Promise((resolve) => {
      firstRunRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-box">
            <h3>Welcome to RTR</h3>
            <p class="hint">What's your company's name? This appears in the admin panel.</p>
            <label>Company name <input id="first-run-name" required /></label>
            <div class="form-actions">
              <button type="button" id="first-run-continue-btn">Continue</button>
            </div>
          </div>
        </div>
      `;
      const input = firstRunRoot.querySelector('#first-run-name');
      const submit = async () => {
        const name = input.value.trim();
        if (!name) {
          alert('Enter a company name to continue.');
          return;
        }
        await window.rtr.settings.set('CompanyName', name);
        firstRunRoot.innerHTML = '';
        resolve();
      };
      firstRunRoot.querySelector('#first-run-continue-btn').addEventListener('click', submit);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submit();
      });
    });
  }

  await refreshCompanyName();
  showView('forms');
}

initApp();
