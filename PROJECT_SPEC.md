# RTR — Real-Time Reporting

Windows application that hosts a local server on the company intranet. Employees
submit report forms quickly from any device on the network; admins manage forms,
questions, and the IP whitelist, and run queries/reports over submissions.

This document is a living spec — updated as design decisions are made.

## Architecture

- **Admin panel** lives entirely inside the native Windows desktop app. It is
  never exposed over HTTP/the network. Access control is physical/OS-session
  security only (lock your PC), matching the project's no-accounts design.
- **Form Page + submission API** are the only things served over the intranet,
  via an embedded web server running in the same process as the desktop app.
- The server binds only to the LAN-facing NIC (not `0.0.0.0`), and every
  request is checked against the IP whitelist before being served.
- **A Windows Firewall inbound rule is required, not just a nice-to-have
  second layer.** Discovered this the hard way: the server works fine when
  tested from the same machine (loopback-style traffic isn't filtered the
  same way), but Windows silently blocks genuine inbound connections from
  other devices unless a rule explicitly allows the port. Added one scoped
  to the **Private** network profile only (`New-NetFirewallRule -Direction
  Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Private`) —
  deliberately not Public/Domain, so the port doesn't open if this machine
  is ever on an untrusted network. A packaged installer should set this up
  automatically (e.g. via the installer script or a first-run check),
  otherwise every fresh install will hit this same silent failure.

## Tech stack

*(Superseded 2026-08-11: originally planned as C#/WinForms/ASP.NET
Core/Dapper — see decision log. Switched to Electron/Node so the whole app
is one language the maintainers actually know, and because the Admin panel's
"never network-reachable" requirement is satisfied even more directly via
Electron IPC than via a native GUI framework.)*

- **Electron**, packaged with `electron-builder` into a single installable
  Windows `.exe` — this is the "freeze web code into a desktop app" step.
- **Admin panel**: Electron renderer windows (HTML/CSS/JS) talking to the
  main process over **IPC only** — never opens a network socket, so it's
  physically unreachable from the LAN regardless of the IP whitelist.
- **Form Page + submission API**: an **Express** server run inside the
  Electron main process, bound only to the LAN-facing NIC. IP whitelist
  enforced as Express middleware.
