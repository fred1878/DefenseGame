---
name: open-pr
description: "Open or update a PR into main after pushing a branch; required checks are verify and e2e."
disable-model-invocation: true
---

# /open-pr — pull request checklist

1. Refresh base if needed: `git fetch origin main:refs/remotes/origin/main` and merge or rebase onto `origin/main`.
2. Push: `git push -u origin <branch>`.
3. Open a PR **into `main`** (protected — no direct pushes).

**Required checks on the PR head:** `verify` and `e2e` (see [docs/CI_RELEASES.md](../../../docs/CI_RELEASES.md)).

Before pushing when **`src/**`** changed:

```bash
npm run test:coverage && npm run check:coverage
```

Lean workspaces cannot run knip, town atlas packer, menu build counters, production `npm run build`, or full Phaser scene coverage — those run in CI.

Squash-merge is the usual project preference once checks are green and review is satisfied.