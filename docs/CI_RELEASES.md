# CI and releases

## Play the game (URL)

This is a **web game** — players open a link in the browser (phone or desktop). A new deploy is picked up via `version.json` the next time the game is opened.

| What | URL |
|------|-----|
| **Latest on `main`** (after merge + Pages deploy) | https://fred1878.github.io/DefenseGame/ |
| **Local dev** | `npm run dev` → http://127.0.0.1:5173 |

**One-time repo setup:** **Settings → Pages → Build and deployment → Source: GitHub Actions**.

Every merge to `main` runs **`pages.yml`**, which builds and publishes `dist/` to GitHub Pages. Share that single link; it always reflects the latest `main` build.

### Browser cache on each deploy

- JS/CSS files use **content hashes** in filenames (Vite default).
- Each CI/Pages build sets **`VITE_BUILD_ID`** to the git commit SHA and writes **`version.json`**.
- On load, the game fetches `version.json` with `cache: 'no-store'`; if it differs from the embedded id, it **reloads once** with `?b=<sha>` so players pick up the new bundle without a manual hard refresh.
- `index.html` includes **no-cache** meta tags to reduce stale HTML shell caching (GitHub Pages does not allow custom `Cache-Control` headers).

---

## Workflows

| Workflow | Trigger | Purpose |
|----------|---------|---------|
| `ci.yml` | PR to `main` (**the gate**), push to `main` (post-merge check) and **workflow_dispatch** (to run it on a branch by hand) | `verify` and a small `static` (typecheck + lint) always; conditional `e2e` shards need only `static`, so they run alongside `verify` and build their own `dist` (path filter on PR and dispatch; on `main` only after conflict-resolution merge) |

**CI dependency caching:** `setup-node` caches **npm** (`~/.npm`) in both jobs. The **e2e** job also caches Playwright **browser binaries** under `~/.cache/ms-playwright`, keyed by runner OS plus `package-lock.json` (so the resolved `@playwright/test` version). `npx playwright install --with-deps chromium` still runs each time; on a cache hit it skips re-downloading browsers.
| `pages.yml` | Push to `main` | Publish playable site |
| `perf-live-origin.yml` | **workflow_dispatch**, and a pull request that changes the workflow file or `scripts/perf/load-audit.mjs` | Run `scripts/perf/load-audit.mjs --origin <deployed url>` on a runner with Playwright Chromium (the agent container has none), so the live Pages link is measured end to end: boot marks, bytes to Town, and the per-request wait and connect cost. No build, no `dist`. Uploads `perf-live-origin` (the run JSONs and the printed log) for 7 days |
| `sim.yml` | **workflow_dispatch** | Run the economy sim on a runner (runs, seed, strategy, jobs, optional band-tolerance reseeds, and optional `model`/`--set` overrides) and upload `sim-output/` as the `economy-sim` artifact. With **write_baseline** ticked it also rewrites `docs/sim-baselines/economy.json`, landing the result on the branch tip when the branch accepts a push or, on a code branch and on `main` (which requires a pull request), on the shared `sim/results` branch and its one pull request against `main` (each run adds its result to the branch, merging `main` when either moved, and rewrites the pull request) |
| `cleanup-artifacts.yml` | **schedule** (daily 03:37 UTC) and **workflow_dispatch** | Delete the artifacts that declare a 3-day retention once they are older than 3 days (`vitest-coverage`, `scene-snapshots`, `playwright-report-shard-*`), but keep the newest copy of each for the head commit of an open pull request, so a PR that stays open a week still has its red run's evidence. The 7-day results (`economy-sim`, `e2e-adapter-coverage`, `mutation-report`, `menu-performance`, `menu-performance-trend`, `perf-boot-ab`, `perf-boot-ab-parity`, `perf-ui-parts-ab`, `perf-live-origin`) expire on their own, and the `github-pages` payload is not on the list: it keeps 1 day by the Pages action's own default and `pages.yml` deletes it after the deploy. Every run writes the stored total and the eight largest names to its job summary. When the total passes `warn_gib` (2 GiB by default), the job opens an issue titled `Actions artifact storage past the warning line` with the stored total and the largest names, or comments on the open issue if one exists, and then fails so GitHub sends the workflow failure notice; a `dry_run` reports the total and stays green, with no issue and no failure. A leak therefore reaches a person by notification instead of only on the billing page. Actions storage is billed on total bytes, and CI used to upload coverage and snapshots on every run: 3,100 artifacts reached 6.3 GiB on 12 Dec 2026. Neither is uploaded now unless a step failed. The `fight-model-*` corpus and release files are never deleted. Dispatch it with `dry_run` first |
| `update-behind-prs.yml` | **schedule** (every 15 min) and **workflow_dispatch** | Merge `main` into every open, non-draft PR that has auto-merge enabled, is behind, and has green checks (`PUT /repos/{owner}/{repo}/pulls/{n}/update-branch`), so auto-merge is not blocked by an out-of-date branch. Needs the **`AUTO_UPDATE_TOKEN`** secret (see below) |

