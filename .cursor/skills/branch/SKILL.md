---
name: branch
description: "Cut a fresh feature branch from current origin/main using the project's fetch refspec."
disable-model-invocation: true
---

# /branch — refresh main and create a branch

`git fetch origin main` only updates `FETCH_HEAD`; **`origin/main` stays stale**. Always fetch into the remote-tracking ref, then branch:

```bash
git fetch origin main:refs/remotes/origin/main
git rev-parse --short origin/main FETCH_HEAD   # should match
git switch -c <branch> origin/main
```

Use the project's branch naming policy for agent work (for example `cursor/<topic>-<suffix>`).

Do **not** commit on `main`. Land changes with a PR ([docs/CI_RELEASES.md](../../../docs/CI_RELEASES.md)).