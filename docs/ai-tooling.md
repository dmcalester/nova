# AI Tooling

Tools configured for AI-assisted development on this project.

## Codesight

**What:** Deterministic AST-based codebase scanner. Generates a compact context map (`.codesight/`) that saves ~9,500 tokens per AI conversation.

**Auto-updates:** A `pre-commit` git hook runs `npx codesight --wiki` on every commit, keeping the context map current.

**Key files:**
- `.codesight/CODESIGHT.md` — full project context (~1,250 tokens). Read this at session start.
- `.codesight/wiki/index.md` — lighter orientation (~200 tokens). Use for targeted lookups.
- `.codesight/graph.md` — dependency graph and high-impact files.

**Manual refresh:** `npx codesight --wiki`

## Autoresearch (pi skill)

**What:** Autonomous experiment loop for optimizing any measurable metric. Tries ideas, benchmarks them, keeps improvements, discards regressions — runs unattended until interrupted.

**How to start:** Ask the AI agent to "run autoresearch to optimize X" where X is a measurable target. Good candidates for this project:
- **Test suite speed** — Playwright execution time (16 test files)
- **Component bundle size** — JS payload of Nova temporal components
- **Visual regression runtime** — `npx playwright test --project=visual` execution time

**What it creates:**
- `autoresearch/<goal>-<date>` branch
- `autoresearch.md` — session plan (objective, metrics, scope, constraints, what's been tried)
- `autoresearch.sh` — benchmark script
- `autoresearch.checks.sh` — optional correctness checks (e.g., tests must pass)
- `autoresearch.jsonl` — experiment log with metrics dashboard (ctrl+x in pi)
- `autoresearch.ideas.md` — promising ideas discovered but not yet tried

**How to finish:** Ask the agent to "finalize autoresearch". It groups kept improvements into clean, independent, reviewable branches.

**Constraints to set:** Always specify what must not break (e.g., "all Playwright tests must pass", "no new dependencies") — these become the `autoresearch.checks.sh` guardrails.
