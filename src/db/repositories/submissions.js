// Thin CRUD/query helpers for Submissions + SubmissionAnswers, plus the
// derived Form Tracker counts (submitted/completed per form — computed on
// read rather than stored, see PROJECT_SPEC.md).

const { getDb } = require('..');

function createSubmission({ formId, submitterName, macAddress = null, ipAddress }) {
  const result = getDb()
    .prepare(
      `INSERT INTO Submissions (FormID, SubmitterName, MACAddress, IPAddress, StartedAt, IsComplete)
       VALUES (?, ?, ?, ?, datetime('now'), 0)`
    )
    .run(formId, submitterName, macAddress, ipAddress);
  return Number(result.lastInsertRowid);
}

function addAnswer({ submissionId, questionId, answerText = null, answerPhotoPath = null }) {
  getDb()
    .prepare(
      `INSERT INTO SubmissionAnswers (SubmissionID, QuestionID, AnswerText, AnswerPhotoPath)
       VALUES (?, ?, ?, ?)`
    )
    .run(submissionId, questionId, answerText, answerPhotoPath);
}

function completeSubmission(submissionId) {
  getDb()
    .prepare(
      `UPDATE Submissions SET IsComplete = 1, CompletedAt = datetime('now')
       WHERE SubmissionID = ?`
    )
    .run(submissionId);
}

// Records a complete, single-page submission in one transaction: the
// Submission row (already marked complete — the Form Page is a one-shot
// submit, not a multi-step save-as-you-go flow) plus every answer.
// `answers` is [{ questionId, answerText }]; photo-type questions are
// filtered out by the caller before this is called (see
// PROJECT_SPEC.md — photo capture isn't implemented yet).
function recordSubmission({ formId, submitterName, macAddress = null, ipAddress, answers }) {
  const db = getDb();
  db.exec('BEGIN');
  try {
    const result = db
      .prepare(
        `INSERT INTO Submissions (FormID, SubmitterName, MACAddress, IPAddress, StartedAt, CompletedAt, IsComplete)
         VALUES (?, ?, ?, ?, datetime('now'), datetime('now'), 1)`
      )
      .run(formId, submitterName, macAddress, ipAddress);
    const submissionId = Number(result.lastInsertRowid);

    const insertAnswer = db.prepare(
      `INSERT INTO SubmissionAnswers (SubmissionID, QuestionID, AnswerText, AnswerPhotoPath)
       VALUES (?, ?, ?, NULL)`
    );
    answers.forEach(({ questionId, answerText }) => {
      insertAnswer.run(submissionId, questionId, answerText);
    });

    db.exec('COMMIT');
    return submissionId;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function listSubmissionsForForm(formId) {
  return getDb()
    .prepare('SELECT * FROM Submissions WHERE FormID = ? ORDER BY StartedAt DESC')
    .all(formId);
}

function getAnswersForSubmission(submissionId) {
  return getDb()
    .prepare(
      `SELECT sa.*, q.Qname, q.Qtext
       FROM SubmissionAnswers sa
       JOIN Questions q ON q.QuestionID = sa.QuestionID
       WHERE sa.SubmissionID = ?`
    )
    .all(submissionId);
}

// Powers the admin Submissions browser/query screen. All filters are
// optional and combine with AND. dateFrom/dateTo are "YYYY-MM-DD" —
// dateTo is treated as inclusive of the whole day by appending the day's
// last second, since StartedAt is a full datetime.
function querySubmissions({ formId = null, dateFrom = null, dateTo = null, submitterName = null } = {}) {
  const conditions = [];
  const params = [];

  if (formId) {
    conditions.push('s.FormID = ?');
    params.push(formId);
  }
  if (dateFrom) {
    conditions.push('s.StartedAt >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    conditions.push('s.StartedAt <= ?');
    params.push(`${dateTo} 23:59:59`);
  }
  if (submitterName) {
    conditions.push('s.SubmitterName LIKE ?');
    params.push(`%${submitterName}%`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return getDb()
    .prepare(
      `SELECT s.*, f.Fname
       FROM Submissions s
       JOIN Forms f ON f.FormID = s.FormID
       ${whereClause}
       ORDER BY s.StartedAt DESC`
    )
    .all(...params);
}

// One row per form: submitted count (all rows) vs completed count
// (IsComplete = 1). This is the "Form Tracker" from the spec.
function getFormTracker() {
  return getDb()
    .prepare(
      `SELECT f.FormID, f.Fname,
              COUNT(s.SubmissionID) AS SubmittedCount,
              SUM(CASE WHEN s.IsComplete = 1 THEN 1 ELSE 0 END) AS CompletedCount
       FROM Forms f
       LEFT JOIN Submissions s ON s.FormID = f.FormID
       GROUP BY f.FormID
       ORDER BY f.Fname`
    )
    .all();
}

module.exports = {
  createSubmission,
  addAnswer,
  completeSubmission,
  recordSubmission,
  listSubmissionsForForm,
  querySubmissions,
  getAnswersForSubmission,
  getFormTracker,
};
