// Dev-only smoke test for the Form Page + submission flow: starts the real
// server on the real LAN NIC, seeds a form with all three answer types,
// and exercises the whole path over real HTTP requests — listing,
// rendering, a rejected submission (missing a required answer), and a
// successful one, then checks what actually landed in the DB. Not part of
// the shipped app. Run via `npm run formpage:verify`.

const fs = require('node:fs');
const assert = require('node:assert/strict');
const { DB_PATH, closeDb } = require('../db');

fs.rmSync(DB_PATH, { force: true });

const { startServer } = require('.');
const questionsRepo = require('../db/repositories/questions');
const formsRepo = require('../db/repositories/forms');
const submissionsRepo = require('../db/repositories/submissions');
const ipWhitelistRepo = require('../db/repositories/ipWhitelist');
const { pickBindAddress } = require('./networkInterfaces');

const PORT = 8098; // distinct from the app's real default (8080) and server selftest's (8099)

async function main() {
  const host = pickBindAddress();

  // --- Seed one form covering all three answer types --------------------
  const notesId = questionsRepo.createQuestion({
    qname: 'Notes',
    qtext: 'Any notes?',
    answerType: 'text',
    canBeSkipped: true,
  });
  const okId = questionsRepo.createQuestion({
    qname: 'Equipment OK',
    qtext: 'Is the equipment working?',
    answerType: 'multiple_choice',
    canBeSkipped: false,
  });
  questionsRepo.replaceOptionsForQuestion(okId, ['Yes', 'No']);
  const photoId = questionsRepo.createQuestion({
    qname: 'Damage Photo',
    qtext: 'Attach a photo, if any.',
    answerType: 'photo',
    canBeSkipped: true,
  });

  const formId = formsRepo.createForm({ fname: 'Test Shift Report', createdBy: null });
  formsRepo.setFormQuestions(formId, [notesId, okId, photoId]);

  ipWhitelistRepo.addWhitelistEntry(`${host}/32`, 'selftest');

  const server = await startServer({ port: PORT });
  const base = `http://${host}:${PORT}`;

  try {
    // --- List page shows the active form -----------------------------
    const listRes = await fetch(`${base}/`);
    const listHtml = await listRes.text();
    assert.equal(listRes.status, 200);
    assert.match(listHtml, /Test Shift Report/);

    // --- Form page renders all three question types correctly ---------
    const formRes = await fetch(`${base}/forms/${formId}`);
    const formHtml = await formRes.text();
    assert.equal(formRes.status, 200);
    assert.match(formHtml, /Any notes\?/);
    assert.match(formHtml, /Is the equipment working\?/);
    assert.match(formHtml, /value="Yes"/);
    assert.match(formHtml, /value="No"/);
    assert.match(formHtml, /Photo upload isn't supported yet/);

    // --- Missing a required answer gets rejected with the form re-shown
    const badBody = new URLSearchParams({
      formId: String(formId),
      submitterName: 'Jane Doe',
      // answer_<okId> deliberately omitted — it's required
    });
    const rejectedRes = await fetch(`${base}/api/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: badBody,
    });
    assert.equal(rejectedRes.status, 400);
    const rejectedHtml = await rejectedRes.text();
    assert.match(rejectedHtml, /Please answer all required questions/);

    let submissionsSoFar = submissionsRepo.listSubmissionsForForm(formId);
    assert.equal(submissionsSoFar.length, 0, 'a rejected submission should not have been recorded');

    // --- A valid submission succeeds, redirects, and is recorded -------
    const goodBody = new URLSearchParams({
      formId: String(formId),
      submitterName: 'Jane Doe',
      [`answer_${notesId}`]: 'All quiet tonight.',
      [`answer_${okId}`]: 'Yes',
    });
    const okRes = await fetch(`${base}/api/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: goodBody,
      redirect: 'manual',
    });
    assert.equal(okRes.status, 303, 'expected a redirect to the thank-you page (POST-redirect-GET)');
    assert.match(okRes.headers.get('location'), new RegExp(`/forms/${formId}/thanks$`));

    submissionsSoFar = submissionsRepo.listSubmissionsForForm(formId);
    assert.equal(submissionsSoFar.length, 1);
    const submission = submissionsSoFar[0];
    assert.equal(submission.SubmitterName, 'Jane Doe');
    assert.equal(submission.IsComplete, 1);
    assert.equal(submission.IPAddress, host);
    // MACAddress may be null (different segment) or resolved — either is
    // valid; just confirm the column round-tripped without throwing.

    const answers = submissionsRepo.getAnswersForSubmission(submission.SubmissionID);
    assert.equal(answers.length, 2, 'expected 2 answers — the photo question is filtered out, not stored');
    const notesAnswer = answers.find((a) => a.QuestionID === notesId);
    assert.equal(notesAnswer.AnswerText, 'All quiet tonight.');

    // --- Thank-you page itself renders -----------------------------------
    const thanksRes = await fetch(`${base}/forms/${formId}/thanks`);
    assert.equal(thanksRes.status, 200);
    assert.match(await thanksRes.text(), /Thank you/);

    // --- A nonexistent form 404s cleanly -----------------------------
    const missingRes = await fetch(`${base}/forms/999999`);
    assert.equal(missingRes.status, 404);

    console.log('PASS — Form Page listing, rendering, validation, and submission all behave as expected.');
  } finally {
    server.close();
  }
}

main()
  .catch((err) => {
    console.error('FAIL —', err.message);
    process.exitCode = 1;
  })
  .finally(() => {
    closeDb();
    fs.rmSync(DB_PATH, { force: true });
  });
