// Reports screen: Form Tracker (submitted/completed counts) plus a
// filterable Submissions browser with per-submission answer detail and a
// CSV export. The export itself goes through a native Save dialog in the
// main process (see ipcHandlers.js) — everything up to that point (which
// rows match, how they're rendered) is what this screen owns.

window.Screens = window.Screens || {};

window.Screens.reports = {
  async render(container) {
    container.innerHTML = `
      <h2>Reports</h2>

      <h3>Form Tracker</h3>
      <p class="hint">Submitted vs. completed counts per form.</p>
      <table class="data-table">
        <thead><tr><th>Form</th><th>Submitted</th><th>Completed</th></tr></thead>
        <tbody id="tracker-tbody"></tbody>
      </table>

      <h3>Submissions</h3>
      <div class="filters">
        <label>Form
          <select id="filter-form"><option value="">All forms</option></select>
        </label>
        <label>From <input type="date" id="filter-from" /></label>
        <label>To <input type="date" id="filter-to" /></label>
        <label>Submitter <input type="text" id="filter-submitter" placeholder="Name contains…" /></label>
        <div class="form-actions">
          <button type="button" id="filter-apply-btn">Search</button>
          <button type="button" id="filter-clear-btn">Clear</button>
          <button type="button" id="export-csv-btn">Export CSV</button>
        </div>
      </div>

      <table class="data-table">
        <thead>
          <tr>
            <th>Form</th><th>Submitter</th><th>Started</th><th>Completed</th>
            <th>Status</th><th>IP</th><th>MAC</th><th></th>
          </tr>
        </thead>
        <tbody id="submissions-tbody"></tbody>
      </table>

      <div id="answers-modal-root"></div>
    `;

    const trackerTbody = container.querySelector('#tracker-tbody');
    const formSelect = container.querySelector('#filter-form');
    const fromField = container.querySelector('#filter-from');
    const toField = container.querySelector('#filter-to');
    const submitterField = container.querySelector('#filter-submitter');
    const submissionsTbody = container.querySelector('#submissions-tbody');
    const modalRoot = container.querySelector('#answers-modal-root');

    const allForms = await window.rtr.forms.list();
    allForms.forEach((f) => {
      const opt = document.createElement('option');
      opt.value = f.FormID;
      opt.textContent = f.Fname;
      formSelect.appendChild(opt);
    });

    const tracker = await window.rtr.reports.getFormTracker();
    if (tracker.length === 0) {
      trackerTbody.innerHTML = `<tr><td colspan="3" class="hint">No forms yet.</td></tr>`;
    } else {
      trackerTbody.innerHTML = '';
      tracker.forEach((row) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${escapeHtml(row.Fname)}</td>
          <td>${row.SubmittedCount}</td>
          <td>${row.CompletedCount || 0}</td>
        `;
        trackerTbody.appendChild(tr);
      });
    }

    function currentFilters() {
      return {
        formId: formSelect.value ? Number(formSelect.value) : null,
        dateFrom: fromField.value || null,
        dateTo: toField.value || null,
        submitterName: submitterField.value.trim() || null,
      };
    }

    async function loadSubmissions() {
      const rows = await window.rtr.reports.querySubmissions(currentFilters());

      if (rows.length === 0) {
        submissionsTbody.innerHTML = `<tr><td colspan="8" class="hint">No submissions match.</td></tr>`;
        return;
      }

      submissionsTbody.innerHTML = '';
      rows.forEach((row) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${escapeHtml(row.Fname)}</td>
          <td>${escapeHtml(row.SubmitterName)}</td>
          <td>${row.StartedAt}</td>
          <td>${row.CompletedAt || ''}</td>
          <td>${row.IsComplete ? 'Complete' : 'In progress'}</td>
          <td>${escapeHtml(row.IPAddress)}</td>
          <td>${escapeHtml(row.MACAddress || '—')}</td>
          <td></td>
        `;
        const viewBtn = document.createElement('button');
        viewBtn.type = 'button';
        viewBtn.textContent = 'View answers';
        viewBtn.addEventListener('click', () => openAnswersModal(row));
        tr.querySelector('td:last-child').appendChild(viewBtn);
        submissionsTbody.appendChild(tr);
      });
    }

    async function openAnswersModal(submission) {
      const answers = await window.rtr.reports.getAnswers(submission.SubmissionID);
      const answersHtml = answers.length
        ? answers
            .map(
              (a) => `
                <p><strong>${escapeHtml(a.Qname)}</strong><br />${escapeHtml(a.AnswerText || '(no answer)')}</p>
              `
            )
            .join('')
        : '<p class="hint">No answers recorded (photo-only questions aren\'t stored yet).</p>';

      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-box">
            <h3>${escapeHtml(submission.Fname)}</h3>
            <p class="hint">Submitted by ${escapeHtml(submission.SubmitterName)} — ${submission.StartedAt}</p>
            ${answersHtml}
            <div class="form-actions">
              <button type="button" id="close-answers-btn">Close</button>
            </div>
          </div>
        </div>
      `;
      modalRoot.querySelector('#close-answers-btn').addEventListener('click', () => {
        modalRoot.innerHTML = '';
      });
    }

    container.querySelector('#filter-apply-btn').addEventListener('click', loadSubmissions);
    container.querySelector('#filter-clear-btn').addEventListener('click', () => {
      formSelect.value = '';
      fromField.value = '';
      toField.value = '';
      submitterField.value = '';
      loadSubmissions();
    });
    container.querySelector('#export-csv-btn').addEventListener('click', async () => {
      const result = await window.rtr.reports.exportSubmissionsCsv(currentFilters());
      if (result.saved) {
        alert(`Exported to ${result.filePath}`);
      }
    });

    await loadSubmissions();
  },
};
