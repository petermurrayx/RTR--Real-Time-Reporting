# RTR — Build Checklist

Phased breakdown. Check items off as they're completed. See `PROJECT_SPEC.md`
for the design rationale behind each item.

## Phase 1 — Project scaffolding ✅ done
- [x] `package.json` + folder structure (`src/main`, `src/renderer`,
      `src/server`, `src/db`)
- [x] Install core deps: `electron` (latest, v43 — needed for `node:sqlite`
      support, see below), `electron-builder`, `express`,
      `express-rate-limit`
- [x] Minimal Electron main process that opens a blank admin window
      (verified: window titled "RTR Admin" boots successfully)
- [x] `.gitignore` (node_modules, build output, local SQLite db file)
- [x] npm scripts: `start` (run app in dev), `build` (electron-builder)
- Note: swapped `better-sqlite3` → Node's built-in `node:sqlite` (needs
  Electron ≥ v38-ish, bundling Node ≥ 22.5; using latest v43/Node 24.18).
  Avoids requiring a Python + C++ build toolchain, which isn't installed on
  this machine and shouldn't be a prerequisite for other contributors. See
  `PROJECT_SPEC.md` tech stack section.

## Phase 2 — Database layer ✅ done
- [x] SQLite schema init script (`src/db/schema.sql`): Questions,
      QuestionOptions, Forms, FormQuestions, Submissions, SubmissionAnswers,
      IPWhitelist — foreign keys enforced (`PRAGMA foreign_keys = ON`)
- [x] DB module wrapping `node:sqlite` (`src/db/index.js`) — opens/creates
      `data/rtr.sqlite` on first run, applies schema idempotently
- [x] Basic query helper functions per table (`src/db/repositories/`:
      questions, forms, submissions, ipWhitelist) — thin, one prepared
      statement per function, close to raw SQL
- [x] Self-test script (`npm run db:verify`) exercising the full flow:
      create reusable questions (text + multiple-choice with options),
      build a form from them, submit + answer it, confirm Form Tracker
      counts, confirm FK constraints actually block deleting an in-use
      question — all verified passing

## Phase 3 — Embedded LAN server skeleton ✅ done
- [x] Express server started from the Electron main process
      (`src/server/index.js`, wired in `src/main/main.js`), bound to the
      LAN-facing NIC only via `src/server/networkInterfaces.js` (never
      `0.0.0.0`) — verified live at `http://192.168.1.56:8080/health` while
      the real app was running
- [x] IP whitelist middleware (`src/server/ipWhitelist.js` +
      `src/server/cidr.js`) — deny by default, verified 403 with an empty
      whitelist and 501 (placeholder handler) once whitelisted
- [x] `express-rate-limit` (`src/server/rateLimiter.js`) applied to
      `POST /api/submissions` — verified it trips to 429 after the
      20/min limit
- [x] MAC resolution utility (`src/server/macLookup.js`), shells out to
      `arp -a` and parses the result — verified against a real entry in
      this machine's own arp table, and verified it fails soft to `null`
      for an unresolvable IP rather than throwing
- [x] Health-check route (`GET /health`) — deliberately placed before the
      whitelist middleware so connectivity can be diagnosed separately from
      whitelist status
- [x] `npm run server:verify` — end-to-end self-test covering all of the
      above over real HTTP requests

Note: `POST /api/submissions` currently returns `501 Not Implemented` — it's
wired through the full middleware chain (whitelist → rate limit) but the
real handler (writing Submissions/SubmissionAnswers, capturing MAC) is
Phase 5.

## Phase 4 — Admin shell (Electron IPC, no network exposure) ✅ done
- [x] IP Whitelist management screen (`screens/whitelist.js`) — add/remove/
      list CIDR or IP entries, with client-side format validation before
      the IPC call
- [x] Questions CRUD screen (`screens/questions.js`) — create/edit/delete,
      per-AnswerType fields, Choices editor for multiple_choice (saved via
      the new `replaceOptionsForQuestion` repository function)
