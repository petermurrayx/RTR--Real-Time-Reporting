# Contributing to RTR

Thanks for taking a look. This is a small, focused tool, so the bar for
contributing is low — but a few things will save you time getting oriented.

## Before you start

Read `PROJECT_SPEC.md` first. It's a living architecture/decision doc, not
just a spec written up-front — it records *why* things are built the way
they are, including a couple of reversals (e.g. the original C#/WinForms
plan, later replaced with Electron). If you're about to change something
that seems like an odd choice, check there first; there's a decent chance
it was a deliberate tradeoff, not an oversight.

## Development setup

See `README.md`'s "Getting started" section. In short: `npm install`,
`npm start`, and the `npm run *:verify` self-test scripts to check your
changes didn't break anything.

## Ground rules

- **The admin panel must never become network-reachable.** It talks to the
  backend over Electron IPC only. If you're touching admin-panel code and
  find yourself reaching for `fetch`/`XMLHttpRequest`/a network call instead
  of an IPC handler, stop — that's a real architectural constraint, not a
  style preference (see `PROJECT_SPEC.md`'s Architecture section).
- **The Form Page must keep working with JavaScript disabled.** It's a
  plain server-rendered `<form>` with a standard browser POST, specifically
  so it works on old tablets/kiosks/whatever's nearest on a factory floor.
  Client-side validation is a nice-to-have; the server (`validateSubmission.js`)
  is the real check.
- **Never bind the server to `0.0.0.0`.** It should only ever bind to the
  actual LAN-facing NIC address (`src/server/networkInterfaces.js`), so it's
  physically unreachable from anywhere except this machine's local network,
  independent of the IP whitelist.

## Open areas that could use help

These are called out in `PROJECT_SPEC.md`'s "Open decisions / not yet
settled" section too, but worth flagging directly for anyone looking for a
place to start:

- **Real photo upload.** Photo-type questions exist in the schema and are
  accepted by the admin UI, but the Form Page currently renders a "not
  supported yet" stub and never requires an answer for them. Needs a
  storage location decision and multipart form handling.
- **MAC-based whitelist matching.** Submissions already resolve and record
  the submitter's MAC address (via ARP, same-segment only) for
  accountability. Extending the IP whitelist to optionally match on MAC
  instead of/alongside IP would give a stronger per-device guarantee than
  IP/CIDR alone (which can't survive DHCP reassignment or a spoofed
  source IP).
- **Device fingerprinting: deliberately not implemented.** Submitter
  identity is currently just entered name + IP + MAC — no browser
  fingerprinting (user agent, screen size, canvas/font probing, etc.). This
  was a conscious choice, not an oversight: fingerprinting can't be treated
  as a definitive identity signal, and baking it in would overstate what the
  app actually guarantees. If you want to add it, treat it as an
  explicitly-labeled *heuristic* layered on top of the existing MAC/IP
  tracking, not a replacement for it — and document the false-positive/
  false-negative tradeoffs you're accepting.
- **Fuller query/report builder.** Today's Reports tab covers a Form Tracker
  (per-form submitted/completed counts) and a filterable Submissions browser
  with CSV export. A more general report/query builder beyond that is open.

## Testing expectations

There's no separate test framework — each subsystem has a
plain-Node self-test script (`npm run db:verify`, `server:verify`,
`formpage:verify`, `csv:verify`, `firstrun:verify`, `ui:verify`). If you add
a feature, add or extend the relevant self-test rather than only checking it
manually. If you touch something shared (e.g. `src/db/index.js`), rerun all
of them — a couple of past bugs (see `PROJECT_SPEC.md`'s decision log) were
only caught by regression-checking the full set, not just the area that
changed.

## Commit style

Keep commits scoped to one logical change. Explain *why*, not just *what*,
in the commit message when the change isn't self-evident — this project's
docs lean heavily on recording reasoning, and commit history is part of
that.
