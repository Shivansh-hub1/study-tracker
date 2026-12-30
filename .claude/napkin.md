# Napkin Runbook

## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".

## Execution & Validation (Highest Priority)
1. **[2026-11-30] `next.config.mjs` ignores TypeScript and ESLint errors during `next build`**
   Do instead: always run `npx.cmd tsc --noEmit` alongside `npm run build` to verify types before finishing.
2. **[2026-12-29] `bcryptjs` async APIs (`hash`/`compare`) call `setImmediate` and crash Next.js 14 Edge Runtime**
   Do instead: keep `bcrypt.hashSync` / `bcrypt.compareSync` in Edge routes (`runtime = "edge"`).
3. **[2026-12-30] Next.js 14 caches `@libsql/client/web` `POST /v2/pipeline`, Edge bundles/isolates do NOT share module `Map` caches, and Workers pre-`2024-11-11` throws on `cache: "no-store"`**
   Do instead: keep `cache: "no-store"` in `lib/db.ts`/`lib/api-cache.ts` AND `"cache_option_enabled"` in `wrangler.toml`; clear `ready = null` on init failure, use `INSERT OR IGNORE` in `createOwner`, and query `auth_sessions`/`_meta` feature flags directly in DB rather than per-bundle `Map` caches.
4. **[2026-12-30] `lib/db.ts` `SCHEMA` runs before `runMigrations` and `runMigrations` skips old versions via an early-return guard**
   Do instead: bump the early-return constant alongside `schema_v` (now `19`), put new columns in both `CREATE TABLE` and `if (v < N)`, and put indexes on pre-existing tables inside `if (v < N)` after `execAlter` (never only in `SCHEMA` if legacy DBs may lack the column).
5. **[2026-12-30] Cloudflare Workers ignores `next.config.mjs` `headers()`**
   Do instead: attach CSP/HSTS/X-Content-Type-Options/X-Frame-Options/Referrer-Policy/Permissions-Policy in `middleware.ts` (`withSec()`) and CDN static-asset `Cache-Control` rules in `public/_headers`.

## Shell & Command Reliability
1. **[2026-11-30] PowerShell `Get-ChildItem -Recurse -Exclude node_modules` still traverses `node_modules` and unquoted `(app)` paths fail**
   Do instead: use `git ls-files` for source discovery and double-quote route-group paths like `"app\(app)"`.
2. **[2026-11-30] Windows requires `npx.cmd` and `npx` daemons can orphan child `node.exe` listeners on cancel**
   Do instead: invoke `npx.cmd` for npm binaries, and run background Next.js servers via `node node_modules/next/dist/bin/next ...` on a dedicated port so `manage_task kill` terminates the real process cleanly.
3. **[2026-12-29] Node 24 lacks native `better-sqlite3` prebuilds; plain `npm ci` fails and can leave `@libsql/client` corrupted**
   Do instead: run `npm ci --ignore-scripts --no-audit --no-fund`, and for live Edge-runtime SQLite testing use a local Hrana v2 HTTP bridge (`node:sqlite`) pointed at a scratch DB instead of touching `data/study.db`.

## Domain Behavior Guardrails
1. **[2026-11-30] UI appearance preferences live in `localStorage` + `Providers.tsx` + pre-paint `app/layout.tsx` script, not `/api/settings`**
   Do instead: store client visual preferences (`ff_theme`, `ff_nav_style`) in `localStorage` with `document.documentElement` `data-*` attributes so Guest Mode (`/timer`) and signed-in users work identically with zero FOUC.
2. **[2026-11-30] Pages inside `.main` (`sessions`, `timer`) use sticky positioning (`top: 0` / `top: 20`)**
   Do instead: adjust sticky offsets and `scroll-margin-top` under `html[data-nav="floating"]` so the floating top bar never covers sticky headers.
3. **[2026-11-30] React 18.3.1 passes lowercase `popovertarget` cleanly while `onToggle` only delegates on `<details>`**
   Do instead: use lowercase `popovertarget` / `popovertargetaction`, toggle `popover` via `setAttribute`/`removeAttribute`, and attach native `addEventListener("toggle", ...)` in `useEffect` rather than JSX `onToggle`.
4. **[2026-11-30] `public/sw.js` caches static/HTML assets aggressively across deploys and SW `AUTH_PAGES` traps + missing `{ queueOffline: true }` break offline mode**
   Do instead: bump `CACHE_NAME` on release changes, keep `lib/offline-sync.ts` shared, exclude auth pages & `?_rsc=` from SW HTML cache, and update React state optimistically when `res?._queued` without overwriting cached lists with `undefined`.
5. **[2026-12-02] `computeStats().byType` returns `Array<{ type: string; minutes: number }>`, not a flat dictionary**
   Do instead: map `byType` by `.type` (e.g. `new Map(...)`) rather than indexing `byType[modeKey]`.
6. **[2026-12-30] Offset-shifted `Date` values break `.getDate()`, and new user SQL tables miss `deleteUserCascade` / `softDeleteUser`**
   Do instead: always use `getUTC*`/`setUTCDate` on `offsetMin`-shifted `Date` objects, never lock DPDP export/erasure behind XP, and add every new user-owned SQL table to both `deleteUserCascade` (`lib/db.ts`) and `lib/soft-delete.ts` (`SIMPLE_USER_TABLES` or parent remap).
7. **[2026-12-08] Mobile `AbortController` / OkHttp surfaces `"Fetch request has been canceled"` on transient cancellations and awaiting `load()` after mutations fakes save failures**
   Do instead: deduplicate in-flight `GET`s with 1 safe retry on transient errors (`isTransientFetchError`), keep SWR stale cache intact on `POST`/`PATCH`/`DELETE` (`mutateSWR`), and trigger non-blocking background revalidation.
8. **[2026-12-08] Prefilled `<input list="...">` (`<datalist>`) hides unselected presets inside modals and `background:` shorthand resets `select.select` chevrons**
   Do instead: use a portal-mounted `<DropdownSelect>` with an explicit custom-input toggle for editable presets, and keep `background-color` separate from `background-image` plus separate `::picker-icon` rules on `<select>`.
9. **[2026-12-17] Timetable slots cross midnight (`06:30`–`02:30`) and redirect into `/timer` with URL presets**
   Do instead: Sort timetable days via `studyOrderMinutes` (`< 04:00` adds `1440m` after midnight), use `resolveSubjectForSlot` + `normalizeSlots` in `lib/timetable.ts`, and preserve URL preset `topic` on non-DSA/WebDev subjects in `app/(app)/timer/page.tsx` without wiping `p.topic` or resetting countdowns when `subjects` finishes fetching.
10. **[2026-12-27] Subject icons live in `subjects.icon` (`schema_v = 14`) with shared inference in `lib/subject-icons.ts`**
    Do instead: Store explicit icon keys (or `""` for auto-inference) validated via `normalizeSubjectIcon`; use `Object.prototype.hasOwnProperty.call(body, "icon")` in `PATCH /api/subjects/[id]` so omitting `icon` preserves it while explicit `""` resets to Auto.

## User Directives
1. **[2026-12-08] Follow Ponytail simplicity and preserve contrast across all active web/mobile themes (including high-contrast monochrome Resend)**
   Do instead: reuse existing tokens (`theme.onAccent`, `theme.accentText`, `--accent`), never hardcode `#fff` inside primary buttons/icons, and keep deps minimal.
