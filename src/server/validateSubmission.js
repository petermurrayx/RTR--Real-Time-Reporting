// Validates a submitted form's answers server-side — the real source of
// truth. The Form Page also uses native HTML5 `required` attributes so
// most users never see this fail, but that's client-side only and easily
// bypassed, so every non-skippable question is checked again here.
//
// Photo-type questions are deliberately never required, regardless of
// their CanBeSkipped flag: photo capture isn't implemented yet (see
// PROJECT_SPEC.md), so there's no way for a submitter to satisfy that
// requirement even if an admin marked it required.
function validateAnswers(questions, answersByQuestionId) {
  const errors = {};

  for (const q of questions) {
    if (q.AnswerType === 'photo') continue;

    const answer = answersByQuestionId[q.QuestionID];
    const isEmpty = answer === undefined || answer === null || String(answer).trim() === '';

    if (!q.CanBeSkipped && isEmpty) {
      errors[q.QuestionID] = `"${q.Qname}" is required.`;
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

module.exports = { validateAnswers };
