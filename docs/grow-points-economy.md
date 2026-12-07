# Grow Points & Grow Coins

Status: implemented on the backend and in the app. **Discounts are a concept only and not active.**

## Overview

- **Grow Points** are earned for steps in the right direction.
  - Only the backend awards them (`/v1`, Postgres function `grow_points_grant`).
  - The app cannot book points itself. A DB trigger blocks direct writes to `profiles.grow_points`.
- **Grow Coins** are converted from points: **1,000 Points = 1 Coin** (`POINTS_PER_COIN` in `apps/api/src/modules/growPoints/growPointRules.ts`).
- **Hold period:** new points can only be converted after **48 h** ("ausstehend" / pending). In that window, fraud can be revoked free of charge before it turns into coins.

## Point table

All values live centrally in `growPointRules.ts`. Change them there, not in the DB.

| Action | Points | Daily limit (points) | Server-side conditions |
|---|---|---|---|
| Video watched | 1 | 30 | Watch ratio ≥ 80 %. The video exists and is active. Each video counts once per lifetime. Gap between two awards on the server clock ≥ max(8 s, 0.8 × length). |
| Feedback sent | 5 | 15 (= 3×) | Your own feedback from the last 10 min, not yet rewarded, ≥ 20 characters, passes the text check |
| Training V2 completed | 20 | 40 (= 2×) | Newly created session (no replay). ≥ 15 min active. ≥ 4 sets. Sets spread over ≥ 5 min. Median gap ≥ 20 s. Not older than 48 h and not in the future. |
| Deep Work | 1 per 10 min (max 12/session) | 24 | ≥ 15 min. Not older than 48 h. Each session counts once. |
| Leitfrage answered | 3 | 30 (= 10×) | Text check passed. Each question counts once (editing earns nothing). ≥ 20 s gap on the server clock. |
| Life area completed | 15 | none (once per area) | Every question in the area has an approved answer |
| Recommendation rated | 2 | 10 (= 5×) | First rating per recommendation |

There are **only limits per action**, no overall daily limit (decision 2026-12).

The theoretical maximum is about 150 points/day. A realistically active user earns 40–80 points/day, so 1 coin every 2–3 weeks.

## Anti-scam (free)

1. **Everything server-side.** The client only reports events. The server checks clock, ownership, limits and idempotency.
2. **Idempotency keys** per event (e.g. `training_completed:{sessionId}`), plus a partial unique index on `grow_points_log.idempotency_key`.
3. **Advisory lock per user**, so parallel requests cannot exceed the daily limits.
4. **Text check** (`quality/ruleBasedEvaluator.ts`), which rejects:
   - Answers that are too short ("1"), repeated characters, too few letters.
   - Word repetition, keyboard mashing ("asdf").
   - Copies of the question, and the same text across several answers (trigram similarity ≥ 0.8).

   Borderline cases come out as `uncertain`. Without AI they count as approved, because the daily limits cap the damage.
5. **Plausibility checks** for training and deep work (see table).
6. **Rejections are logged** in `grow_point_rejections`, as data for tuning the rules.
7. **Legacy RPCs** (`award_video_watch_point`, `award_feedback_points`) used by old app builds now go through the same function and limits.

Rejected Leitfragen answers are **still saved**. There are just no points, and the app shows a short hint.

## Switching on the AI check (optional)

The structure is fully built (`quality/aiEvaluator.ts`, Anthropic SDK, model `claude-haiku-5-5`, 4 s timeout, no retries).

The AI is consulted **only** for answers the rules mark `uncertain`, up to a daily budget.

To switch it on, set these on Railway (backend service), then redeploy or restart:

```
ANTHROPIC_API_KEY=<key>
GROW_POINTS_AI_ENABLED=true
# optional:
GROW_POINTS_AI_DAILY_LIMIT=500
GROW_POINTS_AI_MODEL=claude-haiku-5-5
```

If the AI fails, times out, or the budget is used up, the fallback is "approve". The key stays backend-only and is redacted in the logs.

## Kill switch

`GROW_POINTS_V2_ENABLED` is **off unless set to `true`**. Only the test API (`community-test`) sets it until the QA is done.
The production API (`grow-api`) keeps it off, following the rule for the test environment in `docs/profile-social/v1-scope.md`.

