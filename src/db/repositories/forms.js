// Thin CRUD helpers for Forms + the FormQuestions reuse join table.

const { getDb } = require('..');

function listForms({ activeOnly = false } = {}) {
  const sql = activeOnly
    ? 'SELECT * FROM Forms WHERE IsActive = 1 ORDER BY Fname'
    : 'SELECT * FROM Forms ORDER BY Fname';
  return getDb().prepare(sql).all();
}

function getForm(formId) {
  return getDb().prepare('SELECT * FROM Forms WHERE FormID = ?').get(formId);
}

// Questions attached to a form, in display order, joined with the question
// itself so the caller doesn't need a second round trip per question.
function getQuestionsForForm(formId) {
  return getDb()
    .prepare(
      `SELECT q.*, fq.SortOrder
       FROM FormQuestions fq
       JOIN Questions q ON q.QuestionID = fq.QuestionID
       WHERE fq.FormID = ?
       ORDER BY fq.SortOrder`
    )
    .all(formId);
}

function createForm({ fname, createdBy = null }) {
  const result = getDb()
    .prepare(
      `INSERT INTO Forms (Fname, CreatedBy, DateTimeCreated, LastModified, IsActive)
       VALUES (?, ?, datetime('now'), datetime('now'), 1)`
    )
    .run(fname, createdBy);
  return Number(result.lastInsertRowid);
}

// Replaces the full set + order of questions on a form in one transaction —
// this is how the "pick previously created questions or add new ones" form
// builder saves. questionIds is the desired list of QuestionIDs in order.
function setFormQuestions(formId, questionIds) {
  const db = getDb();
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM FormQuestions WHERE FormID = ?').run(formId);
    const insert = db.prepare(
      'INSERT INTO FormQuestions (FormID, QuestionID, SortOrder) VALUES (?, ?, ?)'
    );
    questionIds.forEach((questionId, index) => {
      insert.run(formId, questionId, index);
    });
    db.prepare("UPDATE Forms SET LastModified = datetime('now') WHERE FormID = ?").run(formId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function setFormActive(formId, isActive) {
  getDb()
    .prepare("UPDATE Forms SET IsActive = ?, LastModified = datetime('now') WHERE FormID = ?")
    .run(isActive ? 1 : 0, formId);
}

function renameForm(formId, fname) {
  getDb()
    .prepare("UPDATE Forms SET Fname = ?, LastModified = datetime('now') WHERE FormID = ?")
    .run(fname, formId);
}

// Blocked by FK (ON DELETE RESTRICT on Submissions.FormID) once the form has
// any submissions — deactivate via setFormActive instead of deleting once
// it's been used.
function deleteForm(formId) {
  getDb().prepare('DELETE FROM Forms WHERE FormID = ?').run(formId);
}

module.exports = {
  listForms,
  getForm,
  getQuestionsForForm,
  createForm,
  setFormQuestions,
  setFormActive,
  renameForm,
  deleteForm,
};
