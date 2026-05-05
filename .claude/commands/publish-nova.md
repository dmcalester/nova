---
description: Review messy nova/ work history and publish a clean commit to GitHub via commit-tree (work and main never share commits)
allowed-tools: Bash, Read, Task
---

# /publish-nova

Publish the `nova/` submodule's pending work to `github.com:dmcalester/nova` as a single clean public-facing commit. `work` and `main` never share commits — `main` is rebuilt from `work`'s tree each publish via `git commit-tree`.

## Anchors

- **`mini/published-tip`** — points at the `work` SHA at the time of the most recent publish. Used to scope the diff/log shown to the agent. Force-pushed at the end of each publish.
- **`origin/main`** — the public branch on GitHub. Each publish appends one commit on top of it.

If `mini/published-tip` does not exist (very first run after the shakedown), use `$(git rev-list --max-parents=0 work)` (the root commit) as the anchor.

## Steps

1. **Locate the submodule.** From the outer repo root (`/Users/dmac/Developer/nova`), confirm `nova/` exists. If invoked elsewhere, refuse.

2. **Sanity checks (inside `nova/`):**
   - `git rev-parse --abbrev-ref HEAD` must be `work`. If not, stop.
   - `git status --porcelain` must be empty. If dirty, stop.
   - `git fetch origin` and `git fetch mini` to refresh.

3. **Determine the anchor:**
   ```bash
   if git rev-parse --verify mini/published-tip >/dev/null 2>&1; then
     ANCHOR=mini/published-tip
   else
     ANCHOR=$(git rev-list --max-parents=0 work)
   fi
   ```

4. **Show pending work:**
   - `git log --oneline $ANCHOR..work` — messy commits since last publish.
   - `git diff --stat $ANCHOR..work` — file-level summary.
   - If `git diff $ANCHOR..work` is empty, stop: nothing to publish.

5. **Delegate to `nova-publisher` subagent** via Task. Pass:
   - Output of `git log $ANCHOR..work` (with bodies).
   - Output of `git diff $ANCHOR..work`.
   - Note that the diff is authoritative; the log is for narrative context only.
   - Instruction: produce one Conventional-Commits message. Subject ≤ 72 chars. Body bullets describe the substantive changes since the last publish. No internal references, no co-author trailer.

6. **Present the proposed message** verbatim in a fenced block. Ask the user to confirm, edit, or cancel. **Never publish without explicit confirmation.**

7. **On confirm, build the new main commit (no merge, no squash):**
   ```bash
   TREE=$(git rev-parse work^{tree})
   PARENT=$(git rev-parse origin/main)
   NEW_MAIN=$(git commit-tree "$TREE" -p "$PARENT" -m "<approved subject>" -m "<approved body>")
   git update-ref refs/heads/main "$NEW_MAIN"
   git push origin main
   ```
   This creates a brand-new commit object whose tree matches `work` exactly, whose parent is the previous `origin/main`. `work` is never touched.

8. **Advance the published anchor on mini:**
   ```bash
   git push -f mini work:refs/heads/published-tip
   ```
   `published-tip` now equals the `work` SHA that was just published.

9. **Bump the outer submodule pointer to the new main SHA:**
   ```bash
   cd ..
   git -C nova checkout main           # local main now == origin/main
   git add nova
   git commit -m "bump nova submodule to ${NEW_MAIN:0:7}"
   git push mini main
   git -C nova checkout work           # leave the user back on work
   ```

10. **Report**: new `origin/main` SHA, the published message, and the outer bump commit. Note that local `work` is unchanged — the user can keep adding messy commits on top.

## Guardrails

- Never `git push --force` to `origin`. If `origin/main` has moved unexpectedly between fetch and push (race), stop and ask.
- Never push `work` to `origin`. Never push `main` to `mini` (other than as `published-tip`).
- If the user cancels at step 6, leave the submodule on `work` with no changes; do not touch `published-tip`.
- After publish, `git log $ANCHOR..work` will be empty until the next messy commit. That's the signal the workflow is healthy.
