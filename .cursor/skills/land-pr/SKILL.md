---
name: land-pr
description: "End-to-end workflow to land DefenseGame changes on main via PR with verify, coverage when needed, and green CI."
---

# land-pr — ship through a pull request

Use this workflow when the task is to merge agent work to `main`.

## 1. Install (once)

```bash
npm run setup -- --with-tsc-biome --with-coverage
```

Never `npm ci` / `npm install`.

## 2. Branch from current main

```bash
git fetch origin main:refs/remotes/origin/main
git switch -c <branch> origin/main
```

## 3. Implement and validate

- Ordinary edits: `npm run verify`
- Any `src/**` change: `npm run test:coverage` and `npm run check:coverage`
- `public/data` or doc parity: `npm run docs:sync` && `npm run docs:check`
- Never run `npm run knip` locally

## 4. Push and open PR into `main`

Push the branch; keep it up to date with `origin/main` when the ruleset requires it. Required checks: **`verify`** and **`e2e`** (when triggered).

## 5. CI failures

Fix on the branch and push again. Lean trees cannot reproduce knip, atlas pack check, menu perf gates, or full Playwright — trust PR logs for those.

## 6. Merge

Squash-merge the PR after checks are green. Do not push merge commits directly to `main`. Pages updates automatically ([docs/CI_RELEASES.md](../../../docs/CI_RELEASES.md)).