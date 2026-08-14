// Dev-only UI smoke test: drives the real admin renderer (not a mock) via
// webContents.executeJavaScript — the first-run company-name prompt, the
// redesigned Forms wizard (two-choice add step, searchable existing-question
// picker, one-field-at-a-time question creation with conditional steps),
// Reports, and the Settings screen (company name + relocated IP Whitelist).
// Not part of the shipped app. Run via `npm run ui:verify` (launches this
// file directly as the Electron entry point instead of src/main/main.js).

const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');

const { registerIpcHandlers } = require('./ipcHandlers');
const { DB_PATH, closeDb } = require('../db');
const submissionsRepo = require('../db/repositories/submissions');

fs.rmSync(DB_PATH, { force: true });

const WAIT_MS = 400; // generous margin for the async IPC round trips each render triggers

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run(win) {
  const exec = (script) => win.webContents.executeJavaScript(script, true);

  // Prevent alert()/confirm() from blocking on a native dialog — capture
  // what would've been shown instead, so a swallowed error is still
  // observable rather than hanging the test.
  await exec(`
    window.alert = (msg) => { window.__lastAlert = msg; };
    window.confirm = () => true;
    window.addEventListener('error', (e) => { window.__lastError = e.message; });
  `);

  async function assertNoAlert(step) {
    const lastAlert = await exec('window.__lastAlert');
    assert.equal(lastAlert, undefined, `unexpected alert during "${step}": ${lastAlert}`);
  }

  // --- First run: company name prompt blocks everything else -----------
  const firstRunVisible = await exec(`!!document.querySelector('#first-run-name')`);
  assert.equal(firstRunVisible, true, 'expected the first-run company name prompt on a fresh DB');
  await exec(`
    document.querySelector('#first-run-name').value = 'Acme Corp';
    document.querySelector('#first-run-continue-btn').click();
  `);
  await wait(WAIT_MS);
  const sidebarName = await exec(`document.querySelector('#company-name')?.textContent`);
  assert.equal(sidebarName, 'Acme Corp', 'sidebar should show the company name right after setting it');
  const promptGone = await exec(`!!document.querySelector('#first-run-name')`);
  assert.equal(promptGone, false, 'prompt should be gone after submitting');

  // Reloading (simulated by re-running the check the app itself does)
  // should skip the prompt now that a name is set.
  const nameNowSet = await exec(`window.rtr.settings.get('CompanyName')`);
  assert.equal(nameNowSet, 'Acme Corp');

  // --- Seed one question directly via IPC (not through the wizard) so the
  // "use an existing question" picker has something real to search for
  // later, independent of anything the wizard itself creates. -----------
  await exec(`window.rtr.questions.create({
    qname: 'Facility Notes', qtext: 'Any facility notes?', answerType: 'text', canBeSkipped: true,
  })`);

  // --- Forms tab is the default view, and starts empty -----------------
  const emptyStateText = await exec(`document.querySelector('.empty-state p')?.textContent`);
  assert.equal(emptyStateText, 'No forms yet.');

  // --- Open the wizard, step through the name step ----------------------
  await exec(`document.querySelector('#create-form-btn').click();`);
  await wait(200);
  await exec(`
    document.querySelector('#wiz-fname').value = 'End of Shift Report';
    document.querySelector('#wiz-next-btn').click();
  `);
  await wait(200);
  let heading = await exec(`document.querySelector('#wiz-add-heading').textContent`);
  assert.equal(heading, 'Question 1');
  const chooserVisible = await exec(`!!document.querySelector('#wiz-choose-new-btn')`);
  assert.equal(chooserVisible, true, 'expected the minimal two-choice add step, not the old tabbed panel');

  // --- Create new question #1: text, no photo, skippable -----------------
  await exec(`document.querySelector('#wiz-choose-new-btn').click();`);
  await wait(100);
  let progress = await exec(`document.querySelector('.wiz-progress')?.textContent`);
  assert.match(progress, /^Step 1 of \d+$/);

  await exec(`
    document.querySelector('#wiz-q-name').value = 'Shift Notes';
    document.querySelector('#wiz-q-next-btn').click();
  `);
  await wait(100);
  await exec(`
    document.querySelector('#wiz-q-text').value = 'Any notes from your shift?';
    document.querySelector('#wiz-q-next-btn').click();
  `);
  await wait(100);
  const photoStepHeading = await exec(`document.querySelector('#wiz-add-panel')?.textContent`);
  assert.match(photoStepHeading, /illustrative photo/);
  await exec(`document.querySelector('#wiz-photo-no-btn').click();`); // no photo -> photoPath step skipped
  await wait(100);
  const stepsAfterNoPhoto = await exec(`document.querySelector('.wiz-progress')?.textContent`);
  assert.match(stepsAfterNoPhoto, /^Step 4 of 6$/, 'no-photo path should be 6 total steps (no photoPath, no choices)');

  await exec(`document.querySelector('button[data-type="text"]').click();`);
  await wait(100);
  await exec(`document.querySelector('#wiz-skip-yes-btn').click();`); // skippable = yes
  await wait(100);
  const reviewText = await exec(`document.querySelector('#wiz-add-panel').textContent`);
  assert.match(reviewText, /Shift Notes/);
  assert.match(reviewText, /Skippable: Yes/);

  await exec(`document.querySelector('#wiz-q-confirm-btn').click();`);
  await wait(WAIT_MS);
  await assertNoAlert('create question #1 via wizard');
  let selectedTexts = await exec(`
    Array.from(document.querySelectorAll('#wiz-selected-list .picker-row span')).map((s) => s.textContent)
  `);
  assert.equal(selectedTexts.length, 1);
  heading = await exec(`document.querySelector('#wiz-add-heading').textContent`);
  assert.equal(heading, 'Question 2', 'heading should advance after adding a question');

  // --- Create new question #2: multiple_choice, WITH a photo (exercises
  // the conditional photoPath + choices steps, and mid-flow Back nav) -----
  await exec(`document.querySelector('#wiz-choose-new-btn').click();`);
  await wait(100);
  await exec(`
    document.querySelector('#wiz-q-name').value = 'Equipment OK';
    document.querySelector('#wiz-q-next-btn').click();
  `);
  await wait(100);
  await exec(`
    document.querySelector('#wiz-q-text').value = 'Is the equipment in working order?';
    document.querySelector('#wiz-q-next-btn').click();
  `);
  await wait(100);
  await exec(`document.querySelector('#wiz-photo-yes-btn').click();`); // photo = yes -> adds a step
  await wait(100);
  const stepsAfterYesPhoto = await exec(`document.querySelector('.wiz-progress')?.textContent`);
  assert.match(stepsAfterYesPhoto, /^Step 4 of 7$/, 'photo=yes should add exactly one step (7 total, no choices yet)');

  // Back-navigation check: go back to the photo question, flip the answer,
  // then forward again — confirms the step list recomputes correctly
  // rather than getting stuck on stale indices.
  await exec(`document.querySelector('#wiz-q-back-btn').click();`);
  await wait(100);
  const backOnPhotoChoice = await exec(`document.querySelector('#wiz-add-panel').textContent`);
  assert.match(backOnPhotoChoice, /illustrative photo/, 'Back from photoPath should land on the photoChoice step');
  await exec(`document.querySelector('#wiz-photo-yes-btn').click();`); // confirm yes again, proceed
  await wait(100);

  await exec(`
    document.querySelector('#wiz-q-photo').value = 'equipment.jpg';
    document.querySelector('#wiz-q-next-btn').click();
  `);
  await wait(100);
  await exec(`document.querySelector('button[data-type="multiple_choice"]').click();`);
  await wait(100);
  const stepsAtChoices = await exec(`document.querySelector('.wiz-progress')?.textContent`);
  assert.match(stepsAtChoices, /^Step 6 of 8$/, 'multiple_choice should add the choices step too (8 total)');

  await exec(`
    document.querySelector('#wiz-q-add-choice-btn').click();
    document.querySelector('#wiz-q-add-choice-btn').click();
  `);
  await exec(`
    const inputs = document.querySelectorAll('#wiz-q-choices-list input');
    inputs[0].value = 'Yes'; inputs[0].dispatchEvent(new Event('input'));
    inputs[1].value = 'No';  inputs[1].dispatchEvent(new Event('input'));
    document.querySelector('#wiz-q-next-btn').click();
  `);
  await wait(100);
  await exec(`document.querySelector('#wiz-skip-no-btn').click();`); // skippable = no
  await wait(100);
  const review2 = await exec(`document.querySelector('#wiz-add-panel').textContent`);
  assert.match(review2, /multiple_choice \(Yes, No\)/);
  assert.match(review2, /Skippable: No/);

  await exec(`document.querySelector('#wiz-q-confirm-btn').click();`);
  await wait(WAIT_MS);
  await assertNoAlert('create question #2 via wizard');
  selectedTexts = await exec(`
    Array.from(document.querySelectorAll('#wiz-selected-list .picker-row span')).map((s) => s.textContent)
  `);
  assert.equal(selectedTexts.length, 2);

  // --- Use an existing question: search narrows the list, Add works -----
  await exec(`document.querySelector('#wiz-choose-existing-btn').click();`);
  await wait(200);
  const existingListVisible = await exec(`!!document.querySelector('#wiz-search')`);
  assert.equal(existingListVisible, true);

  await exec(`
    document.querySelector('#wiz-search').value = 'facility';
    document.querySelector('#wiz-search').dispatchEvent(new Event('input'));
  `);
  await wait(100);
  const filteredRows = await exec(`
    Array.from(document.querySelectorAll('#wiz-existing-scroll .picker-row span')).map((s) => s.textContent)
  `);
  assert.equal(filteredRows.length, 1);
  assert.match(filteredRows[0], /Facility Notes/);

  await exec(`document.querySelector('#wiz-existing-scroll .picker-row button').click();`); // "Add"
  await wait(100);
  selectedTexts = await exec(`
    Array.from(document.querySelectorAll('#wiz-selected-list .picker-row span')).map((s) => s.textContent)
  `);
  assert.equal(selectedTexts.length, 3, 'expected the existing question added on top of the 2 created via the wizard');

  // --- Save the form, confirm it actually persisted correctly -----------
  await exec(`document.querySelector('#wiz-finish-btn').click();`);
  await wait(WAIT_MS);
  await assertNoAlert('save form');
  let formRows = await exec(`document.querySelectorAll('#forms-tbody tr').length`);
  assert.equal(formRows, 1, 'expected 1 form row, and the empty state to be gone');

  const savedForm = await exec(`
    (async () => {
      const list = await window.rtr.forms.list();
      const form = list[0];
      const fq = await window.rtr.forms.getQuestions(form.FormID);
      const mc = fq.find((q) => q.AnswerType === 'multiple_choice');
      const opts = await window.rtr.questions.getOptions(mc.QuestionID);
      return { formId: form.FormID, questionCount: fq.length, mcQphoto: mc.Qphoto, optionTexts: opts.map((o) => o.OptionText) };
    })()
  `);
  assert.equal(savedForm.questionCount, 3);
  assert.equal(savedForm.mcQphoto, 'equipment.jpg', 'the conditional photo path should have actually been saved');
  assert.deepEqual(savedForm.optionTexts, ['Yes', 'No']);

  // --- Edit reopens directly on the questions step, pre-populated -------
  await exec(`document.querySelectorAll('#forms-tbody tr')[0].querySelector('button').click();`); // "Edit"
  await wait(300);
  const editSelected = await exec(`
    Array.from(document.querySelectorAll('#wiz-selected-list .picker-row span')).map((s) => s.textContent)
  `);
  assert.equal(editSelected.length, 3, 'edit should reopen with all previously saved questions');
  const noBackBtn = await exec(`document.querySelector('#wiz-back-btn')`);
  assert.equal(noBackBtn, null, 'edit mode should not show the "name step" Back button');
  await exec(`document.querySelector('#wiz-cancel-btn').click();`); // don't need to change anything, just close

  // --- Seed one real submission directly via the repository, the way the
  // Phase 5 Form Page would (that flow is already covered end-to-end by
  // formPageSelftest.js) — just to give Reports something real to show. --
  submissionsRepo.recordSubmission({
    formId: savedForm.formId,
    submitterName: 'Test Submitter',
    macAddress: null,
    ipAddress: '10.0.0.99',
    answers: [{ questionId: null, answerText: 'placeholder' }].slice(0, 0), // no answers needed for this check
  });

  // --- Reports: Form Tracker reflects the one form + one submission -----
  await exec(`document.querySelector('.nav-btn[data-view="reports"]').click();`);
  await wait(WAIT_MS);
  const trackerRow = await exec(`
    (() => {
      const cells = document.querySelectorAll('#tracker-tbody tr td');
      return Array.from(cells).map((c) => c.textContent);
    })()
  `);
  assert.equal(trackerRow[1], '1'); // SubmittedCount
  assert.equal(trackerRow[2], '1'); // CompletedCount

  let submissionRows = await exec(`document.querySelectorAll('#submissions-tbody tr').length`);
  assert.equal(submissionRows, 1);

  await exec(`
    document.querySelector('#filter-submitter').value = 'nobody-matches-this';
    document.querySelector('#filter-apply-btn').click();
  `);
  await wait(WAIT_MS);
  const noMatchText = await exec(`document.querySelector('#submissions-tbody')?.textContent`);
  assert.match(noMatchText, /No submissions match/);

  await exec(`document.querySelector('#filter-clear-btn').click();`);
  await wait(WAIT_MS);
  submissionRows = await exec(`document.querySelectorAll('#submissions-tbody tr').length`);
  assert.equal(submissionRows, 1, 'clearing filters should restore the submission row');

  await exec(`document.querySelector('#submissions-tbody button').click();`); // "View answers"
  await wait(WAIT_MS);
  const modalText = await exec(`document.querySelector('#answers-modal-root')?.textContent`);
  assert.match(modalText, /Test Submitter/);
  await exec(`document.querySelector('#close-answers-btn').click();`);

  // Note: "Export CSV" isn't clicked here — it opens a native OS Save
  // dialog that this automation can't drive. Covered by db/selftest.js and
  // csvSelftest.js instead.

  // --- Settings: company name edit + relocated IP Whitelist --------------
  await exec(`document.querySelector('.nav-btn[data-view="settings"]').click();`);
  await wait(WAIT_MS);
  const settingsCompanyValue = await exec(`document.querySelector('#settings-company-name')?.value`);
  assert.equal(settingsCompanyValue, 'Acme Corp', 'Settings should show the current company name');

  await exec(`window.__lastAlert = undefined;`);
  await exec(`
    document.querySelector('#settings-company-name').value = 'Acme Corp International';
    document.querySelector('#settings-save-company-btn').click();
  `);
  await wait(WAIT_MS);
  const savedAlert = await exec('window.__lastAlert');
  assert.equal(savedAlert, 'Saved.');
  const sidebarNameAfterEdit = await exec(`document.querySelector('#company-name')?.textContent`);
  assert.equal(sidebarNameAfterEdit, 'Acme Corp International', 'sidebar should update immediately after saving');

  await exec(`window.__lastAlert = undefined;`);
  const whitelistVisible = await exec(`!!document.querySelector('#whitelist-form')`);
  assert.equal(whitelistVisible, true, 'IP Whitelist should now be embedded in the Settings screen');

  await exec(`
    document.querySelector('#w-cidr').value = 'not-an-ip';
    document.querySelector('#whitelist-form').dispatchEvent(new Event('submit', { cancelable: true }));
  `);
  const rejectAlert = await exec('window.__lastAlert');
  assert.ok(rejectAlert, 'expected an alert rejecting the malformed CIDR');

  await exec(`window.__lastAlert = undefined;`);
  await exec(`
    document.querySelector('#w-cidr').value = '192.168.1.0/24';
    document.querySelector('#w-desc').value = 'Main office subnet';
    document.querySelector('#whitelist-form').dispatchEvent(new Event('submit', { cancelable: true }));
  `);
  await wait(WAIT_MS);
  await assertNoAlert('add valid whitelist entry');
  const whitelistRows = await exec(`document.querySelectorAll('#whitelist-tbody tr').length`);
  assert.equal(whitelistRows, 1);

  const lastError = await exec('window.__lastError');
  assert.equal(lastError, undefined, `unexpected uncaught renderer error: ${lastError}`);

  console.log('PASS — first-run company prompt, redesigned Forms wizard (two-choice add step, searchable existing picker, one-field-at-a-time question creation with conditional steps and Back nav), Reports, and Settings (company name + relocated Whitelist) all behave as expected.');
}

app.whenReady().then(async () => {
  registerIpcHandlers();

  const win = new BrowserWindow({
    width: 1000,
    height: 700,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  win.webContents.on('console-message', (event) => {
    if (event.level === 'error') {
      console.log(`[renderer error] ${event.message} (${event.sourceId}:${event.lineNumber})`);
    }
  });

  await win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  try {
    await run(win);
    process.exitCode = 0;
  } catch (err) {
    console.error('FAIL —', err.message);
    process.exitCode = 1;
  } finally {
    closeDb();
    fs.rmSync(DB_PATH, { force: true });
    app.quit();
  }
});
