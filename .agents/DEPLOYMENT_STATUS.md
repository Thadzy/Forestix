# DEPLOYMENT_STATUS
- Environment: not deployed
- Gates before production: R-1 release gate (Claude) · Product Owner approval (D-013) · Forestix team consent to publish train outputs (D-011)

## A-01 result (2026-12-06) — reviewed by Claude
- Recommendation: Vercel Hobby (Next.js) + Neon Free Postgres; cron via Vercel cron/Schedules → `/api/jobs/tick`; alt: Render + Neon if upload body > 4.5 MB needed.
- Verified by Claude via Vercel connector: a Vercel account/team exists (Hobby scope `<vercel-account>`). Neon not yet provisioned (needs Firm to add the Neon integration / accept terms).
- Design impact for Codex B: keep request bodies ≤ 4 MB (GeoJSON import limit 4 MB on hosted build), job processing must work without long-lived workers (already: `after()` + tick).

## Product Owner approvals (Firm, in chat 2026-12-06)
- D-011 Forestix team consent to publish train outputs: **APPROVED** ("ใช่ อนุมัติ")
- D-013 Production deploy: **APPROVED** ("อนุมัติ") — applies to the release candidate that passes R-1; Claude records release SHA here before A-02.
- Neon integration + Git repo location: Firm acknowledged ("ok") — Firm performs the Neon consent step and states repo location/visibility when A-02 starts.

## Neon provisioned by Firm (2026-12-07)
- Vercel team "Firm Impulse" (Hobby), Vercel user shown as <vercel-account> (NOTE: differs from the account Claude's Vercel connector sees, `<vercel-account>`). Deploy must use the team that owns the DB.
- Neon store `woodsense-db` (Neon ID <neon-project-id>), region Singapore, Free plan, Managed Better Auth OFF (requested). Not yet connected to a Vercel project.
- Plan: Codex A creates Vercel project `woodsense` in team "Firm Impulse", functions region `sin1`, connects `woodsense-db` (provides DATABASE_URL / DATABASE_URL_UNPOOLED); migrations use UNPOOLED.

## Repository (2026-12-07)
- Firm chose: private repo now, Forestix branch later when Thadzy grants access.
- Created https://github.com/Apichetfirm/woodsense (private). `main` pushed by Claude after secret scan (only .env.example tracked).
- Only Claude pushes `main` after review/merge. Codex agents still never push.
- Later (needs Thadzy collaborator access): push to `Thadzy/Forestix` branch `woodsense-web`, never `main`.
