// Server-rendered HTML for the public Form Page. Plain template strings —
// no templating engine dependency, consistent with how the admin renderer
// builds its DOM. This is the ONLY part of the app reachable from the LAN,
// so it's kept deliberately simple: plain HTML forms that work even with
// JS disabled (see public/formpage.js for the one small enhancement that
// isn't essential).

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(title, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="/formpage.css" />
</head>
<body>
  <main class="page">${bodyHtml}</main>
  <script src="/formpage.js" defer></script>
</body>
</html>`;
}

function renderFormsListPage(activeForms) {
  const items = activeForms.length
    ? activeForms
        .map((f) => `<li><a href="/forms/${f.FormID}">${escapeHtml(f.Fname)}</a></li>`)
        .join('')
    : '<p class="hint">No forms are available right now.</p>';

  return layout(
    'RTR — Available Forms',
    `
      <h1>Available Forms</h1>
      <ul class="form-list">${items}</ul>
    `
  );
}

function renderQuestionField(q, previousAnswers) {
  const requiredAttr = q.CanBeSkipped ? '' : 'required';
  const fieldName = `answer_${q.QuestionID}`;
  const prevValue = previousAnswers[fieldName] || '';

  if (q.AnswerType === 'photo') {
    return `
      <fieldset>
        <legend>${escapeHtml(q.Qtext)}</legend>
        <p class="hint">Photo upload isn't supported yet — this question will be skipped.</p>
      </fieldset>
    `;
  }

  if (q.AnswerType === 'multiple_choice') {
    const options = (q.options || [])
      .map(
        (opt) => `
          <label class="choice">
            <input type="radio" name="${fieldName}" value="${escapeHtml(opt.OptionText)}"
              ${requiredAttr} ${prevValue === opt.OptionText ? 'checked' : ''} />
            ${escapeHtml(opt.OptionText)}
          </label>
        `
      )
      .join('');
    return `<fieldset><legend>${escapeHtml(q.Qtext)}</legend>${options}</fieldset>`;
  }

  // text
  return `
    <label>${escapeHtml(q.Qtext)}
      <textarea name="${fieldName}" ${requiredAttr}>${escapeHtml(prevValue)}</textarea>
    </label>
  `;
}

function renderFormPage(form, questionsWithOptions, { error = null, previousAnswers = {} } = {}) {
  const fields = questionsWithOptions.map((q) => renderQuestionField(q, previousAnswers)).join('');

  return layout(
    form.Fname,
    `
      <h1>${escapeHtml(form.Fname)}</h1>
      ${error ? `<p class="error-banner">${escapeHtml(error)}</p>` : ''}
      <form method="POST" action="/api/submissions">
        <input type="hidden" name="formId" value="${form.FormID}" />
        <label>Your name
          <input type="text" name="submitterName" required value="${escapeHtml(previousAnswers.submitterName || '')}" />
        </label>
        ${fields}
        <button type="submit">Submit</button>
      </form>
    `
  );
}

function renderThanksPage(form) {
  return layout(
    'Thank you',
    `
      <h1>Thank you!</h1>
      <p>Your submission for "${escapeHtml(form.Fname)}" was recorded.</p>
      <p><a href="/">Back to all forms</a></p>
    `
  );
}

function renderMessagePage(title, message) {
  return layout(
    title,
    `
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(message)}</p>
      <p><a href="/">Back to all forms</a></p>
    `
  );
}

module.exports = {
  escapeHtml,
  renderFormsListPage,
  renderFormPage,
  renderThanksPage,
  renderMessagePage,
};
