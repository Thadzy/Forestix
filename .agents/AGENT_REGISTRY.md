# AGENT_REGISTRY (verified 2026-12-06)

| Agent | Role | How Claude dispatches (real, tested on this machine) | Account / home | Write scope |
|---|---|---|---|---|
| Claude (Opus 5.5) | Master Orchestrator, product, UI/UX, architecture, review, QA, final acceptance | this session | — | `.agents/**`, `docs/` review edits, merges |
| Codex B | Full-stack development (everything except deploy) | `~/.claude/scripts/codex-b.sh exec --skip-git-repo-check -C <repo> -o <out.md> -s danger-full-access -m gpt-6.2-sol -c model_reasoning_effort=high "<prompt>"` (run in background) | `~/.codex-b` | repo except `.agents/` (may append to `.agents/PROGRESS.md` and `.agents/CODEX_B_REPORT.md`) |
| Codex A | Deployment only | `~/.claude/scripts/codex-a.sh exec --skip-git-repo-check -C <repo> -o <out.md> -s danger-full-access -m gpt-6.2-sol -c model_reasoning_effort=high "<prompt>"` | `~/.codex` | `.agents/CODEX_A_REPORT.md`, `.agents/DEPLOYMENT_STATUS.md`, deploy-only config (e.g. `vercel.json`) after Claude approval; never app source |

Notes
- Wrappers log every run to `Desktop/Business/Firm Impulse/codex-log.md`.
- Quota check before every dispatch: `python ~/.claude/scripts/codex-quota.py` (B ≥ 30 % of 5 h window to start a milestone).
- `-s danger-full-access` is required on this machine (elevated sandbox for `-s workspace-write` cannot reach npm registry). Scope is enforced by prompt + Claude's diff review per milestone.
- No Codex agent may: push to any remote (Claude pushes reviewed `main` to github.com/Apichetfirm/woodsense), touch `reference/Forestix`, create accounts, accept terms, enable paid plans, deploy to production without Claude's written go + Product Owner approval.
- Codex sessions are non-interactive; Claude reads `-o` output + git diff + test results as evidence.