**Town atlas drift:** the `verify` job also installs `scripts/requirements.txt` and runs
`python scripts/build-town-iso-assets.py --check`, which fails when the committed lit atlas differs
from a fresh `--add` build (see [TOWN_ART.md](./TOWN_ART.md)).

`verify` then runs `npm run typecheck:lean`, which maps the `phaser` import to `types/lean/phaser.d.ts`: a Phaser name missing from that stub fails the check instead of only breaking the lean tree.

The `verify` job also writes the coverage table — the four gated metrics, their floors and any breach — into the run's **job summary** (`scripts/coverage-job-summary.mjs`), so a red `test:coverage` is diagnosable without opening the job log. CI uploads Actions artifacts: **`vitest-coverage`** (only `coverage/coverage-summary.json`, 16 KiB zipped, 190 KiB open) and **`scene-snapshots`** (both from `verify`, only when `test:coverage` failed, retained 3 days) — the summary is written even when a test fails, because `vitest.config.ts` sets `coverage.reportOnFailure`, **`economy-sim`** (only from a hand-dispatched `sim.yml` run, retained 7 days), **`fight-model-<task>`** (only from a hand-dispatched fight-model run, retained 90 days: it is the reusable fight corpus `fight_corpus` replays) and **`playwright-report-shard-<n>`** (only `playwright-report/report.json`, about 120 KiB, on an e2e failure, retained 3 days). Each upload is gated on its own step's `outcome`, so an earlier red step uploads nothing. **`github-pages`** is the site payload (about 5.5 MB, one per push to `main`): the Pages action keeps it 1 day, and `pages.yml` deletes it as soon as the deploy finishes, because 30 copies were 165 MB of the stored total on 14 Dec 2026. `verify` runs `npm run check:artifacts` (also part of the local `npm run verify`), which fails when an upload step declares no retention, repeats a name (a second upload with the same name is refused, so its files never arrive) or keeps 3 days without being on the cleanup list. A full Playwright report was 23 MiB a shard (one trace zip is 9.3 MiB) and a full coverage report 4.3 MiB: reproduce either locally with `npm run test:e2e` or `npm run test:coverage` rather than paying for it in storage. Storage is billed on the total, so `cleanup-artifacts.yml` deletes the ephemeral ones again once they pass 3 days, except one copy per name for the head of an open pull request. The other workflows follow the same rule: **`e2e-adapter-coverage`** (`quality.yml`, `coverage/adapters/coverage-summary.json`), **`mutation-report`** (`quality.yml`, one JSON), **`menu-performance`** and **`menu-performance-trend`** (`menu-audit.json` + `menu-audit.md`), and **`perf-boot-ab`** (the run JSONs and `boot-ab.md`, 37 KB zipped; its two parity PNGs and their diff image, 2.15 MB, are uploaded as `perf-boot-ab-parity` only when the parity check failed) keep 7 days, as do **`perf-ui-parts-ab`** (`perf-ui-parts-ab.yml`: the twenty run JSONs, `boot-ab.md` and its JSON twin, 38 KB zipped) and **`perf-live-origin`** (`perf-live-origin.yml`: the run JSONs and `log.txt`, 5.6 KB zipped). A default dispatch of `perf-boot-ab` uses `baseline_ref: 435622b00`, the commit before the atlas repack. A whole coverage folder is ~4 MiB and a whole menu-audit folder 3.6 MiB, mostly HTML and `.cpuprofile` files whose numbers are already in the uploaded JSON or markdown. `sim.yml` and `regen-mobilerpg-spell-assets.yml` upload their product (the sim's saves and report, the spell PNGs) and `pages.yml` its deploy payload, so those stay whole. Hosting is **Pages**.

**The economy sim is not a CI gate.** Nothing runs it on push or on a schedule, and `npm run verify` never touches it. When a sim run is explicitly requested, either run it locally or dispatch **`sim.yml`** (Actions → *Simulation sweeps* → *Run workflow*, mode `economy`) and download the `economy-sim` artifact — the workflow exists because a full sweep can exhaust an agent container (see [ECONOMY_SIM.md](./ECONOMY_SIM.md)).

**Sim results land on the branch, or through a pull request.** A result step commits on the fetched branch tip, so its diff is only the files it recorded, and pushes straight to the branch when it accepts one. It never commits to a code branch: a bot commit there would be a feature pull request's head with no checks run on it, so a run dispatched on a feature or fix branch lands its result on the shared `sim/results` branch instead. `main` requires a pull request, so a rejected push takes the same route. That branch keeps one commit per landing and its pull request targets `main`, not the branch the run played on, so merging (then deleting) that branch leaves the result pull request open: a run adds its result on top of the branch (merging `main` in when either moved) instead of replacing it, so a later run cannot erase an earlier run's files, and the same pull request collects every landing. **`AUTO_UPDATE_TOKEN` is required for a landing to merge**: a fine-grained PAT on this repository with *Contents: read and write* and *Pull requests: read and write*. With it the pull request is opened like any other and starts its own `verify` and `e2e`. Without it the pull request is opened with `GITHUB_TOKEN`, GitHub runs no workflow for an event that token created, and the ruleset counts no checks for it. Starting a run some other way does not help: the ruleset accepts only the checks of a pull request event, and a probe on PR #780 left the merge refused with **2 of 2 required status checks are expected** while a dispatched `verify` and `e2e` on the same head were green. The landing therefore starts no run of its own — it would show checks nobody can merge on and cost a full `verify`. Instead the result step fails with an error that names the secret, so a green sim job never reads as a mergeable landing. Close and reopen the pull request to start countable checks by hand, or set the secret.

---

## Day-to-day development

**PRs are the CI gate.** `main` has a ruleset (**PR gate for main**) that requires a pull request, a green **`verify`** check and a green **`e2e`** check, plus an up-to-date branch; direct pushes, force pushes and branch deletion are blocked. The heavy work — the full toolchain, `knip`, the town atlas check, coverage, the menu counters and the production build — runs on GitHub runners, so a **lean local tree is expected** (`npm run setup -- --with-tsc-biome --with-coverage`).

1. Refresh and branch from `main`, commit there: `git fetch origin main:refs/remotes/origin/main` then `git switch -c <branch> origin/main`. A plain `git fetch origin main` updates only `FETCH_HEAD`, so `origin/main` stays stale and a branch cut from it starts behind the real `main`. Never commit or push on `main`.
2. Push the branch and open a PR into `main`.
3. Let **`verify`** run on the PR head; **`e2e`** also runs when gameplay paths change (see `docs/TESTING.md`). A red check means fix on the branch and push again — the ruleset will not merge it.
4. Merge the PR. The post-merge `ci.yml` run and **Pages** then update the public link within a few minutes.

Because the branch must be up to date, GitHub re-runs the checks when `main` moves — and it does not move the branch for you: a PR that falls behind waits until its branch is updated. **`update-behind-prs.yml`** does that every 15 minutes for PRs that have auto-merge enabled, are behind and have green checks (`PUT /repos/{owner}/{repo}/pulls/{n}/update-branch`), so auto-merge does not stall on it. That job authenticates as the **`AUTO_UPDATE_TOKEN`** secret — a fine-grained PAT on this repository with *Contents: read and write* and *Pull requests: read and write* — because a branch update pushed with `GITHUB_TOKEN` does not run the PR's CI (the `synchronize` runs it starts wait for manual approval), which would leave the new head without the required checks. Until the secret exists the workflow only reports what is waiting; **Update branch** in the PR still works by hand. GitHub's **merge queue**, which would sync and retest entries in order, is only offered to organization-owned repositories: this one belongs to a personal account, so the `merge_queue` rule is rejected by the API. `ci.yml` already listens for `merge_group`, so enabling a queue after a move to an organization needs no workflow change. Re-running the checks on the merged tree is what catches a PR that merges cleanly but breaks it (two green branches with a semantic conflict) before it lands.

---

## Vite base path

Production (Pages) builds use base `/DefenseGame/` for GitHub Pages project sites. Dev uses `/`. Override with `VITE_BASE` if you change hosting.

---

## Required checks for agents

On a low-resource or agent session, run **`npm run setup -- --with-tsc-biome`** once, then `npm test` (and `npm run perf` when investigating performance). Never run `npm ci`, `npm install`, or `npm install --no-save typescript @biomejs/biome` after setup. `npm run verify` runs on that lean tree; `npm run build` still needs the full toolchain (`DEFENSEGAME_FULL_INSTALL=1 npm install --include=dev`) because it runs plain `tsc -b` — on the lean tree build the bundle with `npm run build:app`. Workflows run `npm ci --include=dev`: `.npmrc` sets `omit=dev`, so every new workflow install step must pass `--include=dev` too.

CI uses Node **24** (`.nvmrc`) on **`ubuntu-24.04`** runners (`ci.yml` jobs).
