# V2.0.14 release plan

Single consolidated Production release after Phase 3 acceptance. Not authorized by any current phase prompt.

1. Owner release approval.
2. Fresh Production recovery point (verified backup).
3. Isolated rehearsal of all V2.0.14 migrations on a restored copy.
4. Approved Production migration sequence via the manual Management API route (the `deploy-migrations` workflow no longer exists on the default branch; do not rely on a GitHub-secret route without proving it).
5. One `development` → `main` release PR; Vercel Production deployment.
6. Production verification and closeout.

Baseline at planning time: Production ledger 105 (`20261123090000`), `main` 432e7881 (V2.0.13, PR #365). Hosted DEV ledger 105.
