# DevNotes Frontend (`React 19` + `Vite 8` + `Tailwind CSS 4`)

Single-page Console UI for **DevNotes**, built with pure React `19.3`, Vite `8.4`, Tailwind CSS `4.3`, and React Router `7`.

## Design & Security Contract

- **Visual System ([`DESIGN.md`](../DESIGN.md)):** Flat graphite hairline surfaces (`#111214`, `#191B1E`, `#0B0C0E`), `4px` radius, warm amber `#E6A832` single primary CTA per screen, cool instrument blue `#6FA8E8` active indicators, `Hanken Grotesk` UI copy, and `JetBrains Mono` (`tabular-nums slashed-zero`) reserved strictly for measured readings, timestamps, digests, paths, and logs.
- **Zero Hardcoded Credentials:** `/login` renders neutral empty inputs and fetches non-secret infrastructure metadata from `GET /api/auth/meta`. Topbar operator chip renders the active username dynamically from `GET /api/auth/me`.
- **XSS-Safe Markdown Preview:** [`src/lib/markdown.ts`](src/lib/markdown.ts) renders GFM via `marked` and sanitizes output with `DOMPurify`.
- **Responsive Breakpoints:** Desktop (`>=1024px`), Tablet (`768px–1023px`), and Mobile (`<768px` sticky topbar + 5-tab fixed bottom navigation with `>=44px` touch targets).

## Routes & UX Features

| Path | Auth | Purpose |
|---|---|---|
| `/login` | Public | Neutral operator sign-in and platform spec summary |
| `/` | Session | Notes ledger, search, category tabs, 8s Undo delete bar |
| `/notes/new`, `/notes/:id` | Session | Markdown Write/Preview editor + `/app/uploads` attachments |
| `/files` | Session | Persistent `/app/uploads` file vault (`10 MB` cap) and type filters |
| `/backups` | Session | Hairline retention policy strip, S3 snapshots ledger, live disk SHA-256 verification |
| `/status` | Public / Session | Live PostgreSQL readiness probe, 2-row metric cards with 7-char `formatShortSha` pill + full SHA tooltip/JSON, Grafana link, Loki `500` drill |
| `/settings` | Session | Three dedicated `tabpanel` views: `Account` (profile + actions), `Security` (password rotation + `Session & Secret Hygiene`), and `Environment` metadata |
| `Ctrl+K` / `⌘K` | Session | Global [`CommandPalette`](src/components/CommandPalette.tsx) quick-jump across Pages, Notes, and Files |
| `*` | Public | `404` route fallback ([`NotFoundPage`](src/pages/NotFoundPage.tsx)) |

```mermaid
flowchart LR
  User["Browser"] -->|"Unauthenticated"| Login["/login or /status (Public Mode)"]
  Login -->|"HttpOnly JWT Cookie"| Shell["AppShell + Ctrl/Cmd+K Palette"]
  Shell --> Notes["/ & /notes/:id (CRUD + 8s Undo + Uploads)"]
  Shell --> Files["/files (/app/uploads Vault)"]
  Shell --> Backups["/backups (Verify SHA-256)"]
  Shell --> Status["/status (Ready Probe + DRILL_500)"]
  Shell --> Settings["/settings (Account / Security / Environment)"]
```

## Local Commands

```bash
npm install
npm run typecheck
npm run test
npm run build
```

## Multi-Stage Non-Root Container

[`Dockerfile`](Dockerfile) builds the static Vite bundle with `node:22-alpine` and serves it through `nginxinc/nginx-unprivileged:1.27-alpine` as non-root `uid 101` on port `8080` with SPA fallback and `/healthz` readiness probe ([`nginx.conf`](nginx.conf)).

```bash
docker build -t devnotes-frontend:local .
docker run --rm --entrypoint id devnotes-frontend:local
```
