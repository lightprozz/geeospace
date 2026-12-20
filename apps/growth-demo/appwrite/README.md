# Gee-O growth demo — Appwrite backend

Two TablesDB databases (`schema.mjs`):

- `learning`: outcome catalog (6 demo outcomes marked `assessable` + 186 `curriculum` outcomes from OutcomeList.xlsx), rubric instrument + criteria, condition rules (eligibility → attempt → achievement), append-only `assessment_records`, derived `condition_states`, idempotent `outcome_signals`.
- `achievements`: students, badges, levels, `awards` + `xp_events` ledgers, `student_summaries`, `audit_log` (the demo's activity feed).

## Access

| Tables | Read | Write |
| --- | --- | --- |
| Catalog (outcomes, instruments, criteria, rules, badges, levels, bands, skills) | any signed-in user | `admins` team |
| Ledgers and derived (records, states, signals, awards, xp, summaries, audit, students) | row-level: `class-<id>-teachers` + `admins` teams | server key only (Function / gateway) |

Clients never write ledgers. `growth-api` (`core/service.mjs`) checks team membership, validates with `core/rules.mjs` (same rules as `lib/model.ts`: 3 attendances + 3 lessons, evidence ≥ 8 chars, one record per session unless it supersedes, pass = ≥ 75% and every criterion ≥ 3, secured = 2 passing sessions), writes the record, audit entry, condition state and signals. Badges read signals, not raw scores. Replays with the same id return the stored row.

Badges, XP and levels follow the UI (`lib/badges.ts`), seeded from it via `seed/ui-catalog.mjs`: 12 badges (`rule` = `mastered_count` / `skill` / `distinct_skills` / `manual`, parameters in `ruleParams`), 10 levels and 5 ranks (Hạt mầm → Đại thụ). Each uninterrupted mastery interval is one `outcome_mastered` signal (+50 XP `mastery` event; revoked with −50 when a correction breaks it). After every write the server unlocks or relocks rule badges as `awards` with `source=rule` (±XP events, `badge.unlock` / `badge.relock` audit) and recomputes `student_summaries`: XP = 50 × live mastered outcomes + XP of unlocked badge tiers. Teachers grant and revoke only `manual` badges (`badge_automatic` otherwise).

Writes are not atomic (no TablesDB transactions in this demo). Each step is idempotent and every signal/award change has one XP event and one audit row keyed by that change, so a request that fails partway is finished by replaying it with the same id (the web app reuses the id of an unconfirmed request); a failed request that is never replayed stays incomplete. Concurrent writes for one student re-verify their snapshot and answer `achievements_busy` (409, retryable) if it keeps changing.

## Run

```sh
npm ci
APPWRITE_ENDPOINT=https://<host>/v1 APPWRITE_PROJECT_ID=<id> APPWRITE_API_KEY=<key> npm run provision   # idempotent, never drops; keeps existing seed rows (add --overwrite-seed to reset them)
npm test
```

Writes: deploy `functions/growth-api` (entrypoint `functions/growth-api/main.mjs`, runtime node-22, execute `users`, scopes rows.read/write + teams.read) or, on hosts with no Functions executor (Railway), run `npm run gateway` with the same env plus `ALLOWED_ORIGINS`.

Web app env: `NEXT_PUBLIC_APPWRITE_ENDPOINT`, `NEXT_PUBLIC_APPWRITE_PROJECT_ID`, optional `NEXT_PUBLIC_GROWTH_GATEWAY_URL` (else the Function `NEXT_PUBLIC_GROWTH_FUNCTION_ID`, default `growth-api`). Add teachers to `class-demo-a1-teachers`. SDKs pinned to the Appwrite 1.9 server: `appwrite@24.0.0`, `node-appwrite@23.1.0`.
