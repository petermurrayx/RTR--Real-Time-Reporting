-- RTR database schema. Applied idempotently (CREATE TABLE IF NOT EXISTS) on
-- every app start by src/db/index.js — there is no separate migration step
-- yet; schema changes just edit this file directly (fine for a pre-1.0
-- single-file SQLite db; revisit if the schema needs to evolve post-release).

CREATE TABLE IF NOT EXISTS Questions (
  QuestionID   INTEGER PRIMARY KEY AUTOINCREMENT,
  Qname        TEXT NOT NULL,
  Qtext        TEXT NOT NULL,
  Qphoto       TEXT,
  AnswerType   TEXT NOT NULL CHECK (AnswerType IN ('text', 'multiple_choice', 'photo')),
  CanBeSkipped INTEGER NOT NULL DEFAULT 0 CHECK (CanBeSkipped IN (0, 1))
);

-- Only populated for AnswerType = 'multiple_choice'.
CREATE TABLE IF NOT EXISTS QuestionOptions (
  OptionID   INTEGER PRIMARY KEY AUTOINCREMENT,
  QuestionID INTEGER NOT NULL REFERENCES Questions(QuestionID) ON DELETE CASCADE,
  OptionText TEXT NOT NULL,
  SortOrder  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_questionoptions_question ON QuestionOptions(QuestionID);

CREATE TABLE IF NOT EXISTS Forms (
  FormID          INTEGER PRIMARY KEY AUTOINCREMENT,
  Fname           TEXT NOT NULL,
  CreatedBy       TEXT,
  DateTimeCreated TEXT NOT NULL DEFAULT (datetime('now')),
  LastModified    TEXT NOT NULL DEFAULT (datetime('now')),
  IsActive        INTEGER NOT NULL DEFAULT 1 CHECK (IsActive IN (0, 1))
);

-- Reusable questions <-> forms. A question can belong to many forms.
CREATE TABLE IF NOT EXISTS FormQuestions (
  FormID     INTEGER NOT NULL REFERENCES Forms(FormID) ON DELETE CASCADE,
  QuestionID INTEGER NOT NULL REFERENCES Questions(QuestionID) ON DELETE RESTRICT,
  SortOrder  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (FormID, QuestionID)
);
CREATE INDEX IF NOT EXISTS idx_formquestions_form ON FormQuestions(FormID);

-- One row per person submitting a form. SubmitterName is the employee
-- submitting, not the form's creator (that's Forms.CreatedBy).
CREATE TABLE IF NOT EXISTS Submissions (
  SubmissionID  INTEGER PRIMARY KEY AUTOINCREMENT,
  FormID        INTEGER NOT NULL REFERENCES Forms(FormID) ON DELETE RESTRICT,
  SubmitterName TEXT NOT NULL,
  MACAddress    TEXT,    -- nullable: ARP lookup only resolves same-segment devices
  IPAddress     TEXT NOT NULL,
  StartedAt     TEXT NOT NULL DEFAULT (datetime('now')),
  CompletedAt   TEXT,
  IsComplete    INTEGER NOT NULL DEFAULT 0 CHECK (IsComplete IN (0, 1))
);
CREATE INDEX IF NOT EXISTS idx_submissions_form ON Submissions(FormID);

CREATE TABLE IF NOT EXISTS SubmissionAnswers (
  AnswerID        INTEGER PRIMARY KEY AUTOINCREMENT,
  SubmissionID    INTEGER NOT NULL REFERENCES Submissions(SubmissionID) ON DELETE CASCADE,
  QuestionID      INTEGER NOT NULL REFERENCES Questions(QuestionID) ON DELETE RESTRICT,
  AnswerText      TEXT,
  AnswerPhotoPath TEXT
);
CREATE INDEX IF NOT EXISTS idx_submissionanswers_submission ON SubmissionAnswers(SubmissionID);

CREATE TABLE IF NOT EXISTS IPWhitelist (
  ID          INTEGER PRIMARY KEY AUTOINCREMENT,
  CIDR        TEXT NOT NULL UNIQUE,
  Description TEXT,
  DateAdded   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Generic key/value app settings (company name, and whatever future
-- Settings-screen fields get added later) — one row per key, not a rigid
-- single-row table, so new settings don't need a schema change.
CREATE TABLE IF NOT EXISTS Settings (
  Key   TEXT PRIMARY KEY,
  Value TEXT
);
