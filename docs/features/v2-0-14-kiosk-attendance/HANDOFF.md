# V2.0.14 handoff

- Version/phase: V2.0.14, Phase 1, checkpoints P1-A/P1-B complete; next P1-C.
- Repo: KrapaGoutam/The-Lineup. Branch `feature/v2-0-14-p1-kiosk-foundation`, worktree `.tmp/v2-0-14-p1`, base `development` 285709f. No PR yet.
- Gate 0 (2026-12-18): GitHub account KrapaGoutam, ADMIN; `main` 432e7881 (PR #365 merged), `development` 285709f, as recorded. Supabase token (user env var `LINEUP_SUPABASE_ACCESS_TOKEN`, not `SUPABASE_ACCESS_TOKEN`) authenticates; DEV `opmujepkemwcdxxorhfd` = the-lineup-dev, PROD `ftadewtkjlaotfdvtjcv` = the-lineup, both ACTIVE_HEALTHY; ledgers DEV 105 and PROD 105 (latest `20261123090000`), 105 local files. Vercel: `.vercel/project.json` matches expected project/team IDs; GitHub deployments show Production 432e7881 success and Preview 285709f3 success (team slug onepiece11). **Not verified:** Vercel CLI is not authenticated here (whoami/ls failed), so env-var bindings, production-branch setting and the GitHub Actions Supabase secret validity are unverified. `deploy-migrations` workflow no longer exists on `main`.
- Worktree root checkout is a detached HEAD at 285709f; many unrelated `.tmp` worktrees exist and were left alone.
- Done: [ARCHITECTURE.md](ARCHITECTURE.md) contracts, PRD, plan, test matrix, decisions, phase docs.
- Not done: everything in P1-C…P1-H. Tests passed/failed: none run. CI: none. Migrations created: none.
- Blockers: owner confirmation of D-1..D-4; owner authorization before any hosted DEV migration.
- Not authorized: Phase 2+, main merge, Production writes, secret replacement.
- Next action: confirm D-1..D-4, then build per the prompt below.

## Codex build prompt

Implement only Phase 1 (P1-C to P1-H) of `docs/features/v2-0-14-kiosk-attendance/` on branch `feature/v2-0-14-p1-kiosk-foundation`, following `ARCHITECTURE.md`, `TEST_MATRIX.md` and the confirmed decisions in `DECISIONS.md`. Reuse the kiosk PIN verification (extract a shared helper, no behaviour change) and the authority rules of `private.kiosk_can_manage_location`. Add one forward-only migration with pgTAP; do not apply it to hosted DEV without owner authorization. Do not implement Phase 2/3 UI or logic, touch Production, merge to `main`, weaken PIN limiting, or expose credentials. Run the repository quality gate (`npm run check`, pgTAP, focused Playwright) and update this file, `tasks/current-task.md` and `docs/STATUS.md` at each checkpoint.
