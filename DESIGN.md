# DevNotes Design System (`Console`)

Locked UI design specification for the **DevNotes** pure React 19 + Vite 8 + Tailwind CSS 4 frontend, approved in Google Stitch (`DevNotes Console (Graphite & Amber)`).

- **Stitch Project:** https://stitch.withgoogle.com/projects/5953772078331984290
- **Design System Asset:** `assets/626903199532477823`

## 1. Visual Material & Color Tokens (`console: graphite`)

Strictly flat architectural hairline surfaces with `4px` corner radius (`ROUND_FOUR`), `1px solid` rules, **zero drop shadows, zero glows, zero gradients, zero glassmorphism, and zero purple/indigo hues**.

| Role | Hex | OKLCH | Usage |
|---|---|---|---|
| Canvas Ground (`--color-paper`) | `#111214` | `oklch(17% 0.008 250)` | Main viewport background |
| Panel Surface (`--color-paper-2`) | `#191B1E` | `oklch(21% 0.009 250)` | Hairline panels, tables, secondary buttons, modals |
| Recessed Surface (`--color-paper-3`) | `#0B0C0E` | `oklch(13.5% 0.007 250)` | Topbar, bottom nav, inputs, Markdown source, JSON/Winston logs |
| Primary Ink (`--color-ink`) | `#ECEEF1` | `oklch(95% 0.005 250)` | Headings, primary table text, active inputs |
| Secondary Ink (`--color-ink-2`) | `#C6CBD2` | `oklch(83% 0.008 250)` | Body copy, subtitles, descriptions |
| Muted Ink (`--color-muted`) | `#9CA3AF` | `oklch(71% 0.01 250)` | Table headers, placeholders, secondary metadata |
| Hairline Border (`--color-rule`) | `#2E3138` | `oklch(31% 0.01 250)` | Default `1px` panel and table dividers |
| Strong Rule (`--color-rule-2`) | `#4A4F5A` | `oklch(42% 0.012 250)` | Dialog borders, upload dropzone dashed border, Undo bar |
| Warm Amber Accent (`--color-accent`) | `#E6A832` | `oklch(82% 0.15 80)` | Single primary CTA per screen, active session user chip (`#1C1508` ink), focus ring |
| Cool Instrument Blue (`--color-cool`) | `#6FA8E8` | `oklch(77% 0.12 245)` | Active route/tab underline, `#19293D` selected row/state tint, action links, SHA tags |
| Semantic Healthy (`--color-ok`) | `#49C689` | — | Connected/Writable/Verified status badges on `#142920` tint |
| Semantic Error (`--color-bad`) | `#E56B63` | — | Error callouts, `500`/`503` badges, destructive outlined buttons on `#2E1616` tint |

## 2. Typography & Anti-Slop Rules

- **UI & Headings:** `Hanken Grotesk` (weights `400`, `500`) in **sentence case** (`-0.03em` display tracking). Used on all headings, nav items, form labels, buttons, tags, and prose.
- **Measured Data Only:** `JetBrains Mono` / `Atkinson Hyperlegible Mono` with `tabular-nums slashed-zero` reserved **exclusively** for measured readings (`4 ms`, `4.8 MB`, `404`), UTC timestamps, SHA-256 digests, paths (`/app/uploads`), HTTP codes, Markdown source, and JSON/Winston log payloads. Never apply monospace to navigation links, tags, labels, or buttons.
- **Banned Patterns:**
  - No uppercase wide-tracked eyebrow labels (`WORKSPACE`, `OVERVIEW`).
  - No middle-dot metadata concatenation (`A • B • C`); use clean gap spacing or table cells.
  - No pulsing status dots or decorative indicators.
  - No arrows glued onto link labels (`Grafana ↗`).
  - No card-inside-card nesting beyond explicit showcase tiles or hairline dialogs.

## 3. Security & Architecture Adaptations in Production UI

