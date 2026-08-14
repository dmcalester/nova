---
description: Review messy work history and publish a clean commit to GitHub via commit-tree (work and main never share commits)
allowed-tools: Bash, Read, Task
---

# /publish-nova

Publish pending work on `work` to `github.com:dmcalester/nova` as a single clean public-facing commit. `work` and `main` never share commits — `main` is rebuilt from `work`'s tree each publish via `git commit-tree`, with internal-only paths (`.claude/`) filtered out of what gets published.

## Anchors

- **`mini/published-tip`** — points at the `work` SHA at the time of the most recent publish. Used to scope the diff/log shown to the agent. Force-pushed at the end of each publish.
- **`origin/main`** — the public branch on GitHub. Each publish appends one commit on top of it.

If `mini/published-tip` does not exist (very first run after the shakedown), use `$(git rev-list --max-parents=0 work)` (the root commit) as the anchor.

## Steps

1. **Sanity checks.**
   - `git rev-parse --abbrev-ref HEAD` must be `work`. If not, stop.
   - `git status --porcelain` must be empty. If dirty, stop.
   - `git fetch origin` and `git fetch mini` to refresh.

2. **Determine the anchor:**
   ```bash
   if git rev-parse --verify mini/published-tip >/dev/null 2>&1; then
     ANCHOR=mini/published-tip
   else
     ANCHOR=$(git rev-list --max-parents=0 work)
   fi
   ```

3. **Show pending work:**
   - `git log --oneline $ANCHOR..work` — messy commits since last publish.
   - `git diff --stat $ANCHOR..work` — file-level summary.
   - If `git diff $ANCHOR..work` is empty, stop: nothing to publish.

4. **Delegate to `nova-publisher` subagent** via Task. Pass:
   - Output of `git log $ANCHOR..work` (with bodies).
   - Output of `git diff $ANCHOR..work`.
   - Note that the diff is authoritative; the log is for narrative context only.
   - Instruction: produce one Conventional-Commits message. Subject ≤ 72 chars. Body bullets describe the substantive changes since the last publish. No internal references, no co-author trailer.

5. **Present the proposed message** verbatim in a fenced block. Ask the user to confirm, edit, or cancel. **Never publish without explicit confirmation.**

6. **On confirm, build a filtered tree that excludes internal-only paths, then build the new main commit (no merge, no squash):**
   ```bash
   SCRATCH_INDEX=$(mktemp -t nova-publish-index)
   export GIT_INDEX_FILE="$SCRATCH_INDEX"
   git read-tree "$(git rev-parse work^{tree})"
   git rm -r -f --cached --ignore-unmatch .claude >/dev/null
   TREE=$(git write-tree)
   unset GIT_INDEX_FILE
   rm -f "$SCRATCH_INDEX"

   # sanity check before trusting it — must print nothing:
   git ls-tree -r "$TREE" | grep '\.claude' && echo "FAIL: .claude leaked into tree" && exit 1

   PARENT=$(git rev-parse origin/main)
   NEW_MAIN=$(git commit-tree "$TREE" -p "$PARENT" -m "<approved subject>" -m "<approved body>")
   git update-ref refs/heads/main "$NEW_MAIN"
   git push origin main
   ```
   The scratch index never touches the real `.git/index`, `HEAD`, or the working directory — `work` is completely undisturbed. `main`'s tree matches `work` exactly except for the excluded `.claude/` paths.

7. **Advance the published anchor on mini:**
   ```bash
   git push -f mini work:refs/heads/published-tip
   ```
   `published-tip` now equals the `work` SHA that was just published.

8. **Report**: new `origin/main` SHA and the published message. Note that local `work` is unchanged — the user can keep adding messy commits on top.

## Guardrails

- Never `git push --force` to `origin`. If `origin/main` has moved unexpectedly between fetch and push (race), stop and ask.
- Never push `work` to `origin`. Never push `main` to `mini` (other than as `published-tip`).
- If the user cancels at step 5, leave the repo on `work` with no changes; do not touch `published-tip`.
- After publish, `git log $ANCHOR..work` will be empty until the next messy commit. That's the signal the workflow is healthy.
- `remote.origin.push` is configured to only ever push `main` — a bare `git push origin` cannot leak `work`/`notes`/`time` by accident, but never override that with an explicit refspec.
