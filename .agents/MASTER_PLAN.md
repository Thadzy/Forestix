# MASTER_PLAN — WoodSense TRL4 website

Objective: functional, tested, deployed WoodSense web app with verified public URL.

| Phase | Content | Owner | Exit gate |
|---|---|---|---|
| 0 Discovery | sources, agents, gaps | Claude (+A-01 hosting survey) | PROJECT_CONTEXT, AGENT_REGISTRY written ✅ |
| 1 Design | architecture, design system, wireframes, task queue | Claude | ARCHITECTURE, DESIGN_SPEC, DECISIONS, TASK_QUEUE ✅ |
| 2 Core | B-01 foundation | Codex B | Claude review G-B01 |
| 3 Intelligence | B-02 engines | Codex B | validation numbers computed, G-B02 |
| 3b UI core | B-03 overview/map/plots | Codex B | Claude visual QA |
| 4 Ops UI | B-04, B-05 | Codex B | Claude visual QA |
| 5 QA | B-06 + QA-xx loops | Claude ↔ Codex B | Release gate R-1 (TASK §15 list) |
| 6 Handoff | release SHA + handoff block | Codex B → Claude | Claude approves RC |
| 7 Deploy | A-02 | Codex A | **Product Owner approval required** (D-013), Forestix consent (D-011) |
| 8 Acceptance | Claude tests public URL end-to-end | Claude | Final report |

Release gate R-1 = prompt §15 checklist, evidence in QA_REPORT.md.
Git: local repo, `main` protected by convention; Codex B works on `b-XX-*` branches; Claude reviews diff + runs tests then merges (`--no-ff`). No remote push until Product Owner approves a repository location.