`GROW_POINTS_V2_ENABLED=false` (or not set):
- No new awards through `/v1`.
- Converting returns 503 `GROW_POINTS_DISABLED`.
- The wallet can still be read.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/v1/grow-points/me` | Balance, pending/available, coins, rules with today's progress, last 10 awards |
| POST | `/v1/grow-points/video-watch` | `{ videoId, durationSeconds, watchedSeconds }` |
| POST | `/v1/grow-points/feedback` | `{}`. The server finds the matching feedback itself. |
| POST | `/v1/grow-coins/convert` | `{ coins, idempotencyKey }`. Returns 409 `INSUFFICIENT_GROW_POINTS` if there are too few available points. |
| GET | `/v1/leitfragen/answers` | Your own answers including `quality_status` and `awarded` |
| PUT | `/v1/leitfragen/answers/:questionKey` | `{ answer }`. Saves, checks, awards answer points and the area bonus. |

Training, Deep Work and ratings award points as a side effect of their existing endpoints. Their **responses are unchanged** because older app builds parse them strictly. The app reads the award from `recentAwards` in `/me` and shows it.

## Rollout to the test build only (community-test)

The test environment shares the **production database** (`docs/profile-social/v1-scope.md`). So the migrations also affect beta users:
- `profiles.grow_points` can no longer be set by the app.
- Feedback points: at most 3 per day, and only for real feedback (≥ 20 characters).
- Video points: at most 30 per day, and only for active videos.

Everything new (the `/v1` routes, the app code) stays on the test build: the test build talks to `community-test`, the beta talks to `grow-api`.

### 1. Database (Supabase, production project)
1. Check or create a backup.
2. Run the BEFORE block of `docs/grow-points/preflight_and_verify.sql` and keep the result.
3. Run `supabase/migrations/20261208120000_protect_profile_grow_points.sql`.
4. Run `supabase/migrations/20261208130000_grow_points_v2_ledger_and_coins.sql`.

   Both files run in `begin;`/`commit;`.
5. Run the AFTER block of `preflight_and_verify.sql`. Every row must show `ok = true`.
6. If the Supabase API returns PGRST205/PGRST202, work through the checklist in `docs/architecture-security-review-notes.md`.

### 2. Backend (Railway)
1. Bring the branch that `community-test` deploys from up to this state.
2. On `community-test`: set `GROW_POINTS_V2_ENABLED=true`. Leave the AI off.
3. On `grow-api` (production): change nothing.
4. `GET https://grow-api-community-test.up.railway.app/v1/grow-points/me` without a login must return **401**. A 404 means the old code is still running.

### 3. App (test channel only)
1. `cd apps/mobile`
2. `npm run update:community -- --dry-run "Grow Points V2"`. Check that it shows channel `community-testflight` and API `grow-api-community-test`.
3. `npm run update:community -- "Grow Points V2"`
4. **Never** run `update:beta` / `eas update --channel beta` with this code while `grow-api` has V2 off. Beta users would then stop getting video and feedback points.

### 4. Acceptance test in the test build
- **Video ≥ 80 %:** +1. The same video again earns nothing.
- **Feedback:** "gut" shows a hint. Detailed feedback gives +5.
- **Leitfrage:** "1" shows a hint and the answer is still saved. A detailed answer gives +3. Finishing every question of an area gives +15.
- **Training:** under 15 min earns nothing. ≥ 15 min with ≥ 4 sets gives +20.
- **Deep Work:** ≥ 15 min gives +N.
- **Rating:** the first rating of a recommendation gives +2. Changing it earns nothing.
- **Grow Coin page:**
  - Points are shown as pending.
  - The button is disabled.
  - The rule table shows today's progress.
- **Conversion (optional):** the template at the end of `preflight_and_verify.sql` moves your own points out of the hold period. Then convert: 1 coin.
- **Cross-check with the normal beta app:** video points still arrive, through the legacy RPC.

### 5. Emergency
- **Backend:** `GROW_POINTS_V2_ENABLED=false` on `community-test`.
- **Database:** Part A of `docs/grow-points/rollback_grow_points_v2.sql`.
  - It removes V2 and keeps all data in `*_rolled_back` tables.
  - The profile protection stays.
  - Part B (commented out) restores the exact pre-hotfix state, for a real emergency only.
  - Both parts are tested in `apps/api/tests/growPointsRollback.integration.test.ts`.

### Later, before the public release
- Deploy the code to `grow-api` and set the flag there, then ship the app to the beta and production channels.
- Delete the test data (points and coins of the test accounts) on purpose.

## Revoking points

```sql
select public.grow_points_revoke(<grow_points_log.id>, 'reason');
```

- Sets the row to `status='revoked'` and deducts the points from the balance.
- Already converted coins are not affected. That is why the 48 h hold period exists.

## Discounts with Grow Coins (concept, NOT active)

Per AGENTS.md, ads and affiliate stay off until the public release. This is the planned design:

- **Value:** 1 coin = 5 % discount, max 3 coins (= 15 %) per order. Alternatively, fixed partner vouchers.
- **Table** `grow_coin_redemptions`: `id, user_id, recommendation_id, coins, code, status (issued|used|expired|refunded), expires_at, created_at`. Backend-only.
- **Flow:**
  1. The user picks a discount in the recommendation tool.
  2. The backend checks the coin balance (`select … for update` on `grow_wallets`).
  3. It deducts the coins (negative row in `grow_coin_ledger`, `reason='redemption'`).
  4. It issues a code from a code pool or the partner API.
  5. If the code expires unused, the coins are refunded automatically.
- **Coupling:** active only when `SHOW_SHOP_LINKS` / the affiliate flags are on and the partner has a code pool.
- **Economics:** the 1,000:1 ratio and the per-action limits cap the output to about 1–2 coins per user per month. That keeps discount costs predictable for partners. Adjust only through `growPointRules.ts` and the discount value.

## Open points / decisions

- Apply the migrations to production (order above).
- Switch the AI check on or leave it off (API key + flag).
- Final discount values (5 % per coin? max 3?) and partners.
- Should statistics (`pointsStatistics.ts`) exclude revoked rows (`status='revoked'`)?
