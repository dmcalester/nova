---
description: Review messy nova/ work history and publish a clean squashed commit to GitHub
allowed-tools: Bash, Read, Task
---

# /publish-nova

Publish the `nova/` submodule's pending work to `github.com:dmcalester/nova` as a single clean, public-facing commit.

## Steps

1. **Locate the submodule.** From the outer repo root (`/Users/dmac/Developer/nova`), confirm `nova/` exists and is a git repo. If invoked from elsewhere, refuse.

2. **Sanity checks (run inside `nova/`):**
   - `git rev-parse --abbrev-ref HEAD` must be `work`. If not, stop and report.
   - `git status --porcelain` must be empty. If dirty, stop and tell the user to commit or stash.
   - `git fetch origin` and `git fetch mini` to refresh tracking info.

3. **Show pending work.**
   - `git log --oneline origin/main..work` — messy commits to be squashed.
   - `git diff --stat origin/main..work` — file-level summary.
   If `origin/main..work` is empty, stop: nothing to publish.

4. **Delegate to the `nova-publisher` subagent** via the Task tool. Pass:
   - The full output of `git log origin/main..work` (with bodies, not just oneline).
   - The full output of `git diff origin/main..work`.
   - Instruction: produce one Conventional-Commits message for the squash. Subject ≤ 72 chars. Body bullet list of substantive changes. No internal references, no co-author trailer, no mention of the messy commits.

5. **Present the proposed message** to the user verbatim in a fenced block. Ask them to confirm, edit, or cancel. **Do not proceed without explicit confirmation** — this push is publicly visible.

6. **On confirm, publish (inside `nova/`):**
   ```bash
   git checkout main
   git merge --ff-only origin/main   # make sure main matches remote
   git merge --squash work
   git commit -m "<approved subject>" -m "<approved body>"
   git push origin main
   git checkout work
   ```
   If `merge --ff-only` fails, stop — `main` and `origin/main` have diverged; surface to the user, do not force.

7. **Bump the submodule pointer (outer repo):**
   ```bash
   cd ..
   git add nova
   git commit -m "bump nova submodule to <short-sha-of-new-main>"
   git push mini main
   ```

8. **Report**: new `origin/main` SHA, the published message, and the outer repo bump commit.

## Guardrails

- Never `git push --force` to `origin` from this command. If `main` has diverged unexpectedly, stop and ask.
- Never push `work` to `origin`. Never push `main` to `mini`.
- If the user cancels at step 5, leave the repo on `work` with no changes.
