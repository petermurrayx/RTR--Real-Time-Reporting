// The LAN-facing server: Form Page + submission API. This is the only part
// of the app reachable over the network — the Admin panel is native/IPC
// only (see PROJECT_SPEC.md).

const express = require('express');
const path = require('node:path');
const { pickBindAddress } = require('./networkInterfaces');
const { ipWhitelistMiddleware, normalizeIp } = require('./ipWhitelist');
const { submissionRateLimiter } = require('./rateLimiter');
const { lookupMacAddress } = require('./macLookup');
const { validateAnswers } = require('./validateSubmission');
const { renderFormsListPage, renderFormPage, renderThanksPage, renderMessagePage } = require('./render');
const forms = require('../db/repositories/forms');
const questions = require('../db/repositories/questions');
const submissions = require('../db/repositories/submissions');

// Attaches each multiple_choice question's options (Forms.getQuestionsForForm
// doesn't join those — they're fetched separately since most questions on
// a form usually aren't multiple_choice).
function attachOptions(formQuestions) {
  return formQuestions.map((q) => ({
    ...q,
    options: q.AnswerType === 'multiple_choice' ? questions.getOptionsForQuestion(q.QuestionID) : [],
  }));
}

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Deliberately mounted BEFORE the whitelist check: a bare connectivity/
  // status probe is harmless to expose and is useful for diagnosing "can I
  // reach the server at all" separately from "am I whitelisted".
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // Everything below this line requires the client's IP to be whitelisted.
  app.use(ipWhitelistMiddleware);

  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/', (req, res) => {
    const activeForms = forms.listForms({ activeOnly: true });
    res.type('html').send(renderFormsListPage(activeForms));
  });

  app.get('/forms/:formId', (req, res) => {
    const formId = Number(req.params.formId);
    const form = Number.isInteger(formId) ? forms.getForm(formId) : null;

    if (!form || !form.IsActive) {
      res.status(404).type('html').send(renderMessagePage('Not found', 'This form is not available.'));
      return;
    }

    const formQuestions = attachOptions(forms.getQuestionsForForm(formId));
    res.type('html').send(renderFormPage(form, formQuestions));
  });

  app.get('/forms/:formId/thanks', (req, res) => {
    const formId = Number(req.params.formId);
    const form = Number.isInteger(formId) ? forms.getForm(formId) : null;

    if (!form) {
      res.status(404).type('html').send(renderMessagePage('Not found', 'Form not found.'));
      return;
    }

    res.type('html').send(renderThanksPage(form));
  });

  // One-shot submission: the whole filled-out form arrives as a single
  // standard browser POST (application/x-www-form-urlencoded), not a JSON
  // API call — see PROJECT_SPEC.md for why. On success this redirects
  // (303, so a page refresh doesn't resubmit) to a thank-you page; on
  // validation failure it re-renders the form with the entered answers
  // preserved so the submitter doesn't have to retype everything.
  app.post('/api/submissions', submissionRateLimiter, async (req, res) => {
    try {
      const formId = Number(req.body.formId);
      const form = Number.isInteger(formId) ? forms.getForm(formId) : null;

      if (!form || !form.IsActive) {
        res.status(404).type('html').send(renderMessagePage('Not found', 'This form is not available.'));
        return;
      }

      const formQuestions = attachOptions(forms.getQuestionsForForm(formId));
      const submitterName = (req.body.submitterName || '').trim();

      const answersByQuestionId = {};
      formQuestions.forEach((q) => {
        answersByQuestionId[q.QuestionID] = req.body[`answer_${q.QuestionID}`];
      });

      const { valid } = validateAnswers(formQuestions, answersByQuestionId);

      if (!submitterName || !valid) {
        res
          .status(400)
          .type('html')
          .send(
            renderFormPage(form, formQuestions, {
              error: !submitterName
                ? 'Enter your name before submitting.'
                : 'Please answer all required questions.',
              previousAnswers: req.body,
            })
          );
        return;
      }

      const clientIp = normalizeIp(req.ip);
      const macAddress = await lookupMacAddress(clientIp);

      const answers = formQuestions
        .filter((q) => q.AnswerType !== 'photo') // not collectible yet, see PROJECT_SPEC.md
        .map((q) => ({
          questionId: q.QuestionID,
          answerText: answersByQuestionId[q.QuestionID] || null,
        }));

      submissions.recordSubmission({
        formId,
        submitterName,
        macAddress,
        ipAddress: clientIp,
        answers,
      });

      res.redirect(303, `/forms/${formId}/thanks`);
    } catch (err) {
      console.error('Failed to record submission:', err);
      res
        .status(500)
        .type('html')
        .send(renderMessagePage('Something went wrong', 'Your submission could not be saved. Please try again.'));
    }
  });

  return app;
}

function startServer({ port = 8080 } = {}) {
  const app = createApp();
  const host = pickBindAddress();

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      console.log(`RTR server listening on http://${host}:${port}`);
      resolve(server);
    });
    server.on('error', reject);
  });
}

module.exports = { createApp, startServer };
