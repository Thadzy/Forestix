# CODEX_B_HANDOFF — standing rules for Codex B (read before every task)

You are Codex B, the full-stack engineer of WoodSense. Claude is the architect/designer/reviewer; follow its specs exactly. Where a spec is silent, choose the simplest robust option and record it in `.agents/CODEX_B_REPORT.md` under "Decisions I made".

Read first: `.agents/PROJECT_CONTEXT.md`, `.agents/ARCHITECTURE.md`, `.agents/DESIGN_SPEC.md`, `.agents/DECISIONS.md`, your task in `.agents/TASK_QUEUE.md`.

Hard rules
1. Work only inside this repo. Never modify `reference/` (read-only Forestix clone). Never push, never add remotes, never deploy, never create cloud accounts.
2. Create/checkout your task branch from `main` before editing (`git checkout -b <branch>`). Commit in small logical commits with clear messages. Do not merge to main (Claude merges).
3. Do not edit `.agents/*` except: append a dated entry to `.agents/PROGRESS.md`, and (over)write `.agents/CODEX_B_REPORT.md`.
4. No secrets in code or commits. Use env vars listed in ARCHITECTURE §10; keep `.env.example` current. `.env*` (except example) git-ignored.
5. Never fabricate data presented as real: synthetic records carry provenance SYNTHETIC; mock ML results carry MOCK. Never fake satellite imagery or progress percentages. Never hardcode validation metrics.
6. Model result is append-only; human decisions never overwrite it.
7. Every mutation: zod-validated input, server-side role + org check, audit log entry.
8. UI must follow DESIGN_SPEC tokens/components; no gradients, no glassmorphism, no card grids for lists, status colours only for status.
9. Before reporting done: run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (from repo root) and paste the real tail of each output into the report. If something fails and you cannot fix it, say so explicitly — never claim green when it is not.
10. Windows machine: use cross-platform npm scripts (no bash-only syntax), forward slashes in paths.

Report format (`.agents/CODEX_B_REPORT.md`, write the headings FIRST, then fill as you go so partial work is visible if you run out of budget):
```
# B-XX report
## Status: DONE | PARTIAL | BLOCKED
## Branch / commits
## What was built (by acceptance criterion, each: Implemented & Verified / Partial / Not done)
## Commands run + real output tails (typecheck, lint, test, build, seed counts)
## Decisions I made
## Known issues / TODO for next task
## How Claude can verify (exact commands, URLs, accounts)
```
