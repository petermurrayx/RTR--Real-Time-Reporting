// Registers every IPC channel the admin renderer can call, each a thin
// pass-through to a repository function. This — not any HTTP route — is
// the entire admin surface; see PROJECT_SPEC.md for why that matters.
//
// If a handler throws (e.g. a FOREIGN KEY constraint failure from the DB),
// Electron automatically turns that into a rejected promise on the
// renderer's ipcRenderer.invoke() call — no manual try/catch needed here.

const { ipcMain, dialog, BrowserWindow } = require('electron');
const fs = require('node:fs');
const questions = require('../db/repositories/questions');
const forms = require('../db/repositories/forms');
const submissions = require('../db/repositories/submissions');
const ipWhitelist = require('../db/repositories/ipWhitelist');
const settings = require('../db/repositories/settings');
const { toCsv } = require('./csv');

const SUBMISSIONS_CSV_COLUMNS = [
  { key: 'Fname', label: 'Form' },
  { key: 'SubmitterName', label: 'Submitter' },
  { key: 'StartedAt', label: 'Started' },
  { key: 'CompletedAt', label: 'Completed' },
  { key: 'IsComplete', label: 'Complete' },
  { key: 'IPAddress', label: 'IP Address' },
  { key: 'MACAddress', label: 'MAC Address' },
];

function registerIpcHandlers() {
  ipcMain.handle('questions:list', () => questions.listQuestions());
  ipcMain.handle('questions:getOptions', (event, questionId) =>
    questions.getOptionsForQuestion(questionId)
  );
  ipcMain.handle('questions:create', (event, data) => questions.createQuestion(data));
  ipcMain.handle('questions:setOptions', (event, questionId, optionTexts) =>
    questions.replaceOptionsForQuestion(questionId, optionTexts)
  );
  ipcMain.handle('questions:update', (event, questionId, data) =>
    questions.updateQuestion(questionId, data)
  );
  ipcMain.handle('questions:delete', (event, questionId) => questions.deleteQuestion(questionId));

  ipcMain.handle('forms:list', (event, opts) => forms.listForms(opts));
  ipcMain.handle('forms:get', (event, formId) => forms.getForm(formId));
  ipcMain.handle('forms:getQuestions', (event, formId) => forms.getQuestionsForForm(formId));
  ipcMain.handle('forms:create', (event, data) => forms.createForm(data));
  ipcMain.handle('forms:setQuestions', (event, formId, questionIds) =>
    forms.setFormQuestions(formId, questionIds)
  );
  ipcMain.handle('forms:setActive', (event, formId, isActive) =>
    forms.setFormActive(formId, isActive)
  );
  ipcMain.handle('forms:rename', (event, formId, fname) => forms.renameForm(formId, fname));
  ipcMain.handle('forms:delete', (event, formId) => forms.deleteForm(formId));

  ipcMain.handle('reports:getFormTracker', () => submissions.getFormTracker());
  ipcMain.handle('reports:querySubmissions', (event, filters) => submissions.querySubmissions(filters));
  ipcMain.handle('reports:getAnswers', (event, submissionId) =>
    submissions.getAnswersForSubmission(submissionId)
  );

  // Only real Save-dialog wiring here — the two things that actually
  // matter (which rows match the filters, how they're turned into CSV
  // text) are the plain functions this calls, tested independently in
  // db/selftest.js and main/csvSelftest.js. A native OS dialog can't be
  // driven by an automated test.
  ipcMain.handle('reports:exportSubmissionsCsv', async (event, filters) => {
    const rows = submissions.querySubmissions(filters);
    const csv = toCsv(rows, SUBMISSIONS_CSV_COLUMNS);

    const win = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Export Submissions',
      defaultPath: 'submissions.csv',
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (canceled || !filePath) return { saved: false };

    fs.writeFileSync(filePath, csv, 'utf8');
    return { saved: true, filePath };
  });

  ipcMain.handle('whitelist:list', () => ipWhitelist.listWhitelist());
  ipcMain.handle('whitelist:add', (event, cidr, description) =>
    ipWhitelist.addWhitelistEntry(cidr, description)
  );
  ipcMain.handle('whitelist:remove', (event, id) => ipWhitelist.removeWhitelistEntry(id));

  ipcMain.handle('settings:get', (event, key) => settings.getSetting(key));
  ipcMain.handle('settings:set', (event, key, value) => settings.setSetting(key, value));
}

module.exports = { registerIpcHandlers };