1. **Zero Hardcoded Operator Credentials (`/login`):** Although the Stitch concept wireframe illustrates a sample session input, the implemented frontend **must** use neutral empty inputs (`placeholder="Enter username"`, `placeholder="Enter password"`) with zero pre-filled or displayed credentials, and the topbar operator chip renders the authenticated username dynamically from `GET /api/auth/me`.
2. **Infrastructure Naming Consistency:** Seed runbooks and copy reflect **Nginx + Certbot Let's Encrypt** TLS termination and `ap-southeast-2` infrastructure matching this repository's stack.
3. **Full-SHA & Responsive Grid Refinements (`/status`, `/backups`, `/files`):** Summary metric strips use flat `gap-px bg-[#2E3138]` hairline cells. On `/status`, cards use a vertical 2-row layout (label + status/`v<version>` + 7-char short commit pill via `formatShortSha` on row 1, `whitespace-nowrap` reading on row 2) with full 40-char SHA preserved in hover tooltips and the wrapped JSON panel.
4. **Dedicated Settings Panels (`/settings`):** The **Account**, **Security**, and **Environment** tabs render separate `role="tabpanel"` views (`Operator Account` with `Manage password` / `Sign out` actions, `Change password` alongside read-only `Session & Secret Hygiene`, and `Runtime Environment` metadata).

## 4. Responsive Breakpoints & Approved Stitch Screen Matrix (14 Screens)

- **Desktop (`>= 1024px`, `1440px` reference):** Single-row `#0B0C0E` top navigation bar (`DevNotes`, 5 routes, `Search ⌘K`, `Swagger`, `Grafana`, session chip, `Sign out`), full hairline `<table>` ledgers, 2-column editor/attachments and side-by-side diagnostics.
- **Tablet (`768px – 1023px`):** Compact single-row top nav, 4-column adaptive tables with zero horizontal overflow, stacked editor above full-width `/app/uploads` attachments panel.
- **Mobile (`< 768px`, `390px` reference):** Sticky `56px` header (`DevNotes`, search icon, drawer/menu button), single-column `16px` gutter, stacked hairline rows, and fixed `56px` 5-tab bottom navigation bar (`Notes`, `Files`, `Backups`, `Status`, `Settings`) with `>= 44px` touch targets.

| # | Viewport | Route / Scope | Stitch Screen ID |
|---|---|---|---|
| 01 | Desktop | `/login` Architectural Sign-In (expired notice + spec table) | `7cb89396b9e64e2688ca1077e17c97c4` |
| 02 | Desktop | `/` Notes Ledger (search, category tabs, table, Undo delete bar) | `d7578940dc1b4932a84ffae15e89e679` |
| 03 | Desktop | `/notes/:id` Write Editor + `/app/uploads` Attachments | `cf49f7650b36469d8f9e094fc945c673` |
| 04 | Desktop | `/notes/:id` Markdown Preview + Delete Confirmation `<dialog>` | `c9179f61916e461aa0ad9877b0ac960a` |
| 05 | Desktop | `/files` Persistent `/app/uploads` File Vault | `c06e023703b14cd697399b1ae2d20c41` |
| 06 | Desktop | `/backups` Backup & Restore Ledger (S3, SHA-256, CLI drill) | `c0bdf67af1b7490db48d37ca1d722928` |
| 07 | Desktop | `/status` Runtime Status & Loki `500` Diagnostics Drill | `f4867ff9353c469f9743ff3d45db5923` |
| 08 | Desktop | `/settings` Account/Security/Env + `⌘K` Command Palette | `629f215e8b3c4e41948ddc69ea6fa32f` |
| 09 | Desktop | Complete UI States (Empty vault, Static skeleton, `503` Error, `404`) | `c7a764bf51a24a05b6c66966364c0f45` |
| 10 | Tablet | `/` Tablet Notes Ledger (compact nav + 4-col table) | `4ec93e124da84222923883214c79d08d` |
| 11 | Tablet | `/notes/:id` Tablet Stacked Editor + Attachments | `b867459f14944d0787bc485fd1393a13` |
| 12 | Mobile | `/` Mobile Notes Ledger + 5-tab bottom bar | `8fbe768e383345b4b68c1d94f7359e0a` |
| 13 | Mobile | `/notes/:id` Mobile Editor + Attachments + bottom bar | `146eee102bf942dc84cd7b78c8e44193` |
| 14 | Mobile | `/status` Mobile Runtime Status + Loki `500` Log | `d74ce7fbe67d44c88e8a107118b9aabe` |
