// Dev-only smoke test for the DB layer: wipes any existing dev database,
// applies the schema fresh, exercises every repository through a realistic
// flow, and prints PASS/FAIL. Not part of the app itself — run manually via
// `npm run db:verify` after touching schema.sql or anything in src/db.

const fs = require('node:fs');
const assert = require('node:assert/strict');
const { DB_PATH } = require('.');

// Start from a clean slate so this is safe to re-run.
fs.rmSync(DB_PATH, { force: true });

const { getDb, closeDb } = require('.');
const questions = require('./repositories/questions');
const forms = require('./repositories/forms');
const submissions = require('./repositories/submissions');
const ipWhitelist = require('./repositories/ipWhitelist');
const settings = require('./repositories/settings');

function main() {
  getDb(); // applies schema.sql

  // --- Questions ---------------------------------------------------------
  const textQId = questions.createQuestion({
    qname: 'Shift Notes',
    qtext: 'Any notes from your shift?',
    answerType: 'text',
    canBeSkipped: true,
  });
  const mcQId = questions.createQuestion({
    qname: 'Equipment OK',
    qtext: 'Is the equipment in working order?',
    answerType: 'multiple_choice',
    canBeSkipped: false,
  });
  questions.addQuestionOption(mcQId, 'Yes', 0);
  questions.addQuestionOption(mcQId, 'No', 1);
  questions.addQuestionOption(mcQId, 'Needs inspection', 2);

  assert.equal(questions.listQuestions().length, 2);
  assert.equal(questions.getOptionsForQuestion(mcQId).length, 3);

  // --- Forms (reusing both questions) -------------------------------------
  const formId = forms.createForm({ fname: 'End of Shift Report', createdBy: 'admin' });
  forms.setFormQuestions(formId, [mcQId, textQId]); // deliberate order
  const formQuestions = forms.getQuestionsForForm(formId);
  assert.equal(formQuestions.length, 2);
  assert.equal(formQuestions[0].QuestionID, mcQId); // order preserved

  assert.equal(forms.listForms({ activeOnly: true }).length, 1);

  // --- IP whitelist --------------------------------------------------------
  ipWhitelist.addWhitelistEntry('192.168.1.0/24', 'Main office subnet');
  assert.equal(ipWhitelist.listWhitelist().length, 1);

  // --- Submission ------------------------------------------------------
  const submissionId = submissions.createSubmission({
    formId,
    submitterName: 'Jane Doe',
    macAddress: 'AA:BB:CC:DD:EE:FF',
    ipAddress: '192.168.1.42',
  });
  submissions.addAnswer({ submissionId, questionId: mcQId, answerText: 'Yes' });
  submissions.addAnswer({ submissionId, questionId: textQId, answerText: 'All quiet.' });
  submissions.completeSubmission(submissionId);

  const answers = submissions.getAnswersForSubmission(submissionId);
  assert.equal(answers.length, 2);

  const tracker = submissions.getFormTracker();
  assert.equal(tracker.length, 1);
  assert.equal(tracker[0].SubmittedCount, 1);
  assert.equal(tracker[0].CompletedCount, 1);

  // --- querySubmissions filters (Phase 6 Submissions browser) -----------
  // A second submission on the same form (different submitter), plus a
  // second form with its own submission, to exercise formId/submitter
  // filtering distinctly from "just return everything".
  const secondSubmissionId = submissions.createSubmission({
    formId,
    submitterName: 'John Smith',
    macAddress: null,
    ipAddress: '192.168.1.43',
  });
  submissions.completeSubmission(secondSubmissionId);

  const otherFormId = forms.createForm({ fname: 'Facility Check', createdBy: null });
  forms.setFormQuestions(otherFormId, [textQId]);
  submissions.createSubmission({
    formId: otherFormId,
    submitterName: 'Jane Doe',
    macAddress: null,
    ipAddress: '192.168.1.44',
  });

  assert.equal(submissions.querySubmissions({}).length, 3, 'no filters should return everything');
  assert.equal(
    submissions.querySubmissions({ formId }).length,
    2,
    'formId filter should only match that form'
  );
  assert.equal(
    submissions.querySubmissions({ submitterName: 'jane' }).length,
    2,
    'submitter filter should be a case-sensitive-agnostic substring match across forms'
  );
  assert.equal(
    submissions.querySubmissions({ formId, submitterName: 'john' }).length,
    1,
    'combined filters should AND together'
  );

  const today = new Date().toISOString().slice(0, 10);
  assert.equal(
    submissions.querySubmissions({ dateFrom: today, dateTo: today }).length,
    3,
    'today\'s date range should include submissions made just now'
  );
  assert.equal(
    submissions.querySubmissions({ dateFrom: '2099-01-01' }).length,
    0,
    'a future dateFrom should exclude everything'
  );
  assert.equal(
    submissions.querySubmissions({ dateTo: '2000-01-01' }).length,
    0,
    'a past dateTo should exclude everything'
  );

  // --- Settings (company name, first-run flow) --------------------------
  assert.equal(settings.getSetting('CompanyName'), null, 'unset key should read back as null, not throw');
  settings.setSetting('CompanyName', 'Acme Co');
  assert.equal(settings.getSetting('CompanyName'), 'Acme Co');
  settings.setSetting('CompanyName', 'Acme Corp'); // upsert: same key, updated value
  assert.equal(settings.getSetting('CompanyName'), 'Acme Corp', 'setSetting should update, not duplicate, an existing key');

  // --- FK enforcement actually works ----------------------------------
  assert.throws(() => {
    questions.deleteQuestion(mcQId); // still referenced by FormQuestions + SubmissionAnswers
  }, /FOREIGN KEY/i);

  console.log('PASS — schema + all repositories behave as expected.');
}

try {
  main();
} finally {
  // Close the connection before deleting the file — Windows keeps an
  // exclusive lock on it while open, so an rm here would otherwise fail.
  closeDb();
  fs.rmSync(DB_PATH, { force: true });
}
