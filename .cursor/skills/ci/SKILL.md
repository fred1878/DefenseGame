---
name: ci
description: "DefenseGame GitHub Actions: verify + e2e on PRs, pages on main; knip and coverage only on runners."
disable-model-invocation: true
---

# /ci — what runs where

| Check | Local lean agent | PR `ci.yml` |
|-------|------------------|---------------|
| `npm run verify` | yes | partly (`typecheck:lean`, lint, checks, tests) |
| `npm run test:coverage` | needs `--with-coverage` setup | **yes** (`verify` job) |
| `npm run knip` | **never** | yes |
| Town atlas `--check` | no | yes |
| Playwright `e2e` | needs full install | yes (path-filtered on PRs) |
| Pages deploy | no | `pages.yml` on merge to `main` |

Workflow reference: [docs/CI_RELEASES.md](../../../docs/CI_RELEASES.md). Testing layers: [docs/TESTING.md](../../../docs/TESTING.md).

**Sim workflows** (`sim.yml`, `npm run test:sim`, `npm run sim:*`) are hand-dispatched / user-only — not CI gates.

Branch must be up to date with `main` before merge; `update-behind-prs.yml` can update auto-merge PRs when configured.