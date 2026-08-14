// Thin CRUD helpers for Questions + QuestionOptions. Deliberately not an
// ORM: every function wraps one prepared statement, so the actual SQL is
// always visible right here rather than generated somewhere else.

const { getDb } = require('..');

function listQuestions() {
  return getDb().prepare('SELECT * FROM Questions ORDER BY Qname').all();
}

function getQuestion(questionId) {
  return getDb().prepare('SELECT * FROM Questions WHERE QuestionID = ?').get(questionId);
}

function getOptionsForQuestion(questionId) {
  return getDb()
    .prepare('SELECT * FROM QuestionOptions WHERE QuestionID = ? ORDER BY SortOrder')
    .all(questionId);
}

// answerType: 'text' | 'multiple_choice' | 'photo'
function createQuestion({ qname, qtext, qphoto = null, answerType, canBeSkipped = false }) {
  const result = getDb()
    .prepare(
      `INSERT INTO Questions (Qname, Qtext, Qphoto, AnswerType, CanBeSkipped)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(qname, qtext, qphoto, answerType, canBeSkipped ? 1 : 0);
  return Number(result.lastInsertRowid);
}

function addQuestionOption(questionId, optionText, sortOrder = 0) {
  const result = getDb()
    .prepare(
      `INSERT INTO QuestionOptions (QuestionID, OptionText, SortOrder)
       VALUES (?, ?, ?)`
    )
    .run(questionId, optionText, sortOrder);
  return Number(result.lastInsertRowid);
}

// Replaces the full set of options for a question in one transaction — the
// admin UI always saves the whole choice list at once rather than diffing
// individual add/remove/reorder operations, which is simpler and correct
// at the scale of a handful of choices per question.
function replaceOptionsForQuestion(questionId, optionTexts) {
  const db = getDb();
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM QuestionOptions WHERE QuestionID = ?').run(questionId);
    const insert = db.prepare(
      'INSERT INTO QuestionOptions (QuestionID, OptionText, SortOrder) VALUES (?, ?, ?)'
    );
    optionTexts.forEach((text, index) => {
      insert.run(questionId, text, index);
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function updateQuestion(questionId, { qname, qtext, qphoto = null, answerType, canBeSkipped }) {
  getDb()
    .prepare(
      `UPDATE Questions
       SET Qname = ?, Qtext = ?, Qphoto = ?, AnswerType = ?, CanBeSkipped = ?
       WHERE QuestionID = ?`
    )
    .run(qname, qtext, qphoto, answerType, canBeSkipped ? 1 : 0, questionId);
}

// Blocked by FK (ON DELETE RESTRICT) if the question is still attached to
// any form or has recorded answers — caller should handle that constraint
// failure rather than us silently cascading a delete through submission
// history.
function deleteQuestion(questionId) {
  getDb().prepare('DELETE FROM Questions WHERE QuestionID = ?').run(questionId);
}

module.exports = {
  listQuestions,
  getQuestion,
  getOptionsForQuestion,
  createQuestion,
  addQuestionOption,
  replaceOptionsForQuestion,
  updateQuestion,
  deleteQuestion,
};
