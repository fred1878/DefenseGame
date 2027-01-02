# Agent entrypoint

## Install: run exactly this, once

```bash
npm run setup -- --with-tsc-biome
```

**Never run** `npm ci`, `npm install`, or `npm install --no-save typescript @biomejs/biome` (or any `npm install` after setup). The command above already installs TypeScript (locked 5.9.3) and Biome (2.6.9). `CI=true` does not make those safe.

Then: `npm run dev`, `npm test`, `npm run perf`, `npm run build:app`, `npm run typecheck` (full `tsconfig.json` in CI, `tsconfig.lean.json` here), `npx biome check --error-on-warnings <files>`. Details: [.cursor/rules/install.mdc](./.cursor/rules/install.mdc).

**CI's gate is `npm run test:coverage`, not `npm test`.** The `verify` job runs `test:coverage` (thresholds in `vitest.config.ts`) plus `knip`; `npm run verify` and `npm test` run neither. To run that gate here, add coverage to the lean tree once:

```bash
npm run setup -- --with-tsc-biome --with-coverage
npm run test:coverage
npm run check:coverage    # new-module floor: a new src/** module needs 100% lines
```

Anything that adds or changes `src/**` should run `test:coverage` before pushing: new modules count toward the global floors even when nothing imports them, and a test can be green in CI for a reason (or skip) that a local run does not reproduce.

## Landing changes: open a PR

`main` is protected by a ruleset: a pull request is required, **`verify`** and **`e2e`** must be green, and the branch must be up to date. Direct pushes to `main` (including from agents) are rejected. Keep the lean install above — the full gate runs on the PR.

**Refresh `main` first.** `git fetch origin main` writes only `.git/FETCH_HEAD` — it does not move `origin/main`, so a branch cut from `origin/main` can start days behind the real `main` and every diff and merge looks wrong. Fetch into the remote-tracking ref explicitly (this works whether or not the clone has a fetch refspec):

```bash
git fetch origin main:refs/remotes/origin/main
git rev-parse --short origin/main FETCH_HEAD   # same commit: origin/main is current
git switch -c <branch> origin/main
# ... commit ...
npm run test:coverage && npm run check:coverage   # when src/** changes
git push -u origin <branch>                      # then open a PR into main
```

Everything the lean tree cannot run or check (`knip`, the town atlas packer, the menu build counters, the production build, the real-Phaser coverage of `*.scene.test.ts`) runs in the PR's `verify` job. Do not push a merge commit to `main`; merge the PR instead so those checks gate it. See [docs/CI_RELEASES.md](./docs/CI_RELEASES.md).

Read **[docs/AGENTS.md](./docs/AGENTS.md)** for architecture, data formats, and implementation order.

Release and CI: **[docs/CI_RELEASES.md](./docs/CI_RELEASES.md)**.

## Cursor entrypoints (`.cursor/`)

Project-local skills, subagents, and shell hooks. Existing **`.cursor/rules/*.mdc`** are unchanged.

| Kind | Invoke | Path |
|------|--------|------|
| Slash skills (user-only) | `/setup`, `/branch`, `/verify`, `/sync-docs`, `/open-pr`, `/play`, `/capture-ui`, `/ci`, `/add-enemy`, `/add-spell`, `/author-night` | `.cursor/skills/<name>/SKILL.md` |
| Workflow skills (agent may apply) | `land-pr`, `edit-game-data`, `save-migration`, `add-talent-node` | `.cursor/skills/<name>/SKILL.md` |
| Subagents | `/data-auditor`, `/ui-reviewer` | `.cursor/agents/*.md` |
| Shell guard | (automatic on shell tools) | `.cursor/hooks.json` → `.cursor/hooks/guard-shell.py` |

Slash skills set `disable-model-invocation: true` so only you trigger them. The hook **denies** `npm ci`, `npm install`, and `npm run knip`; **asks** before `test:sim` and `sim:*` scripts. Economy sim is not a slash skill (`/sim` intentionally omitted).

**knip is CI-only.** Do not run `npm run knip` in agent sessions; the `verify` job in `.github/workflows/ci.yml` runs it. `npm run verify` does not include it.

**The economy sim is opt-in.** Nothing schedules it: the only workflow that runs it is the hand-dispatched `sim.yml`, and you should not run `npm run test:sim`, `npm run sim:economy`, `npm run sim:bands`, `npm run sim:fights` or `npm run sim:structures` unless the user explicitly asks for a sim run. Prefer `npm run sim:economy` only when a task is about balance tuning, and send big sweeps to `sim.yml` rather than an agent container.