- [x] Forms builder screen (`screens/forms.js`) — create/edit form, pick
      previously created questions from an Available/Selected two-pane
      picker with reordering, set active/inactive; creating a brand-new
      question happens on the Questions tab rather than duplicating that
      form inline
- [x] All admin screens wired via IPC only (`src/main/preload.js` +
      `src/main/ipcHandlers.js`) — `contextIsolation: true`,
      `nodeIntegration: false`; no HTTP routes exist for any admin
      operation
- [x] `npm run ui:verify` — drives the real admin window (not a mock) via
      `executeJavaScript`: creates a text question, creates a
      multiple-choice question and confirms its options persisted
      correctly, confirms the edit path loads existing values, builds a
      form from both reusable questions including exercising the reorder
      control, and confirms the IP whitelist form both rejects a malformed
      entry and accepts a valid one — all verified passing
- [x] Manually confirmed `npm start` boots the real window with all three
      tabs functional

Bug caught and fixed along the way: the first version of the UI test
assumed table rows appear in creation order; `Questions` is actually
listed alphabetically by `Qname`, so the test was fixed to select rows by
name instead of index (an easy real-world mistake for a future contributor
to make too, worth remembering when adding new screens/tests).

### Post-review rework (same day, after visually checking the running app)
Standalone Questions tab removed; question CRUD now lives entirely inside
the Forms screen:
- [x] Forms empty state: centered "No forms yet" message + Create Form
      button, instead of the builder always being visible
- [x] Create Form wizard (`screens/forms.js`): step 1 asks for the form
      name; step 2 repeats "Question N" — pick a previously created
      question, or create one inline via the new shared
      `screens/questionEditor.js` component (extracted from the old
      Questions screen so both create and edit reuse the same fields)
- [x] Edit on an existing form reopens the same wizard, skipping straight
      to the questions step (with the name field still editable there)
- [x] Full question CRUD reachable from the wizard's "existing questions"
      list: Add to form, Edit in place, Delete — not just create
- [x] Questions nav tab removed; replaced with **Reports**
      (`screens/reports.js`), showing the Form Tracker (submitted/completed
      counts per form) via a new `reports:getFormTracker` IPC channel —
      counts are 0 for everything until Phase 5 exists
- [x] `npm run ui:verify` rewritten end-to-end for the new flow: empty
      state, wizard name→questions steps, inline question creation
      (text + multiple-choice with options and reorder), edit reopening
      pre-populated, in-wizard question edit/re-add, Reports tracker
      values, Whitelist regression check — all verified passing
- [x] Manually re-confirmed `npm start` boots correctly with the reworked
      screens

Test bug caught and fixed here too: the reorder assertion initially
compared full row labels including their position prefix ("1. ", "2. "),
which itself changes after a swap — fixed to strip the prefix before
comparing, so the test checks question identity/order rather than stale
position text.

## Phase 5 — Form Page (submitter-facing) ✅ done
- [x] `GET /` — lists active forms (`forms.listForms({ activeOnly: true })`)
- [x] `GET /forms/:formId` — renders the form's questions by AnswerType
      (text → textarea, multiple_choice → radios from QuestionOptions,
      photo → "not supported yet" stub), `required` set per
      `!CanBeSkipped`; 404s cleanly for a missing/inactive form
