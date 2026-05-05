# Nova (private workspace)

Private working tree for the Nova Web Components project. Pushed only to the Mac mini.

## Layout

- `nova/` — submodule. The public library. Pushed to `github.com:dmcalester/nova` via `/publish-nova`.
- everything else — drafts, notes, design files, session logs, scratch. Mini-only. Messy commits OK.

## Remotes

| Tier   | Remote name | URL                                                    | What goes here          |
|--------|-------------|--------------------------------------------------------|-------------------------|
| Outer  | `mini`      | `dmac@prometheus.local:Developer/nova/nova-private.git`| Everything, sloppy OK   |
| Inner  | `mini`      | `dmac@prometheus.local:Developer/nova/nova.git`        | Messy `work` branch     |
| Inner  | `origin`    | `git@github.com:dmcalester/nova.git`                   | Clean `main` only       |

## Day-to-day

```bash
# outer repo: commit anything, anytime, any message
git add . && git commit -m "wip" && git push mini main

# submodule work: stay on `work`
cd nova
git add . && git commit -m "messy fix" && git push mini work

# publish to GitHub when ready
cd ..
/publish-nova
```

`/publish-nova` delegates to the `nova-publisher` subagent, which reads `origin/main..work`, proposes a clean Conventional-Commits message, and (on confirm) squash-merges into `main` and pushes to GitHub.
