# RTR — Real-Time Reporting

A Windows desktop app that hosts a lightweight server on your local network
(LAN/intranet), so people on any device — phones, tablets, laptops — can
quickly fill out report forms without installing anything. Admins manage
forms, questions, and network access entirely from a native admin panel,
which is never exposed over the network.

## Why

Built for quickly collecting structured reports (e.g. shift checklists,
inspection forms, incident logs) from whoever's nearest a form on a factory
floor, office, or similar local-network setting — without standing up
accounts, cloud infrastructure, or a public-facing service.

## How it works

- **Admin panel**: a native window (Electron) for creating forms and
  questions, browsing/exporting submissions, and managing which devices are
  allowed to submit. It talks to the app's own backend over IPC only — it
  never opens a network socket, so it's unreachable from the LAN regardless
  of any other setting.
- **Form Page**: a plain HTML form served by an embedded web server, reachable
  by anyone on the same local network whose IP falls in the admin-configured
  whitelist. Works with JavaScript disabled.
- **Data**: everything is stored locally in SQLite — no external database,
  no cloud dependency.
- **Access control**: the server binds only to your machine's LAN-facing
  network adapter (never `0.0.0.0`), and every request is checked against an
  IP whitelist (single addresses or CIDR ranges) before being served.

See `PROJECT_SPEC.md` for the full architecture, data model, and the reasoning
behind these decisions.

## Requirements

- Windows 10/11
- [Node.js](https://nodejs.org/) 24+ (only needed for development — an
  installed build has everything bundled)

## Getting started (development)

```powershell
npm install
npm start
```

This launches the Electron app in development mode. The admin panel opens as
a native window; the Form Page is served on your LAN-facing IP, port `8080`
(printed to the console on startup).

On first run, a default IP whitelist entry is seeded automatically (your own
machine's LAN subnet), so you don't get locked out of your own Form Page
before finding the Settings screen. Add/remove entries any time from the
**IP Whitelist** tab.

### Verifying things work

Each major piece has its own self-test script, useful after making changes:

```powershell
npm run db:verify         # database schema + queries
npm run server:verify     # LAN server + IP whitelist middleware
npm run formpage:verify   # Form Page rendering + submission flow
npm run csv:verify        # Reports CSV export
npm run firstrun:verify   # first-run default whitelist seeding
npm run ui:verify         # admin panel UI (opens Electron)
```

`npm run db:seed` populates the local dev database with sample forms and
questions.

## Building an installer

```powershell
npm run build
```

Produces a Windows installer (`dist/RTR Setup <version>.exe`, via
`electron-builder` + NSIS) and an unpacked build (`dist/win-unpacked/`).

> **Note:** the NSIS packaging step downloads a code-signing helper archive
> that (on some machines) needs a Windows privilege to extract — either
> enable **Developer Mode** (Settings → Privacy & security → For developers)
> or run `npm run build` from an elevated (Administrator) terminal if it
> fails with a symbolic-link error.

Once installed, the app writes its database to `%APPDATA%\RTR\data\rtr.sqlite`
and requires a Windows Firewall inbound rule (private network profile,
default port `8080`) to be reachable from other devices — see
`PROJECT_SPEC.md`'s Architecture section for why, and how it's scoped.

## Limitations / open work

- No real photo upload yet — photo-type questions are accepted in the schema
  but the Form Page shows a "not supported yet" stub.
- Device identity is name + IP + MAC address (resolved via ARP, same
  network segment only) — deliberately **not** browser fingerprinting. See
  `CONTRIBUTING.md` for context if you want to work on this.
- Report/query building beyond the built-in Form Tracker and filterable
  Submissions browser is still open.

## License

[MIT](LICENSE)