- [x] `POST /api/submissions` — real handler (replacing the Phase 3
      `501` placeholder): validates server-side
      (`validateSubmission.js`), records via the new one-shot
      `submissions.recordSubmission` (Submission + all SubmissionAnswers in
      one transaction, `IsComplete = 1` immediately), captures MAC (via
      the Phase 3 ARP lookup) + IP, then 303-redirects to a thank-you page
      (POST-redirect-GET, so a refresh can't resubmit). Validation failures
      re-render the form with entered answers preserved and an error
      banner, status 400.
- [x] Client-side JS (`public/formpage.js`) — disables the submit button on
      submit to prevent double-submission; deliberately minimal, since the
      form is a plain HTML `<form>` that works fully without JS (native
      HTML5 `required` handles most validation for free; server-side is
      the real source of truth)
- [x] `npm run formpage:verify` — end-to-end over real HTTP: seeds a form
      covering all three answer types, checks the list page and rendered
      form HTML, confirms a submission missing a required answer is
      rejected (400, nothing recorded), confirms a valid submission is
      recorded correctly (right submitter name, IsComplete, IP, and that
      the photo question is correctly excluded from stored answers), and
      confirms a nonexistent form 404s — all verified passing
- [x] Regression-checked Phases 2–4's self-tests after this change — all
      still pass (Phase 3's server test needed one assertion update: it
      had asserted the old `501` placeholder status, now correctly updated
      to reflect the real handler existing)
- [x] Sample data: `npm run db:seed` (`src/db/seed.js`) — 7 questions, 3
      forms (End of Shift Report, Incident Report, Facility Inspection),
      deliberately reusing the "Equipment OK" question across two forms
      and including a skippable photo question to demonstrate the stub.
      Seeded into the real `data/rtr.sqlite`, and manually confirmed live
      against the real running server (list page, rendered form HTML, and
      static asset serving all checked over actual HTTP).

Known, deliberate limitation carried from the design phase: photo-type
questions have no real upload path yet — see PROJECT_SPEC.md.

## Phase 6 — Reporting & Form Tracker ✅ done
- [x] Submissions browser/query screen for admins (Reports tab) — filter by
      form, date range (`dateFrom`/`dateTo`, inclusive), and submitter name
      (substring match), via the new `submissions.querySubmissions`
      repository function
- [x] Form Tracker view — submitted/completed counts per form, derived via
      `COUNT()` queries (not a stored table) — already existed since
      Phase 4/5, kept as-is
- [x] Per-submission answers view (modal), reusing `getAnswersForSubmission`
- [x] Basic CSV export of the filtered query results (`src/main/csv.js`,
      hand-written RFC-4180-ish escaping, no dependency) via a native
      Save dialog in the main process
- [x] `npm run csv:verify` — pure unit test of the CSV writer (escaping
      commas/quotes/newlines, null handling, empty result set)
- [x] Extended `npm run db:verify` to cover `querySubmissions` filter
      combinations (by form, by submitter, combined, and date-range
      boundaries)
- [x] Extended `npm run ui:verify` to cover the submissions browser,
      filtering down to zero/back to all, and the answers modal —
      deliberately does **not** click "Export CSV" itself, since that opens
      a native OS dialog no automated test can drive; the logic feeding it
      is covered by the two tests above instead
- [x] Manually confirmed: real submission via HTTP showed up correctly in
      the Reports tab (tracker + browser + answers modal), and Export CSV
      itself was tried and confirmed working

Also resolved along the way (not originally scoped for this phase, but hit
while testing phone access to the Form Page): a required Windows Firewall
inbound rule, and the IP whitelist granularity tradeoff (`/32` vs.
subnet-wide CIDR) — see `PROJECT_SPEC.md`.

## Phase 7 — Packaging & first run
- [x] Fixed a packaging bug found while working on this phase: the SQLite
      data dir was computed relative to `__dirname` in `src/db/index.js`,
      which resolves *inside* `app.asar` once packaged — read-only, so
      `fs.mkdirSync` would fail on first run of a real install. Now uses
      `app.getPath('userData')` when `app.isPackaged` is true; dev runs and
      the plain-`node` self-test/seed scripts are unaffected (still use the
      project-root `data/` dir, since `require('electron')` outside
      Electron's main process resolves to a string, not the API object).
      Verified against the real packaged `.exe` (see below), not just
      reasoned about.
- [x] `electron-builder` config producing a single installable `.exe`
      (`package.json`'s `build` section): explicit `files` allowlist
      (excludes the `*Selftest.js`/`seed.js` dev scripts from the shipped
      app), `nsis` target with a changeable install directory and
      Desktop/Start Menu shortcuts, `publish: null` (no auto-update
      infrastructure — out of scope). Also added a root-level
      `"productName": "RTR"` — Electron's `app.getName()` (used for the
      `userData` path) reads that field, not the nested `build.productName`
      electron-builder uses for the installer/exe name; without it the two
      disagreed and `userData` ended up named after the npm package
      (`rtr-real-time-reporting`) instead of `RTR`. Caught by actually
      launching the packaged exe and checking where it wrote its database,
      not by inspection.
      - `npm run build` was run on the dev machine and correctly produces
        `dist/win-unpacked/RTR.exe` (asar-packaged, verified it starts and
        creates `%APPDATA%\RTR\data\rtr.sqlite`). The final NSIS
        installer-wrapping step initially failed on this machine —
        electron-builder downloads a bundled `winCodeSign` tool archive
        (used for macOS signing, pulled in regardless of target platform)
        containing symlinks, and extracting those needs a Windows privilege
        (Developer Mode, or an elevated shell) the dev session didn't have
        at the time. Not a bug in this project's config — an environment
        requirement. **Resolved 2026-08-14:** re-ran `npm run build` from
        an elevated (Administrator) PowerShell terminal, which produced the
        real installer at `dist/RTR Setup 0.1.0.exe` (~98 MB, plus its
        `.blockmap`). Phase 7 packaging is now fully done pending only the
        manual second-device LAN test below.
- [x] First-run flow (`src/main/firstRun.js`, called from `main.js` at
      startup): SQLite db + schema creation on missing was already handled
      by `src/db/index.js`; added `ensureDefaultWhitelistEntry()`, which
      seeds one default IPWhitelist entry (the admin machine's own LAN
      subnet as a `/24`, via the existing `networkInterfaces.pickBindAddress`)
      whenever the whitelist is empty — otherwise a fresh install 403s
      everyone, including the admin's own phone, until someone finds the
      Settings screen. Idempotent (safe to call every launch, not just the
      first) and never overrides an admin's own whitelist entries.
      Deliberately **not** run inside `getDb()` itself — that's shared by
      the `db:verify`/`db:seed` scripts, whose assertions depend on an
      empty-until-explicitly-populated whitelist.
- [x] `npm run firstrun:verify` (`src/main/firstRunSelftest.js`) — seeding,
      idempotency (second call doesn't double-add), and non-clobbering of
      an admin-configured entry, all verified passing. Regression-checked
      `db:verify`, `server:verify`, `formpage:verify`, `csv:verify` after
      the `src/db/index.js` path change — all still pass.
- [x] Manual test: submit a form from a second device on the same LAN
      segment, confirm MAC capture and whitelist enforcement both work —
      done 2026-08-14 from an iPhone on the same network against the
      installed build (`RTR Setup 0.1.0.exe`). Created a form, submitted it
      from the phone, confirmed the submission shows up cleanly under
      Reports. Default `/24` whitelist entry let the phone through with no
      manual whitelist edit needed.

## Phase 8 — Polish & open-source readiness
- [x] README (what this is, setup, how to run/build) — `README.md` added:
      overview, architecture summary, dev setup (`npm install`/`npm start`),
      the `*:verify` self-test scripts, `npm run build` + the elevated-
      terminal/Developer Mode NSIS caveat, and known limitations.
- [x] CONTRIBUTING notes — `CONTRIBUTING.md` added, explicitly flags the
      fingerprinting limitation (deliberately not implemented, why, and how
      to approach it if someone wants to add it) plus MAC-based whitelist
      matching and photo upload as other open areas, per `PROJECT_SPEC.md`.
- [x] LICENSE — MIT chosen (no prior preference recorded; standard default
      for a small open-source tool, easy to swap later). Added `LICENSE`,
      updated `package.json`'s `"license"` field from `"UNLICENSED"` to
      `"MIT"`.
- [ ] `git init` + first commit — still blocked, git isn't installed on this
      machine yet.
