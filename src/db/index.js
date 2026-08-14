// Opens (creating on first run) the app's SQLite database and applies the
// schema. Uses Node's built-in `node:sqlite` module — synchronous API,
// no native compilation step required (see PROJECT_SPEC.md). A single
// connection is reused for the process lifetime.

const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

// In a packaged build, __dirname resolves inside app.asar, which is
// read-only — a data dir computed relative to it would fail on first
// fs.mkdirSync. Electron's userData path (e.g.
// %APPDATA%\RTR) is the correct writable location for a real install.
// Dev runs and the plain-`node` self-test/seed scripts keep using the
// project-root data/ dir as before — `require('electron')` from outside
// Electron's main process resolves to a string (the electron binary path),
// not the API object, so `electron.app` is undefined and this falls through
// safely without needing a try/catch around the require itself.
function resolveDataDir() {
  const electron = require('electron');
  if (electron && electron.app && electron.app.isPackaged) {
    return path.join(electron.app.getPath('userData'), 'data');
  }
  return path.join(__dirname, '..', '..', 'data');
}

const DATA_DIR = resolveDataDir();
const DB_PATH = path.join(DATA_DIR, 'rtr.sqlite');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

let db = null;

function getDb() {
  if (db) return db;

  fs.mkdirSync(DATA_DIR, { recursive: true });

  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));

  return db;
}

function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}

module.exports = { getDb, closeDb, DB_PATH };