- **`node:sqlite`** (Node's built-in SQLite module, `DatabaseSync`) for all DB
  access — synchronous, thin wrapper close to raw SQL, zero native
  dependencies. Confirmed working in both plain Node (v24.18) and inside
  Electron's bundled Node (Electron 43 → Node 24.18) with no compilation
  step. Originally planned `better-sqlite3`, but that requires a native
  C++ build (Python + a C/C++ toolchain) which isn't available on this dev
  machine and shouldn't be a prerequisite for other contributors either —
  `node:sqlite` gives the same synchronous, close-to-raw-SQL API for free.
- **`express-rate-limit`** on the submission endpoint to prevent abuse — a
  few lines of middleware config, no custom rate-limiter code.
- MAC address resolution: shell out to `arp -a` (Windows) from Node and
  parse the result for the request's source IP. Same constraint as before —
  only resolves for devices on the same network segment as the server.

## Data model (SQLite)

| Table | Fields |
|---|---|
| **Questions** | QuestionID, Qname, Qtext, Qphoto (optional), AnswerType (text / multiple_choice / photo), CanBeSkipped (bool) |
| **QuestionOptions** | OptionID, QuestionID, OptionText, SortOrder *(only populated when AnswerType = multiple_choice)* |
| **Forms** | FormID, Fname, CreatedBy, DateTimeCreated, LastModified, IsActive |
| **FormQuestions** *(join table — questions are reusable across forms)* | FormID, QuestionID, SortOrder |
| **Submissions** | SubmissionID, FormID, SubmitterName, MACAddress (nullable, ARP-resolved), IPAddress, StartedAt, CompletedAt, IsComplete |
| **SubmissionAnswers** | AnswerID, SubmissionID, QuestionID, AnswerText / AnswerPhotoPath |
| **IPWhitelist** | ID, CIDR/IP, Description, DateAdded |

Notes:
- Form submission/completion counts ("Form Tracker") are derived via
  `COUNT()` queries over `Submissions` grouped by `FormID` — not a separately
  maintained table, since it's cheap at intranet scale.
- `MACAddress` is resolved server-side from the OS ARP cache
  (`GetIpNetTable`) for the request's source IP. This only works when the
  submitting device is on the same network segment (VLAN/subnet) as the
  server — it will be `null` for devices on other segments. `IPAddress` is
  logged per-submission as a fallback.
- Deliberately **not** attempting device fingerprinting (user agent, screen
  size, etc.) for identity/fraud purposes — it can't be treated as
  definitive, and this is an open-source project, so that's left as
  something a future contributor could add rather than something claimed to
  work today.

## Admin UI structure

- Three tabs: **Forms**, **Reports**, **IP Whitelist**. No standalone
  Questions tab — question CRUD (create/edit/delete) happens entirely
  inside the Forms screen, since a question only matters in the context of
  the form(s) it's used on.
- Forms tab: empty state ("No forms yet" + Create Form button) when there
  are none; otherwise the table, with Edit/Activate/Deactivate/Delete per
  row.
- Creating a form is a guided wizard: step 1 asks for the form name; step 2
  repeats "Question N" — pick a previously created question (with inline
  Edit/Delete on each) or create a new one via a shared field-set component
  (`questionEditor.js`), with reordering before saving. Editing an existing
  form reopens the same wizard, skipping straight to the questions step.
- Reports tab: Form Tracker (submitted/completed counts per form) plus a
  filterable Submissions browser (by form, date range, submitter name
  substring) with a per-submission answers view and CSV export (via a
  native Save dialog, main-process side). A fuller query/report builder
  beyond this is still open work.

## Form Page (submitter-facing)

- Plain server-rendered HTML `<form>`, standard browser POST
  (`application/x-www-form-urlencoded`), not a JSON/fetch API — works even
  with JS disabled, which matters since this could be filled out on
  whatever device is nearest (older tablets, kiosks) on a factory-floor-type
  intranet. Native HTML5 `required` (from `!CanBeSkipped`) handles most
  validation for free; the server re-checks everything regardless
  (`validateSubmission.js`) since client-side is trivially bypassable.
- One-shot submission: the whole form is submitted in a single POST and
  immediately marked complete (`IsComplete = 1`) — no multi-step
  save-as-you-go flow. Simpler, and matches "quickly submit."
- POST-redirect-GET on success (303 to a thank-you page) so refreshing
  the confirmation page can't resubmit the form.
- **Photo-type questions have no real upload path yet.** The Form Page
  renders a "not supported yet, this question will be skipped" stub, and
  `validateSubmission.js` never requires an answer for a photo question
  regardless of its `CanBeSkipped` flag — otherwise a required photo
  question would be permanently unsatisfiable. Real file upload (storage
  location, multipart handling) is still open work.

## IP whitelist granularity (resolved through real use, 2026-08-11)

Started with `/32` (single-IP) entries per device, which surfaced two real
problems once tested from an actual phone on the network:
- **DHCP reassignment**: a `/32` entry is only as trustworthy as the
  assumption that IP stays with that device. Routers hand out IPs
  dynamically, so a stale `/32` entry can silently start matching a
  *different* device later.
- **Spoofing**: nothing authenticates that a device claiming an IP is
  actually the one it was assigned to.

CIDR-range entries (already supported, e.g. `192.168.1.0/24`) sidestep
this rather than fix it: instead of trusting one specific IP, you trust the
whole local subnet, which matches the project's original "network access
is the primary barrier" intent. **Practical default: whitelist the home/
office subnet as a range; use narrower `/32` entries only when tighter
per-device control is specifically wanted**, understanding they carry the
DHCP-reassignment risk above. Admins can always add/remove/layer entries
later — nothing here is a one-time lock-in.
For a real fix to the per-device guarantee (not just a wider net), the
options are DHCP reservations at the router (ties a MAC to a fixed IP,
outside this app's control) or extending the whitelist to match on
`MACAddress` instead of/alongside IP (the app already resolves MAC via ARP
for submission accountability — extending that to access control is
straightforward future work, not yet built).

## Open decisions / not yet settled

- Query/Report builder UI details beyond the Form Tracker (what else admins
  can build, export formats).
- MAC-based whitelist matching, as a stronger alternative to IP/CIDR (see
  above).
- Real photo upload handling/storage (see "Form Page" above for the interim
  stub behavior).

## Decision log

- Admin panel: native app only, not web-accessible (confirmed).
- Questions: single table + `AnswerType` discriminator, not separate tables
  per type (confirmed).
- Device tracking: MAC address + submitter name only, no fingerprinting;
  rate limiting added at the API layer instead (confirmed).
- Desktop UI: WinForms over WPF, for review readability (confirmed, then
  **superseded** — see below).
- Development machine: build on Windows (required for testing regardless of
  stack — ARP-based MAC lookup and LAN NIC binding both need a real Windows
  network stack to test against; a MacBook can't validate either).
- **2026-08-11: switched from C#/WinForms/ASP.NET Core/Dapper to
  Electron/Node/Express/better-sqlite3.** User's background is web dev, not
  Windows desktop dev; Electron lets the entire app — admin UI, server,
  submission API — be written in one familiar language, packaged into a
  desktop `.exe` via `electron-builder`. Admin-panel network isolation is
  achieved via Electron IPC (renderer↔main only, no socket) rather than a
  native GUI framework, which is a stronger guarantee than the original
  plan's "just don't expose it" WinForms approach. Tradeoff accepted:
  Electron installs are large (~150-200MB, bundled Chromium+Node) — fine for
  an internal LAN tool on normal office PCs.
- **2026-08-11: removed the standalone Questions tab after reviewing the
  running Phase 4 build.** Question CRUD now lives entirely inside the Forms
  screen (a form-creation wizard with inline "pick existing or create new"
  per question), and the freed-up nav slot became the Reports tab instead.
  See "Admin UI structure" above.
- **2026-08-14: SQLite data dir moved to `app.getPath('userData')` for
  packaged builds.** The original path (relative to `__dirname` in
  `src/db/index.js`) resolves inside the read-only `app.asar` once
  packaged — fine in dev, broken on a real install. Only switches for
  `app.isPackaged`; dev runs and the `node`-invoked self-test/seed scripts
  keep using the project-root `data/` dir unchanged. Also gave the app a
  root-level `package.json` `productName` ("RTR") separate from the nested
  `build.productName` electron-builder already had — Electron's own
  `app.getName()` (which `userData` is derived from) only reads the
  former, so without it the installed app's `userData` folder was silently
  named after the npm package instead of matching the installer/exe name.
  Both caught by actually launching the packaged `.exe`, not by reading the
  code. See `CHECKLIST.md` Phase 7 for the electron-builder config details.
