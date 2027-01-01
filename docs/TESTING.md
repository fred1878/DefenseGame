# Testing — DefenseGame

## Low-resource / agent setup

Agents and low-resource VMs: run **`npm run setup -- --with-tsc-biome --with-coverage`** once, then `npm test`, `npm run test:coverage` or `npm run perf`. Never run `npm ci`, `npm install`, or `npm install --no-save typescript @biomejs/biome` after setup. Playwright needs the full toolchain (`DEFENSEGAME_FULL_INSTALL=1 npm install --include=dev`, big machines only); coverage is lean-addable with `--with-coverage` (extras persist on a re-run; `rm -rf node_modules` and set up again to drop one). GitHub Actions jobs run `npm ci --include=dev` (`.npmrc` sets `omit=dev`, so a plain `npm ci` would skip Playwright, webpack, knip and coverage).

## Layers

**CI's gate is `npm run test:coverage`, not `npm test`.** The `verify` job runs `typecheck`, `lint`, `knip`, `check:arch`, `check:complexity`, `check:data`, `check:artifacts`, `check:shared-state`, `check:coverage-ignores`, `test:coverage`, `test:isolation -- --seed 4242` and the build; `npm run verify` runs everything except `knip`, coverage and isolation. A local `npm test` can therefore be green while CI fails on a coverage floor: new `src/**` modules count toward the thresholds in `vitest.config.ts` even when no test imports them. Run `npm run test:coverage` before pushing anything that adds or changes `src/**` (lean tree: `npm run setup -- --with-tsc-biome --with-coverage`).

| Command | What it runs |
|---------|----------------|
| `npm run verify` | Local inner loop: `typecheck` (src + configs on the lean tree, src + e2e + configs in CI) → `lint` → `check:arch` → `check:complexity` → `check:data` → `check:artifacts` → `check:shared-state` → `check:coverage-ignores` → Vitest |
| `npm run lint` | `biome check`: lint + formatting; warnings fail too (`--error-on-warnings`) |
| `npm run knip` | Unused files / exports / deps (config: `knip.json`). **CI only** — the `verify` job runs it; don't run it in agent sessions and it is not part of `npm run verify`. |
| `npm run check:arch` | Runtime import cycles + folder layer rules in `src/` (`scripts/check-architecture.mjs`). Fails on new debt and on fixed debt still listed in `scripts/data/architecture-baseline.json`; refresh with `node scripts/check-architecture.mjs --update-baseline` after removing debt. The baseline has been **empty** since refactor phase P1 and `--update-baseline` can only remove entries, so any new cycle or layer violation fails the gate. |
| `npm run check:complexity` | Complexity ratchet: functions at or above **20** per file may only go down (`scripts/check-complexity.mjs`, baseline `scripts/data/complexity-baseline.json`). Part of `verify` and CI; the PR job measures only the files it changed (`--changed=<base sha>`) |
| `npm run check:data` | `public/data/*.json` through the Config Studio validator (`scripts/check-config-data.mjs` → `tools/config-editor/public/validate.js`): every reference between files, a shop's `levels` against `buildings.costByLevel`, the boot checks for enemies/structures/buildings, and a file that will not parse. Rules only — no game boot — so it runs before `npm ci`. Part of `verify` and CI |
| `npm run check:artifacts` | Actions artifact policy on `.github/workflows/*`: every upload declares a numeric `retention-days`, its name or `${{ ... }}` template is in the explicit allowlist in `scripts/check-artifact-retention.mjs` and stays within that type's retention ceiling, no workflow repeats a name or template (a second upload fails with 409 Conflict), and `cleanup-artifacts.yml`'s PRUNE list matches every 3-day artifact with no stale entry. Static file read, no network. Part of `verify` and CI |
| `npm run check:shared-state` | Module-level state audit: every `src/**` module with top-level mutable state (`let`/`var`, empty maps/sets/objects/arrays) must be imported and used in `src/test/bootPublicConfig.ts` (directly or through a `reset*`/`clear*` helper it calls) or listed with a reason in `scripts/data/shared-state-allowlist.json` (stale entries fail). Part of `verify` and CI |
| `npm run check:coverage-ignores` | Inline `v8 ignore` audit: every coverage pragma in scanned `src/**` must be listed with a reason in `scripts/data/coverage-ignores.json` (stale rows fail). Prefer tests over new pragmas. Part of `verify` and CI |
| `npm run check:coverage` | New-module floor: every `src/**` module must be listed in `scripts/data/coverage-baseline.json`, and a module that is not listed (i.e. new) must reach **100%** lines. Needs a `coverage/` report first, so it runs right after `test:coverage` in CI |
| `npm run coverage:gaps` | Ranks uncovered branches by how many modules import the file that contains them (needs `coverage-final.json` from `test:coverage`). Pick the next test by weight instead of by whichever file a report lists first; `--limit N`, `--json` |
| `npm run coverage:gaps:extra` | The same ranking for **partly** covered branches: an `if` whose `else` never runs has hits `[1, 0]`, which `coverage:gaps` skips, so this report counts each un-hit path instead. Same weight (paths × (1 + importers)), `--limit N`, `--json`. It also prints a table of each area's branch total (global, save, combat rules, gear, talents, defense scenes, ui, DataStore, economy policy) against its floor from `vitest.config.ts`, and the number of points above or below it. Needs the same `coverage-final.json` |
| `npm run test:mutation` | Focused mutation run on nine high-value modules. Changes one comparison or boolean at a time and checks that the module's tests fail. Twice a day and by hand in `.github/workflows/quality.yml`, never a PR gate |
| `npm run check:adapters` | Coverage floor for the three E2E-only defense adapters, measured by their own run (`vitest.adapters.config.ts`). Twice a day and by hand in the same workflow |
| `npm run test:isolation` | Shared suite with files and tests shuffled in one worker across fixed seeds 4242, 1 and 2 plus a rotating seed, catching module state left behind between test files. `-- --seed N` runs one seed. PR `verify` runs seed 4242; the full set runs twice a day and by hand in `.github/workflows/quality.yml` |
| `npm run test:isolation:repeat` | The stateful key files in one worker with every test repeated (`--repeats 1`), so state that survives a second run in the same process fails. Twice a day and by hand in the same workflow |
| `npm run format` | Biome formatter; run it when `lint` reports formatting |
| `npm run test` | Vitest unit + integration (`src/**/*.test.ts`, excluding the advisory economy-sim suite), plus real-Phaser scene tests (`src/**/*.scene.test.ts`, project `scenes`) |
| `npm run test:sim` | The economy simulator's own suite (`src/sim/**/*.test.ts`, config `vitest.sim.config.ts`). **Advisory, never part of `verify`** — see below |
| `npm run test:coverage` | Vitest with `@vitest/coverage-v8` (HTML under `coverage/`). **This is CI's gate** — `npm test` and `npm run verify` do not run it |
| `npm run test:coverage:shard` | One Vitest shard with blob reporter + coverage (CI `verify-vitest` jobs; pass `-- --shard=i/N`) |
| `npm run test:coverage:merge` | Merge CI blob reports from `.vitest/blob/` and enforce coverage thresholds (CI `verify` job) |
| `npm run build:e2e` | Production bundle with `VITE_E2E=true` (test hooks enabled) |
| `npm run test:e2e` | Playwright browser suites (`e2e/`) |

**The economy sim is not a gate, and it is opt-in.** `src/sim/**` tests describe the balance (win rates, what each strategy buys, how much gold a night is worth), so they live in `vitest.sim.config.ts` and run with `npm run test:sim`. A failed sim run means "the sim says the balance moved" — a warning to read, not a build to fix. `npm run verify` never runs it, and **no CI workflow runs it automatically** — the only runner is the hand-dispatched `sim.yml` (Actions → *Simulation sweeps* → *Run workflow*), which exists because a full sweep can exhaust an agent container: run `test:sim` or any `sim:*` script only when the user explicitly asks for a sim run. Keep game-behaviour assertions that must never drift in the normal suite; keep anything that depends on the tuned numbers in the sim suite.

The **`e2e`** shards **do not wait for `verify`**: they need `changes` plus the small `static` job (`typecheck` + `lint`), so they run **alongside** the coverage/knip/atlas/menu-counter work and each shard builds its own `dist` (`build:app` with `VITE_E2E=true`, about a second). `verify` keeps its own `typecheck` and `lint` so the required check stands alone. Each job still has its own `npm ci --include=dev`. When e2e is skipped, the e2e job is a single skip step (still green).

| Job | Steps |
|-----|--------|
| `changes` | Path filter + (on `main` only) conflict-merge detection → `run_e2e` |
| `static` | `typecheck` + `lint` only. The gate the e2e shards wait on |
| `verify` | Aggregator (required check name): merges three parallel `verify-vitest` shards (`test:coverage:shard` + blob reports), then `check:coverage`, `perf:menus:check`, and `build:app`. Parallel siblings: `verify-preflight` (`check:data`, `check:artifacts`), `verify-checks` (typecheck, lint, knip, atlas, arch/complexity gates), `verify-isolation` (`test:isolation -- --seed 4242`), and `verify-vitest` (matrix `1/3`–`3/3`) |
| `e2e` | Starts after `static`, in parallel with `verify`. When `run_e2e`: each shard runs `build:app` with `VITE_E2E=true` for its own `dist`, then Playwright (Chromium). Otherwise one skip step (job still green). |

**When Playwright runs**

| Event | E2E |
|--------|-----|
| **PR → `main`** | Only if the diff touches gameplay paths (`src/`, `e2e/`, `public/`, `index.html`, Vite/TS/Playwright config, `package*.json`). Docs / other `.github/workflows` → skipped. |
| **Merge queue (`merge_group`)** | Inert today: GitHub only offers merge queues to organization-owned repositories, and this one belongs to a personal account. The trigger is in place so a queue, if the repo ever moves, retests each entry with the same path filter as its pull request. |
| **Push to `main`** | Only if paths match **and** the commit is a **merge commit that resolved conflicts** (auto-merge tree ≠ landed tree, or `merge-tree` reports conflicts). Clean squash/merge → skipped on `main`. |

**Decision (5 Dec 2026): `main` does not re-run e2e after a clean PR merge.** A squash or rebase merge lands exactly the tree the PR's required `e2e` check already ran — #496 landed as `e65e094d` with tree `22d8d1d4…`, identical to the PR head `3e343a0e…` that passed all four shards — so a post-merge run would spend four runners and ~2.5 minutes re-testing the same bytes. The conflict-merge path stays because a manual resolution is the one landing whose tree no check has ever seen. This holds while the ruleset keeps requiring an up-to-date branch: a base that moved after the PR's last run would make the landed tree differ from the tested one. Revisit if merges ever land content that exists only on the merge commit.

Wall-clock time is roughly **`max(verify, e2e)`** when e2e runs, because the shards overlap `verify`; doc-only PRs are usually **`verify` only** (plus the short `static` job).

**One measured pair (3 Dec 2026).** The first PR to run the shards on this layout, #436 (run `47104709436`), against the last run before the change (`46985475280`):

| | `46985475280` (before) | `47104709436` (after) |
|---|---|---|
| shards start | 115 s after `changes` starts (it waits for `verify`) | 56 s after `changes` starts, 59 s earlier (it waits for `static`) |
| shard wall clock | 155 / 142 / 113 s | 98 / 192 / 118 s |
| `Playwright e2e` step | 135 / 101 / 87 s | 80 / 165 / 83 s |
| `dist` build (per shard) | none — one `dist` from `verify` | 1 s |
| run total | 279 s | 254 s |

`verify` took 102 s before and 73 s after, `static` 33 s, so the wait removed is bounded by about `verify − static` (69 s on this pair), not by `verify` alone. One shard also landed on a slow runner here (165 s of Playwright where that slot took 101 s before), which ate most of the gain. Different commits and a single sample: read the shards starting earlier as the durable result, and treat any "saves N seconds" figure as run-dependent.

**Menu open cost.** `verify` also runs `npm run perf:menus:check`: the headless build benchmark with `MENU_BENCH_GATE=1`, which fails when a Town menu (save slots, gear bag, talents, spell sort, shops, endless / wave planner rosters, or the night report's Overview / Damage / Spells / Field board) builds more `objects` / `texts` / `labels` / `textures` / `icons` than `scripts/data/menu-build-baseline.json` allows (see [MENU_PERF.md](./MENU_PERF.md)). It takes about a second and never reads the millisecond columns. What it cannot see — Phaser text shaping, GPU texture uploads, tap→frame — is measured by `scripts/perf/menu-audit.mjs`: `menu-performance.yml`, run by hand when a menu change needs a before/after (it is not a PR check), and `.github/workflows/menu-perf-trend.yml` daily at DPR 3 (trend only, no gate, results in the job summary and a 7-day artifact that holds only `menu-audit.json` and `menu-audit.md`).

**Job failure:** a failure in `static` (`typecheck` / `lint`) skips the e2e shards; a failure in `verify`'s later steps no longer stops them, so a verify-red PR still runs the shards and reports red on both checks. A failure leaves the workflow at conclusion **failure**, not self-cancelled. PR pushes use workflow **concurrency** (`cancel-in-progress`) to drop superseded runs on the same PR.

Local inner loop: `npm run verify` (`typecheck` + `lint` + `check:arch` + `check:complexity` + `check:data` + `check:artifacts` + Vitest). The full gate (`knip`, the town atlas check, coverage, the menu counters, the build) runs on **GitHub runners in the PR's `verify` job** — `main` only accepts PRs with green `verify` and `e2e`, so a lean local run plus that PR check is the expected loop. Before a merge-ready PR you can still run `npm run build` locally, and when gameplay paths change `npm run build:e2e && npm run test:e2e`.

## Debug menu checklist (cheat rows)

Use this when adding or reordering **CHEATS** rows, or before merging a debug-menu PR.

| Step | Command / action |
|------|------------------|
| Layout still fits 540×1200 | `npm test -- src/debug/debugMenuLayout.test.ts` (uses `debugMenuItems()`; footer stays on screen) |
| Town debug sheet controls | `npm test -- src/scenes/SetupAndDebugScenes.scene.test.ts` (toggle/segment/info sweep; must not tap **Close** early) |
| Sandbox preset wiring | `npm test -- src/debug/debugPresets.test.ts` |
| Ignore-aggro AI contract | `npm test -- src/ai/brainShared.test.ts` (`ignorePlayerAggro` describe) |
| Combat cheat flags | `npm test -- src/debug/debugCombat.test.ts` |
| Save round-trip | `npm test -- src/debug/saveDebugSettings.test.ts` |
| Branch current with `main` | `git fetch origin main:refs/remotes/origin/main` and merge or rebase before merge (ruleset requires up-to-date + green **verify** and **e2e**) |
| Optional smoke | Town → Debug → **Sandbox night** → start a night: gold free, spells spammable, enemies ignore you, wall bar stable; structures still take damage |

Automated coverage beats manual tap-through when the scene test is green; run the optional smoke only when cheat **behavior** changed, not for copy-only edits.

## E2E gate

Hooks activate when **either**:

- Build-time `VITE_E2E=true`, or
- Runtime query `?e2e=1`

`ensureFreshBuild()` **skips** cache-bust reload in e2e mode so Playwright does not lose `?e2e=1`.

### `window.__DEFENSEGAME_E2E__`

| Field | Meaning |
|-------|---------|
| `ready` | Town or Defense scene is interactive |
| `scene` | Active Phaser scene key |
| `assetsLoaded` | Combat FX textures present after Boot |
| `player` | World position in Defense |
| `flags` | Scenario markers (e.g. `meleeFxSpawned`) |
| `api` | Input / save helpers (see below) |

Save in e2e mode uses `localStorage` key **`defensegame-e2e-save`** (cleared in specs).

### API (`__DEFENSEGAME_E2E__.api`)

- `startNight()`, `setStick(dx, dy, ms?)`, `clearStick()`
- `tapMelee()`, `tapRanged()`, `castSpell(slot)` — `tapMelee()` keeps the
  facing that movement left on the hero (it never turns the hero east); with no
  enemy on the field it spawns one 48 units in front along that facing
- `getSave()` / `setSave(partial)`
- `setDefenseWallHp(hp)` / `clearDefenseWallHpOverride()` — wall HP pin that
  survives the night start (the frame tick keeps it from dropping), for
  captures of a settled crowd against a wall that holds
- `spawnTestEnemy()`, `setGodMode()`, `damagePlayer()`, `killAllEnemies()`, `forceWinNight()`
- `textureLoaded(key)`, `getAttackPhase()`, `getMeleeSwingCount()`, `getProjectileCount()`, `sampleFps(seconds?)`
- `getMeleeSwingCount()` is a monotone swing counter: a slow frame cannot hide a
  swing from it, unlike the `attackPhase` snapshot
- `getUiTapTargets()` / `isUiButtonPressed(testId)` — canvas tap centers and press-scale state

DOM mirror for Playwright: hidden `[data-testid="start-night"]` button (e2e only).

E2e runs use `game.loop.timeScale = 2` to shorten combat timings.

### Run seed (`?seed=<number>`)

Every gameplay roll (crits, procs, FX jitter, sound variation) draws from one
seeded stream (`gameplayRandom()` in `src/core/rng.ts`), seeded at boot from
`SaveGame.runSeed`. `?seed=1234` plays with that seed and writes it into the
save, so a bug report that quotes the debug menu's **Run seed** can be replayed
exactly. E2E's fixed-step driver re-seeds the same stream, so a replay and a
`?seed=` session agree.

### Manual return path (`?manualReturn=1`)

Golden-path specs auto-skip to Town after night end. UX specs add `manualReturn=1` (or `api.setManualReturnToTown(true)`) so **Return to town** stays visible until tapped.

### DOM mirrors + canvas taps

Hidden `[data-testid]` buttons track combat UI centers from `api.getUiTapTargets()` / `api.syncDomMirrors()`. Prefer **canvas** `tap()` at those coordinates for real Phaser pointer input; DOM mirrors are a stable fallback.

## Vitest data fixtures

**Do not assert gameplay tuning from shipped `public/data/*.json` in unit tests.** Balance numbers change often; Vitest should use **inline minimal fixtures** and assert **normalization, validation, defaults, and wiring** only. Reserve reading shipped JSON for dedicated integration tests (for example `DataStore.integration.test.ts`, `dataFieldsDoc.test.ts`) that intentionally verify catalog shape or doc parity — not spell/enemy/player balance values.

## Vitest shared workers and module memory

Most unit tests run in the **`shared` Vitest project** with `isolate: false`, so one worker loads several test files and **module-level state survives** between them. Isolated files are only those that call `vi.mock` / `vi.doMock` (found automatically in `vitest.config.ts`). A test that passes alone can fail in `npm run test:coverage` if an earlier file in the same worker left module memory behind.

**Gear panel tab filter/sort** is the common flake. `rememberTabChoices` in `src/ui/gearPanel/gearPanelState.ts` writes to module-level `remembered` (not save data). `createGearPanelState()` reads that memory on every new panel state. Any test that exercises filter/sort commands must call `rememberTabChoices` after the reducer (as real panels do via `panelDispatch`), and **any file that calls `createGearPanelState`, `inventoryView`, shop/inventory panel views, or `reduceGearPanel` should reset before each case**:

```ts
import { resetGearPanelMemory } from "../../test/gearPanelFixture";

beforeEach(resetGearPanelMemory);
afterEach(resetGearPanelMemory); // optional belt-and-suspenders for the next file in the worker
```

`resetGearPanelMemory()` wraps `forgetTabChoices()`. Symptom on CI: `inventoryPanelView` expects `sortLabel: "Slot"` but receives `"Rarity"` after another gear-panel test cycled sort in the same worker. Files that already reset include `gearPanelState.test.ts`, `inventoryPanelView.test.ts`, `gearPanelLogic.test.ts`, `gearPanelCommands.test.ts`, `panelDispatch.test.ts`, `ShopPanel.test.ts`, `InventoryPanel.test.ts`, and `menuBuild.perf.test.ts` (once per benchmark run).

**Graphics method patching.** `DgKit.box` in `src/ui/gearPanel/dgPanelKit.ts` is today the only production code that replaces `setVisible`, `setAlpha`, or `destroy` on a `Graphics` object so a paired nine-slice stays in sync. `fakeGameObject` normally implements those methods on the proxy; when the **target** has its own property (the panel's replacement), the proxy must call that function instead — see `src/test/fakeScene.ts` and `src/test/fakeScene.test.ts` ("method replacement"). `src/ui/gearPanel/dgPanelKit.test.ts` exercises the DgKit path; if you add another frame-sync wrapper, extend the fake the same way or add a focused test.

`src/test/bootPublicConfig.ts` runs `resetSharedModuleState()` before **every test file** (via `vitest.config.ts` `setupFiles`). That reapplies shipped `public/data` tuning and clears shared runtime catalogs, calls `resetCombatTally()` / `resetEnemyTally()`, calls `resetTalentCombat()` so talent runtimes (crit, defence, movement, spells, winds, armour, coin, HUD callouts) start clean, and calls `forgetTabChoices()` so gear tab filter/sort does not leak across files. Suites that mutate tab memory mid-test should still call `resetGearPanelMemory` in `beforeEach` / `afterEach` so cases in the same file stay independent. The same setup resets Vitest leftovers before each file and in `afterAll` (`vi.useRealTimers()`, `vi.restoreAllMocks()`, `vi.unstubAllGlobals()`, `vi.unstubAllEnvs()`), so fake timers and spies cannot bleed into the next file.

**Global and env leak guard.** `src/test/sharedStateGuard.ts` records the string keys of `globalThis` and `process.env` in the first test file of a worker. Before every later file `assertNoSharedGlobals()` compares the current keys with that baseline, removes any extras and fails the file with the leaked names (`globalThis.x`, `process.env.X`). A test that leaves a fetch patch or env var behind therefore fails on the next file, with no shuffle needed. The guard's first run caught `src/scenes/loading/GameAssetLoader.test.ts` and `branchCloseG6.test.ts` writing `import.meta.env.VITE_BUILD_ID = undefined` when the key was absent, which left `process.env.VITE_BUILD_ID` set to the string `undefined`; they now delete the key when it was absent.

**Module-state audit (`npm run check:shared-state`).** `scripts/check-shared-state.mjs` scans `src/**` (excluding tests, `src/test/**`, `src/sim/**` and the production entries) for top-level mutable declarations: `let`/`var`, empty `new Map/Set/WeakMap/WeakSet`, empty `{}` and `[]`. Each module that has one must be imported and used in `src/test/bootPublicConfig.ts`, or cleared by a `reset*`/`clear*` helper reachable from those imports (re-exports and nested helpers followed, e.g. `resetTalentCombat()` covers the talent combat state modules), or named with a reason in `scripts/data/shared-state-allowlist.json` (per-object WeakMap caches and state reset by a suite's own helper). A new cache or flag module without either fails the audit; stale exemptions also fail. Part of `verify` and CI.

**Isolation check (`npm run test:isolation`).** `scripts/check-test-isolation.mjs` runs the `shared` project in one worker (`--no-file-parallelism --maxWorkers=1`) with files and tests shuffled (`--sequence.shuffle`). `npm run test:isolation` uses fixed seeds 4242, 1 and 2 plus one rotating seed derived from `GITHUB_RUN_ID` (or `ISOLATION_SEED` / the clock locally). `npm run test:isolation -- --seed 4242` runs only that seed, which PR `verify` runs so a new leak fails before merge; the full set runs twice a day and by hand in `.github/workflows/quality.yml`. A file that leaves module state behind fails when another seed puts it before the file that reads that state. On failure the script prints the failing tests, the file order for that seed (through the last failing file) and the command to reproduce it: `npx vitest run --project shared --no-file-parallelism --maxWorkers=1 --sequence.shuffle --sequence.seed=<seed>`. Seed 4242 exposed the stale E2E enemy tally: `DefenseEnemySpawner.pool.test.ts` left a `grunt` row that `installE2EApi.test.ts` then read; `resetEnemyTally()` in `resetSharedModuleState()` and the per-file reset fixed it. Seed 2 exposed the network-debug install flag left true by `branchCloseG6.test.ts` (which resets modules and dynamically imports it) before `networkDebug.test.ts` ran; `resetNetworkDebugForTests()` now clears it each test file.

**Repeat key files (`npm run test:isolation:repeat`).** The same script runs the stateful key files listed in `KEY_FILES` (tally, catalog, RNG, E2E, gear-panel, placement and combat-state suites) in one worker with `--repeats 1`: every test runs a second time in the same process, so state that survives the first run fails even when a file is the only one in the worker. It also runs in `.github/workflows/quality.yml`.

**Other module-level state (audit).** Besides `gearPanelState.remembered`, few production modules keep cross-test globals:

| Location | What persists | Typical risk |
|----------|----------------|--------------|
| `src/ui/gearPanel/gearPanelState.ts` | Tab filter/sort per inventory / shop tab | Shared-worker flakes (reset above) |
| `src/e2e/e2eMode.ts` | Cached `location.href` / query params | E2E and scene tests only |
| `src/e2e/enemyTally.ts`, `src/e2e/combatTally.ts` | E2E enemy and combat/cast tallies | Cleared each test **file** via `bootPublicConfig.ts` |
| `src/debug/networkDebug.ts` | One-shot `installed` flag; fetch/XHR patch and overlay mount | Cleared each test **file** via `bootPublicConfig.ts` |
| `src/debug/errorPanel.ts` | One-shot installed handle; console patch, listeners and heartbeat timer | Cleared each test **file** via `bootPublicConfig.ts` |
| `src/ui/gearPanel/labelAtlas/labelPaint.ts` | Per-`Text` style cache (`rememberFreshPaint`) | Per object, not cross-file |
| `src/test/bootPublicConfig.ts` | Gear/talent/combat runtimes (`resetGearRuntime`, `resetTalentCombat`), catalogs, E2E tallies, `forgetTabChoices` | Cleared each test **file** |

When adding new module-level UI or tuning memory, either reset it in `bootPublicConfig.ts` (if it should not survive across files) or add it to `scripts/data/shared-state-allowlist.json` with a reason and reset it in the suites that touch it. `npm run check:shared-state` fails until one of those is done.

**Coverage-ignore audit (`npm run check:coverage-ignores`).** `scripts/check-coverage-ignores.mjs` scans `src/**` (excluding `*.test.ts`, `src/test/**` and the production entries) for `v8 ignore` pragmas in `//` and `/* */` comments. Each hit must have a matching `path:line` row with a non-empty reason in `scripts/data/coverage-ignores.json`; stale rows fail. Whole modules excluded in `vitest.config.ts` (`src/sim/**`, E2E adapters, and so on) are a separate knob — this audit is only for inline ignores that would otherwise hide gaps inside measured code. The table below is generated from that JSON and checked by `src/build/coverageIgnoresDoc.test.ts`.

<!-- coverage-ignores:start -->
| Location | Reason |
|:--|:--|
| `src/sim/economy/simulate.ts:1502` | buyWall already returned false when upgradeWall cannot upgrade: wallCost checked max level, cost and gold |
| `src/sim/economy/simulate.ts:1517` | wallOption already returned null when upgradeWall cannot upgrade: wallCost checked max level and cost |
| `src/ui/gearPanel/dgKit/tile.ts:220` | lock icon kit.icon can be null until the icon atlas loads; paintLock no-ops until the strip exists |
<!-- coverage-ignores:end -->

## Vitest suites (representative)

| Area | File |
|------|------|
| Pathfinding / LOS | `src/pathfinding/pathfinding.test.ts` |
| Enemy AI target pick | `src/ai/brainShared.test.ts` |
| Enemy combat FSM / wall hits | `src/entities/EnemyCombat.test.ts` |
| Hitbox / damage / knockback | `src/combat/rules/*.test.ts` (VFX: `src/combat/fx/*.test.ts`) |
| GameState / DataStore | `src/core/*.test.ts` |
| Layout math | `src/ui/layout/screenLayout.test.ts` |
| Stick mask + gesture FSM | `src/input/VirtualStick.test.ts` |
| Night-end guards and save rules | `src/systems/nightEndRules.test.ts` |
| Touch slop | `src/ui/touch/touchButtonGesture.test.ts`, `touchButton.test.ts` |

## Playwright suites

### CI gate (`CI=1` / GitHub `e2e` job)

`playwright.config.ts` sets `grepInvert: /@manual/` when `CI` is set, so suites and tests whose **describe or title** contains `@manual` are skipped in CI but still run locally via `npm run test:e2e` or `npm run e2e:manual`.

Locally mirror CI: `npm run test:e2e:ci` (Chromium only, same filter as Actions).

| Spec | Covers |
|------|--------|
| `smoke.spec.ts` | Boot, assets, enter Defense |
| `golden-path.spec.ts` | API cheats: movement, melee/ranged FX, spells, win/lose |
| `touch-input.spec.ts` | Core canvas taps / drag-off on combat controls (DOM-mirror + press-visual variants are `@manual`) |
| `combat-real.spec.ts` | Spawn + kill enemies, wall HP drop (no god mode) |
| `night-end.spec.ts` | Return button + manual town transition |
| `endless-mode.spec.ts`, `endless-mode-panel-layout.spec.ts`, `endless-mode-panel-selection.spec.ts`, `endless-respawn-targeting.spec.ts` | Endless training flow, panel geometry and scrolling, roster selection and caps, respawn targeting |
| `town-touch.spec.ts` | Start night, Haunted Well / endless, drag-off (building debug overlay is `@manual`) |
| `save-menu.spec.ts` | Daylit Market Stall opens the save menu; the run's slot is filled, a blank slot offers Start New Save, close and reopen |
| `gear.spec.ts` | Inventory screen (town Gear): equip, sell, consumables tab; loot drops |
| `shops-buy.spec.ts`, `shops-sell.spec.ts`, `shops-potion.spec.ts` | Trader and blacksmith shop panels: buy, Buy & Equip, sell tab, the two-press Sell all, hold-to-lock, upgrade + reroll, Wants requests, potion in combat |
| `town-spell-panel-tap-toggle.spec.ts` | Town spell pool tap add/remove |
| `town-spell-panel-load-time.spec.ts` | Daylit Beacon opens the spell sheet from a building tap; tap→sheet-up is timed cold and warm and must stay under 6 s |
| `defense-hud-layout.spec.ts` | Core HUD chrome + combat anchor layout (minimap / play-band projection probes are `@manual`) |
| `defense-camera-scroll.spec.ts` | Camera follows player on tall map |
| `defense-hud-reentry.spec.ts` | HUD bands still drawn after a Defense → Town → Defense round-trip (compares the second entry with the first and checks each band has HUD content, so it does not depend on HUD colours) |
| `obstacle-bump-capture.spec.ts` | Player–obstacle separation (stick push cardinals) |

**Parallel by default:** `fullyParallel: true` everywhere (specs that share one booted page use `test.describe.configure({ mode: "serial" })`). Workers: `E2E_WORKERS` when set; otherwise **3** in CI (`CI` set) and **one per core** locally (`os.availableParallelism()`). CI runs **4 jobs of 3 workers** (`e2e (shard n/4)`); the `e2e` job is the single pass/fail status.

**Boot once per file, not per test:** nine specs boot a single page in `beforeAll` (`newTownBootedPage` / `newDefenseBootedPage` in `e2e/helpers/hooks.ts`) and reset it between tests instead of calling `gotoE2E` again — `closePanelIfOpen` closes the modal the previous test left open through its real Done/close tap, `returnToTownIfNeeded` leaves a night without a reload, and a Defense file clears enemies and restores the default auto attack. The reset must be enough for the next test's assertions: with `fullyParallel`, a file without `mode: "serial"` cannot share a page at all, and a file whose tests read absolute save counts (or need a pristine save) is better left on its own boot than given a reset that only approximates one.

**Shards are balanced by measured time, not test count.** `playwright test --shard` divides the sorted test list by test count, which on 5 Dec 2026 put 477 s of test time in shard 3 of 3 against 219 s and 233 s in the other two: the slowest job ran 172 s of Playwright while another finished in 84 s, and the e2e gate waits for the slowest. Each CI job now runs the spec files assigned to it by `scripts/e2e-shard-plan.mjs`, which packs whole files (longest measured first) onto the least-loaded shard using the per-spec seconds in `e2e/shard-weights.json` plus a per-file packing weight (`bootPerFile`, 1 s). That term is not a measured per-file cost: the wall a job spends outside its test time is about **19 s per job and roughly flat in file count** (a re-fit over twelve planner jobs found a ~19 s per-job constant and ~0 s per-file slope). Charging it per file keeps a spec that filters to nothing from looking free to stack — without it run `47534301506`, which put 18 files on shard 3, would not have registered as the outlier that ran 106 s against 62-74 s in the other three jobs — and at 6-13 files per job it adds 6-13 s to each shard, so it shapes the split without modelling what the job actually spends. Re-record those seconds from a successful run's `playwright-timing-shard-*` JSON artifacts (or from list-reporter job logs) with `scripts/e2e-shard-weights-from-report.mjs` when the suite shifts; the table holds the median of several planned runs, so one slow job cannot drag every spec it carried, and a spec missing from the table still runs at the `defaultWeight` with a warning. Check a plan locally with `npm run e2e:shard-files -- --check --shards 4`, and print one job's files with `-- --shard 2 --shards 4`. For timing-sensitive `@manual` probes such as `fps.spec.ts`, run with `E2E_WORKERS=1`.

**A shard's wall is set by its longest serial spec, not by the sum of its weights.** The three workers in a job share every file's tests, so the Playwright step lands near `max(longest serial chain, longest single test, summed weight / 3)` plus a packing weight for each file it carries (`bootPerFile` — the wall outside test time is mostly a flat ~19 s per job, so this per-file term is a tie-break that discourages stacking small or empty files, not a measured boot). A serial file (one shared page, `mode: "serial"`) is one worker's whole chain, and no other file can fill that worker: on run `47511273101`, shard 3 held `endless-mode-panel-layout.spec.ts` — ten serial tests, 104.5 s of test time end to end — and finished in 120 s, though its weights summed to 274.9 s (274.9 / 3 would predict 92 s); shard 4 carried 160.8 s of weight in 66 s because every file in it could spread across workers. So the weights table decides how much parallel work a job can absorb, but a serial file's span is a floor. Keep serial files short, and split one into two files when it grows past the rest of its shard: `endless-mode-panel-layout` and `endless-mode-panel-selection` were split for this reason on 5 Dec 2026 (34.2 s and 45.3 s, the median of three planner runs, which measured the two halves separately), so two workers — and, with the planner, potentially two jobs — can run them, plus one extra page boot.

**Silent by default:** Chromium launches with `--mute-audio`, so a run never plays the game's SFX on the host machine. Set `E2E_SOUND=1` only for a spec that has to hear audio (none does today).

**Benchmark (Nov 2026, Chromium, 66 gated tests, `CI=1`, fresh `build:e2e`).** Times are the Playwright step only; each CI job also spends about 1 min on checkout, `npm ci` and browser install.

Local box (8 cores, shared with other agents, so expect some noise):

| Workers | Wall-clock | Flakes / timeouts |
|--------:|-----------:|-------------------|
| 1 | 654 s (10.9 min) | none |
| 2 | 389 s (6.4 min) | none |
| 3 | 296 s (4.9 min) | none |
| 4 | 246 s (4.1 min) | none |
| 6 | 180 s (3.0 min) | none |
| **8** (local default) | **160 s (2.6 min)** | none |

GitHub `ubuntu-24.04` (4 vCPU), single job vs shards (slowest shard shown; run 1 had 19 jobs at once, run 2 had 14):

| Layout | Run 1 (s) | Run 2 (s) | Flakes / timeouts |
|--------|----------:|----------:|-------------------|
| 1 job × 1 worker | 387 | | 1 flaky (ranged projectile, since fixed) |
| 1 job × 2 workers | 272 | | none |
| 1 job × 3 workers | 202 | | ranged projectile failed twice (since fixed) |
| 1 job × 4 workers | 285 | 176 | none |
| 1 job × 6 workers | 177 | | none |
| 1 job × 8 workers (old CI) | 185 | 181 | none |
| 2 shards × 2 workers | 124 | | none |
| 2 shards × 3 workers | 178 | | none |
| 2 shards × 4 workers | 116 | 128 | none |
| 3 shards × 2 workers | | 80 | none |
| **3 shards × 3 workers** (CI default then) | **98** | **75** | none |
| 4 shards × 2 workers | 89 | 75 | none |

More than 4 workers on a 4-vCPU runner gives nothing; sharding is what helps. 3 × 3 matched 4 × 2 with one fewer job of setup overhead.

That benchmark sharded by test count, which is why its slowest shard ranged from 75 s to 192 s on the same layout. The 5 Dec 2026 run of the old 3 × 3 split measured the imbalance directly: shard 1 carried 219 s of test time in 91 s of Playwright, shard 2 233 s in 84 s, and shard 3 477 s in 172 s. Splitting the same 929 s over four file-balanced shards measured 85 / 69 / 96 / 110 s of Playwright on the first run (all four green, `e2e` green 2 m 25 s after the jobs started, against 3 m 16 s for the old split). The slowest job is now the one holding long individual tests rather than the one holding the most seconds. Fewer per-test boots is the lever that moves it: five boot-dominated specs now share one page per file (`smoke` 41.4 s → 2.0 s, `touch-input` 106.6 → 32.0, `town-spell-panel-tap-toggle` 80.4 → 21.3, `town-touch` 84.0 → 22.7, `endless-mode-panel-layout` 119.6 → 70.9), and `e2e/shard-weights.json` was re-recorded from the next two runs' four shard logs so the planner stops treating them as they were. Those seconds are wall-clock from the list reporter, so they carry each runner's contention — a spec swung by 40 s between two green runs (shops 81.8 s then 132.1 s) — which is why the table holds the median of three runs. Refresh from a green run, never a retry, and refresh whenever the suite shifts.

Parallel PR e2e jobs are unchanged (no repo-wide queue); only per-spec file parallelism inside a job increases with worker count.

### Local-only (`@manual` in title/describe)

| Spec / test | Why local |
|-------------|-----------|
| `obstacle-bump-metrics.spec.ts` | Writes metrics JSON for human review |
| `obstacle-above-entities-capture.spec.ts`, `obstacle-sprite-y6-capture.spec.ts`, `unbuildable-capture.spec.ts`, `obstacle-v2-visual-proof.spec.ts` | Visual capture / proof overlays. Copies go to `E2E_ARTIFACT_DIR` (default `/opt/cursor/artifacts`) only when that folder is writable (`e2e/helpers/artifacts.ts`); the assertions run either way. `obstacle-bump-capture.spec.ts` is a CI spec (stick-push separation) and is weighted in `e2e/shard-weights.json`. |
| `defense-play-area-viewport.spec.ts` | Overlaps HUD layout probes |
| `spellbar-textures.spec.ts` | Asset audit; boot already checks combat FX in smoke |
| `town-spell-panel-layout.spec.ts`, `town-spell-panel-drag.spec.ts` | Redundant with tap-toggle behavior |
| `fps.spec.ts` | Weak threshold (`> 5` fps); hook smoke only |

CI runs **Chromium only** (`npm run test:e2e -- --project=chromium --shard=n/4` with `CI=true` in `.github/workflows/ci.yml`). The `mobile-chrome` project is optional for local device checks. Traces: **on-first-retry** in CI; **retain-on-failure** locally.

## Manual review captures vs e2e

- **CI:** No `toHaveScreenshot` and **no committed snapshot PNGs** under `e2e/`. UI correctness is covered by tap targets, layout probes, texture audits, and related specs.
- **Human review:** After intentional UI changes, run `scripts/capture/capture-ui-visual.mjs` (or `capture-defense-hud.mjs`). See **[MANUAL_UI_CAPTURE.md](./MANUAL_UI_CAPTURE.md)** for paths, md5 checks, and stale-hash policy.

## Hero clip playtest

The hero must keep one body height for every clip and facing. The measured
sheet for the last playtest is [screenshots/hero-clip-playtest.png](./screenshots/hero-clip-playtest.png)
(walk during a moving Shadow Bolt, rooted cast windup, and the dash glide).

To check the clip tables against the packed PNGs:

```bash
npm run check:hero-clips      # or: node scripts/assets/validate-hero-clip-metrics.mjs
npm run hero:clip-review      # or: node scripts/assets/render-hero-clip-review.mjs
```

`check:hero-clips` parses the fraction tables in `src/content/playerSpriteSheets.ts`,
measures each sheet row (alpha > 128, median over frames), prints the table and
exits 1 on any mismatch. It also checks every per-frame foot entry in
`PLAYER_CLIP_FRAME_FOOT_PX` for the moving clips (`walk`, `run`, `runAttack`,
`dash`, `castInstant`). The last run printed
`All 64 clip/facing entries match the sheets.` and
`All 256 per-frame foot entries match the sheets.`

`hero:clip-review` writes [screenshots/hero-clip-review.png](./screenshots/hero-clip-review.png),
one sheet covering every clip and direction. It marks the row-median foot line
(cyan), each frame's measured solid-body box (green), the melee contact frame
(gold `C`) and frames whose foot or body height differs from the row median by
more than 2 px (red `!`). It uses the same measurements as the validator.

The hero sheet build and fix scripts are versioned under `scripts/assets/hero/`
(see [README](../scripts/assets/hero/README.md)). Raw exports and archived
frames stay outside git under `artifacts/hero-8dir/`; set `HERO_ARTIFACT_ROOT`
to use another source tree.

For motion review, open the app with `?e2e=1&heroAnim=1` (or call
`window.__DEFENSEGAME_E2E__.api.setHeroAnimationOverlay(true)`). The overlay
sits on the hero and shows the clip, facing, 0-based frame and frame count,
contact frame (`-` for clips with no strike), the shared foot line, and the
body-height box. The live review strips from the last pass are
[screenshots/hero-dash-motion.png](./screenshots/hero-dash-motion.png),
[screenshots/hero-run-attack-motion.png](./screenshots/hero-run-attack-motion.png)
and [screenshots/hero-transition-motion.png](./screenshots/hero-transition-motion.png).

To repeat the playtest in the running game:

1. Run `npm run dev` and open the app with `?e2e=1`.
2. Start a Defense night and set god mode (`api.setGodMode(true)`), turn off
   auto attack (`api.setAutoAttackEnabled(false)`) and set zero cooldown
   (`api.setZeroSpellCooldown(true)`). A fixed step
   (`api.startFixedStep(1000/60, 11, 1)`) makes frames repeatable;
   `api.stepGame(n)` advances them.
3. For each of the 8 facings, hold the stick (`api.setStick(dx, dy)`) and:
   - let `run` play, then release the stick and let `idle` play;
   - tap the real ATK button (or `api.tapMelee()`) while moving (`runAttack`)
     and while standing (`attack`); with no enemy alive, `tapMelee()` spawns a
     grunt 48 units ahead along the hero's facing and keeps that facing;
   - cast a windup spell while standing (`cast`, e.g. `ice_bolt` or
     `shadow_bolt`), and a ranged strike (`api.tapRanged()`, also `cast`);
   - cast `shadow_bolt` while holding the stick (`walk`): the windup is not
     cancelled, the hero walks at 55% speed and the bolt still fires;
   - cast `dash` standing (`dash`): the hero glides 200 units along its facing
     in 200 ms (12 fixed-step frames), then returns to `idle`;
   - cast an instant spell while moving and while standing (`castInstant`).
4. Read the live hero sprite: `anims.currentAnim.key` shows the clip and
   facing, and `displayHeight * (body height fraction for that clip and facing)`
   gives the drawn body height. It must match the facing target
   (`PLAYER_BODY_HEIGHT_DISPLAY_BY_DIRECTION`, 58.2–60.1 px) for every clip.
   The foot offset `(frameFootFraction - originY) * displayHeight` stays 30
   world units below the sprite anchor for every clip; moving clips use
   `playerClipFootFractionAtFrame` so each frame's measured foot stays on the
   shared line.
5. Snap the stick to the opposite facing while running, and while a melee swing
   is active, to check the height and facing across a switch: a melee swing
   keeps its `attack` / `runAttack` row until the swing ends, then takes the
   new facing.
6. Check the melee contact frames: the swing's `attackPhase` becomes `active`
   on the row's contact frame. `PLAYER_MELEE_CONTACT_FRAME_BY_CLIP` is 0-based:
   attack s4, se3, e4, ne3, n4, nw2, w2, sw4; runAttack s/se/e/ne/w/sw 7, n 5,
   nw 3. The per-frame overlay shows the same frame index and contact value.

Baseline playtest (fixed step): all 64 clip/facing samples showed the expected
anim key with 0 px body-height and foot-line error; melee contact frames
matched on all 8 facings; moving Shadow Bolt walked at 55% of the 100 wu/s run
speed for every facing and fired the bolt; standing casts and ranged strikes
held `cast` with 0 movement; `castInstant` held for 48 frames while the hero
kept running; dash moved exactly 200 units along each facing in 12 frames and
landed with the body center on the sprite anchor. Validator rows show per-frame
stride spread up to 8 px (walk/run/runAttack/dash/castInstant). The row-median
fraction places the clip, while `PLAYER_CLIP_FRAME_FOOT_PX` records each frame
so the hero can shift its origin per frame and keep the shared foot line fixed
in motion; idle, attack and cast keep the row median.

Hero motion review (fixed step, 60 Hz, live with `?e2e=1&heroAnim=1`): all 8
dash facings played frames 0-3 and returned to idle facing the travel direction.
All 8 run-attack facings first entered `active` on their contact frame and
returned to `run` then `idle`; rows with contact on frame 7 started on frame 3,
north started on frame 1 and north-west on frame 0, so at most four windup
frames play before contact. Over 344 sampled dash/run-attack frames the foot
line and body height stayed at 0 px error. Snapping the stick west during an
east swing kept the east `runAttack` row through contact and recovery, then
switched to `run` west and `idle` west. The south dash row was reviewed again
at high zoom; frame 1 had no seam, lighting jump or scale pop, so the shipped
sheet was not changed. `walk` was never played before the moving Shadow Bolt
change; it now runs at its 130 ms frame rate. Real-Phaser scene tests
`src/scenes/defense/heroClipMetrics.scene.test.ts` and
`src/scenes/defense/heroClipPlayback.scene.test.ts` check placement, full frame
order, contact alignment and foot lock for all facings with the shipped sheets.
The Playwright spec `e2e/tap-melee.spec.ts` covers `api.tapMelee()` (facing
kept, grunt 48 units ahead, one swing, no extra spawn when an enemy is already
alive).

## Adding a Playwright spec

1. `gotoE2E(page)` — waits for Town + `ready`.
2. Prefer `api` over raw canvas coordinates.
3. Wait on `__DEFENSEGAME_E2E__` fields, not fixed `sleep`.
4. Assert behavior, layout, or asset hooks — not full-page pixels.

## Local workflow

```bash
npm run build:e2e
npm run test:e2e
# or chromium only:
npx playwright test --project=chromium
```

Playwright `webServer` serves `dist/` via `vite preview` on port **4173** (see `playwright.config.ts`).

## Scene tests with real Phaser

`src/**/*.scene.test.ts` run in a third Vitest project, `scenes`, that uses the
**real vendored Phaser build** (`node_modules/phaser/dist/phaser-defensegame.js`)
instead of `src/test/phaserStub.ts`, under **jsdom + `@napi-rs/canvas`**
(prebuilt binaries, no system packages / node-gyp). The stub-based `shared` and
`isolated` projects are unchanged.

- `src/test/scene/staticServer.ts` serves `public/` over HTTP on a random port;
  `BASE_URL` is stubbed to it, so `BootScene` / `DataStore` / the loader fetch
  the shipped JSON, PNGs and fonts exactly like the browser.
- `src/test/scene/phaserHarness.ts` boots a `Phaser.Game` (`CANVAS` by default,
  `HEADLESS` optional), stops its rAF loop and owns the clock:
  `step(frames)` advances fixed 1/60 s frames via `game.headlessStep`;
  `stepUntil(pred)` also yields to the event loop for real I/O; `tap(x, y)`
  dispatches DOM mouse events on the canvas (full InputManager hit testing);
  `drag(path, { holdFrames, beforeRelease })` presses, moves and releases
  (ground-spell aim, stick drags; long presses skew `performance.now` in
  `beforeRelease` because `bindTapOrLongPress` times on the wall clock);
  `renderPng()` runs one frame through the Canvas renderer.
- `src/test/scene/townBoot.ts` `bootToTown()` runs Boot -> Town (the
  production scene list) and `seedMathRandom(seed)` makes runs replayable.
- Loaders cache promises per module (one game per page in the app), so a test
  that boots a second game uses `vi.resetModules()` + dynamic imports (see the
  determinism test in `DefenseScene.scene.test.ts`).
- Audio is off (`noAudio`); `FontFace` is polyfilled in
  `src/test/scene/sceneTestSetup.ts` by registering the font bytes with
  `@napi-rs/canvas`. Set `SCENE_SNAPSHOT_DIR` to write rendered PNGs (CI does
  this and uploads them as the `scene-snapshots` artifact when a step fails).
- Rendering uses Phaser's **Canvas** renderer, not WebGL: WebGL-only paths are
  not exercised and pixels will not match the game exactly.
- Coverage: every scene file is counted (see "Coverage notes"); only
  production entries, E2E-only adapters are excluded.
- Cameras: frames are update-only (`headlessStep`), but the harness runs each
  camera's `preRender()` so follow / scroll match a rendered frame and
  `worldPointToScreen` taps land where expected.
- `sceneFlow.ts`: `waitForScene`, `waitForDefense`, `tapTown` / `tapDefense`
  (by e2e target id), `tapText` (by label), `startNightFromTown`.
- `bootToTown({ save, beforeBoot })` seeds the localStorage save BootScene
  loads; `beforeBoot(server)` can `server.hold(re)` responses before the
  game starts. The returned release serves them (`release()`) or fails them
  (`release(404)`) for deterministic loading / load-error states.
- E2E mode: `E2EMode.scene.test.ts` stubs `VITE_E2E=true` and drives
  `window.__DEFENSEGAME_E2E__.api` like Playwright does.

## Coverage notes

`npm run test:coverage` (CI `verify` job) enforces thresholds in `vitest.config.ts`:

<!-- coverage-floors:start -->
| Scope | Lines | Statements | Functions | Branches |
|:--|---:|---:|---:|---:|
| all `src/**` | 100% | 100% | 100% | 100% |
| `src/combat/rules/**` | 100% | 100% | 100% | 100% |
| `src/core/data/DataStore.ts` | 100% | 100% | 100% | 100% |
| `src/core/economyPolicy.ts` | 100% | 100% | 100% | 100% |
| `src/core/save/**` | 100% | 100% | 100% | 100% |
| `src/gear/**` | 100% | 100% | 100% | 100% |
| `src/scenes/defense/**` | 100% | 100% | 100% | 100% |
| `src/talents/**` | 100% | 100% | 100% | 100% |
| `src/ui/**` | 100% | 100% | 100% | 100% |
<!-- coverage-floors:end -->

The table is generated from `vitest.config.ts` and checked by `src/build/coverageFloorsDoc.test.ts`; change a floor and update the block in the same pull request. On 15 Dec 2026 every line, statement, function and branch in the gated run was covered, so the global floors and every area floor were raised to 100%. The two largest areas, `src/scenes/defense/**` and `src/ui/**`, used to sit below the global branch average; both now meet all four thresholds too.

**Excluded from coverage:** the economy simulator (`src/sim/**`, measured by its own advisory `npm run test:sim` run), production entries (`bootstrap.ts`, `gameMain.ts`), test scaffolding (`src/test/**`), and the E2E-only defense adapters (`DefenseSceneE2ECombat.ts`, `DefenseSceneE2EHud.ts`, `DefenseSceneE2EObstacles.ts`), which have their own coverage job (see below). `BootScene`, `TownScene`, `DefenseScene`, `DebugMenuScene`, `EndlessModeSetupScene`, `WavePlannerSetupScene` and the Phaser-heavy defense/town modules are counted, covered by `*.scene.test.ts`. Floors only go up: add tests rather than lowering them.

CI's `verify` job writes those four numbers, their floors and any breach into the **job summary** (`scripts/coverage-job-summary.mjs`, run with `if: always()` right after the coverage step), so a red `test:coverage` is readable on the run page instead of a multi-megabyte log. The same script prints the table locally after `npm run test:coverage`. `coverage.reportOnFailure` is on in `vitest.config.ts`, so `coverage/coverage-summary.json` is written even when a test fails; without it Vitest stops before writing any report, and the upload had nothing to send. A failed run uploads that one file (the `vitest-coverage` artifact, 16 KiB zipped, 190 KiB open, kept 3 days); the HTML report and `coverage-final.json` stay local, so reproduce them with `npm run test:coverage` rather than downloading an artifact.

### New-module floor (`npm run check:coverage`)

Global floors are a budget, so a module added with almost no tests used to surface only as a small, unattributable dip in the totals. `scripts/check-coverage-baseline.mjs` fails on the file instead: every `src/**` module in `coverage/coverage-summary.json` must be listed in `scripts/data/coverage-baseline.json`, and a module that is missing from that list is new, so it must reach **100% lines**. The baseline is only the list of modules that already existed — it deliberately stores no percentages, because per-file coverage moves between runs on its own (files share workers with `isolate: false`, so a module's lines are attributed differently depending on which test file touched it first: the same file measured 100%, 94.3% and 98.1% in three consecutive local runs). A deliberately under-tested module is recorded rather than hidden — and `--update-baseline` prints every module it newly records below the floor (`newly recorded below the 100% floor (justify in review): …`), so a bypass is named in the baseline diff instead of entering quietly:

```bash
npm run test:coverage                             # writes coverage/coverage-summary.json
npm run check:coverage                            # the gate
node scripts/check-coverage-baseline.mjs --update-baseline   # after adding a module (or accepting a low one)
```

Local and CI agree on the rule but not always on the numbers (a lean tree skips the real-Phaser suites), so keep parity in mind when a module is covered only by `*.scene.test.ts`. `TownSceneE2E`, `TownTouchDebug` and `DefenseTargeting` are covered (host-fake tests). Everything under `src/scenes/defense/*` (except E2E adapters) and `src/world/**` **is** included — test with `fakeScene` / pure helpers, or a `*.scene.test.ts` with real Phaser (see above). Playwright still covers full scene integration. Do not lower thresholds without team agreement (old baselines were 75 / 69).

### Mutation tests (`npm run test:mutation`)

Coverage shows that a line ran. It does not show that a test would fail if the line were wrong. `scripts/mutation-test.mjs` changes one comparison or boolean at a time in nine modules, runs that module's test files, and counts a mutant as killed when the tests fail. It uses the TypeScript compiler that the repo already ships, so it needs no new dependency.

A boolean inside a **type** (`empty: false` in a view type) is not a mutant: swapping it changes no behaviour, so no test could ever kill it. The runner skips those positions, which is why the scores below are higher than the same run before 14 Dec 2026.

| Target | Why | Floor |
|--------|-----|------:|
| `src/core/save/migrations.ts` | a wrong migration loses a save | 100% |
| `src/core/save/autoSave.ts` | the autosave and the slot it mirrors | 100% |
| `src/core/save/saveSlots.ts` | the save menu's slots, and what a write reports | 100% |
| `src/core/economyPolicy.ts` | gold and talent spending | 100% |
| `src/systems/nightEndRules.ts` | win/loss and carried HP | 100% |
| `src/combat/rules/DamageSystem.ts` | every hit and kill | 100% |
| `src/gear/loot.ts` | every drop and its rarity band | 100% |
| `src/gear/gearRuntime.ts` | every gear proc and active | 100% |
| `src/gear/gearMechanics.ts` | every gear mechanic merge, proc and timer | 100% |

The floors are all 100% and only ratchet up. On 15 Dec 2026 the last five floors (`saveSlots`, `economyPolicy`, `DamageSystem`, `gearRuntime` and `gearMechanics`) moved from their measured ceilings to 100%: their remaining survivors are equivalent mutants, and the runner now pins them explicitly instead of leaving the floor below 100%.

An equivalent mutant cannot change behaviour for every value the types allow, so no test can kill it. Each target's `equivalent` list in `scripts/mutation-test.mjs` holds the exact mutation key and a reason; a missing reason or a key that no longer exists fails the run instead of silently hiding a moved line. The runner filters equivalent keys after sampling, so the hash-slot sample stays the same; `--plan` omits them and reports how many it skipped, and the report JSON records `equivalentSkipped`. On 15 Dec 2026 the full run read 100% on all nine targets: save-migrations 10/10, save-autosave 4/4, save-slots 9/9 with 1 equivalent skipped, economy-policy 4/4 with 2 skipped, night-end-rules 10/10, damage-system 35/35 with 5 skipped, loot-tables 8/8, gear-runtime 10/10 with its equivalent pinned (not in the current sample), and gear-mechanics 9/9 with 1 skipped.

The pinned equivalents are the survivors that used to cap those targets. `saveSlots`: the `&&` → `||` swap in `isNewerVersionSlot`; the slot union only gives `newerVersion` to the newer-version view, where it is `true`, so both operators answer the same for every allowed slot. `economyPolicy`: when `cost` is 0, `hasEnoughGold`'s `<=` → `<` still ends at `gold >= 0`, and `spendGold`'s `<=` → `<` returns `balance - 0`, the same balance; every spend path checks `hasEnoughGold` before subtracting, so neither swap changes a result. `DamageSystem.ts` has 154 mutation points and samples 40; five of its 40 are equivalent (the enemy-crit team test, the zero-chance crit guard, the `scaled < 1` floor at exactly 1, the rider's zero-share guard and the zero-width conversion slice, which both land a 0-damage hit that `applyDamage` drops). `gearRuntime`: when `chancePct` is 0, `<=` → `<` still falls through to `rng() * 100 >= 0`, which is always true. `gearMechanics`: the `nearWall = false` field initializer becoming `true` cannot be observed because `configure` resets every runtime field before any mechanic reads it.

The run is twice a day (04:00 and 16:00 UTC) and by hand in `.github/workflows/quality.yml`, never a pull-request gate. `npm run test:mutation -- --list`, `--plan`, `--target <id>`, `--max-mutants <n>` and `--threshold <pct>` narrow a local run. A survivor prints its line; a test that covers that boundary is the next test to write.

### E2E adapter coverage (`npm run check:adapters`)

The three files that implement the DefenseScene E2E hooks behind `window.__DEFENSEGAME_E2E__.api` have their own coverage run. They are excluded from the main totals because their Playwright-only paths would dilute the game-code numbers, but leaving them unmeasured hid a blind spot: the scene tests alone covered 37% of `DefenseSceneE2ECombat.ts`, 0% of `DefenseSceneE2EHud.ts` and 19% of `DefenseSceneE2EObstacles.ts`; the adapter tests added here lift them to 100% in all four metrics (15 Dec 2026). `vitest.adapters.config.ts` runs the full suite with `coverage.include` set to those three files, and `scripts/check-e2e-adapter-coverage.mjs` checks each metric against `scripts/data/e2e-adapter-coverage.json`.

| File | Lines | Statements | Functions | Branches |
|------|------:|-----------:|----------:|---------:|
| `DefenseSceneE2ECombat.ts` | 100% | 100% | 100% | 100% |
| `DefenseSceneE2EHud.ts` | 100% | 100% | 100% | 100% |
| `DefenseSceneE2EObstacles.ts` | 100% | 100% | 100% | 100% |

The floors are the measured 100% (15 Dec 2026); re-measure them with `node scripts/check-e2e-adapter-coverage.mjs --update` after adding tests, and the check fails on any drop. `--report-only` reuses the last report without running the suite. The job runs twice a day in `.github/workflows/quality.yml`, never as a pull-request gate.

## Defense enemy-loop safety net

`src/test/defenseTickHarness.ts` runs the real `tickDefenseEnemies` headless: N enemies cycling every shipped behaviour, a fixed player, the wall, and sprite positions integrated from the AI's velocities (fake scene, all FX textures "exist").

| Check | Command | Notes |
|---|---|---|
| Golden behaviour snapshot | part of `npm run test` (`src/scenes/defense/defenseGolden.test.ts`) | Digests of positions, HP, combat phase, wall/player HP and projectile count after 10×600, 30×300 and 60×120 frames. Keyed by a hash of the shipped `public/data` tuning files: after a balance edit the comparison is **skipped** until refreshed with `UPDATE_GOLDEN=1 npx vitest run defenseGolden`. A refactor that changes a digest while the data hash is unchanged is a behaviour change. |
| Enemy-loop perf | `npm run perf` | Opt-in (PERF=1). Prints the median frame and the worst frame (ms) for 20 / 60 / 120 enemies, the blocker / zombie-wall / breach crowds, the free-spot search and a palisade fall. Compare on the same machine only. |

Baseline on the agent box (2026-11-27, Node 24; noisy, medians of 5 × 120 frames):

| Code | 20 enemies | 60 enemies | 120 enemies |
|---|---:|---:|---:|
| Before QW3 (per-pair peer rows) | 0.50 ms | 14.4 ms | 17.2 ms |
| After QW3 (per-frame peer rows) | 0.30 ms | 14.6 ms | 12.0 ms |
| After A* hot-path rewrite (heap + peer mask, 2026-11-28) | 0.22 ms | 2.0 ms | 2.5 ms |
| After aggro-probe + per-frame target list (2026-11-28) | 0.20 ms | 1.7 ms | 2.2 ms |
| After solid-body settlement + zombie path peers (2026-12-08) | 0.20 ms | 1.80 ms | 2.2 ms |

Same machine, 2026-12-08, with the change stashed: 0.18 / 1.84 / 2.62 ms. Two runs after the change gave 2.19 and 2.79 ms at 120 enemies, so the settlement passes and zombie path peers stay inside the machine's run-to-run noise. `npm run perf` also prints two crowd rows: 120 enemies beside a 13-zombie wall (2.11 / 2.23 ms plain vs walled in the same run) and the free-spot ring search for 120 bodies clamped into a zombie wall at the field edge (about 0.45 ms/frame). The wall row does little push-out work: an enemy holds melee range from the zombie it targets and the closest body stayed about 10 px clear.

**The plain rows have no rocks.** A shipped map stands 17 solid blockers (8 rocks, 9 palisades) and the settle tests every enemy against each one twice a pass, so `npm run perf` gained a row with those 17 rects: on 2026-12-09, 120 enemies went from **2.26 ms plain to 4.14 ms blocked**. The settle is about half the enemy tick on a real map, still inside the 16.67 ms frame. Re-run this row after changing `obstacleBlockers`, the settle passes or the body radius. The same run reported 0.72 / 1.81 / 2.20 ms for the plain rows (the 20-enemy figure is noise on this box).

**Obstacle broad phase, wall crowd scan, pooled peer rows (2026-12-13).** Three fixes landed together: a grid index over the solid rects so `pushBodyOutOfRects` stops testing every enemy against every blocker, one sorted spot-crowd scan per tick instead of an O(N²) rescan inside each wall seek, and pooled wall-scan rows and indexed peer-row writes. The rows now time **every** frame, so they print the median frame and the worst frame; a median alone hides the hitch a map-shape change causes. Three runs of the stashed tree and three of the new tree, alternating:

| Workload | Median before | Median after | Worst before | Worst after |
|---|---:|---:|---:|---:|
| 20 enemies | 0.22 ms | 0.22 ms | 3.45 ms | 3.06 ms |
| 60 enemies | 0.70 ms | 0.72 ms | 15.15 ms | 13.56 ms |
| 120 enemies | 1.69 ms | 1.54 ms | 11.49 ms | 11.05 ms |
| 120 enemies, 17 blockers | 2.55 ms | 2.32 ms | 17.45 ms | 18.01 ms |
| 120 enemies, 13-zombie wall | 1.87 ms | 1.52 ms | 6.89 ms | 6.38 ms |
| Breach, 113 enemies, 20 structures sealed | 2.17 ms | 1.91 ms | 15.89 ms | 16.42 ms |
| Free-spot search, 120 bodies | 0.374 ms | 0.366 ms | 1.27 ms | 0.42 ms |

Each cell is the median of the three runs' own figure (for the worst columns, the median of the three worst frames). The medians are per-frame medians, so they sit a little below the older rows above, which averaged each 120-frame block first; compare them within this table only. The worst frame is a GC or JIT pause as much as a slow frame: at 120 enemies the three runs spanned 11.1–20.4 ms with the change stashed and 11.0–12.9 ms with it in, and at 60 enemies one run hit 15.4 ms on either tree. **On this box a single frame passes the 16.67 ms budget at 60 enemies and above, before and after the change.**

**Palisades falling (120 enemies, 17 structures, 9 fall).** Nine structure cells open on one frame, so every enemy detouring around them may replan through the new hole. Median frame before the fall 1.61 → 1.44 ms, the fall frame itself 1.59 → 1.42 ms, and the 60 frames after 1.65 → 1.46 ms (before tree → new tree). The worst frame in that window was 10.03 ms before and 11.94 ms after (median of the three runs), with one new-tree run at 29.2 ms: the fall frame is cheap, and the worst frame is the same GC spike the rows above show. Three runs per side cannot separate the two maxima, so read the medians as the result and the maxima as a warning that one frame in a busy night can overrun the budget.

The broad phase was also timed on its own: 120 bodies against 17 rects with the index rebuilt per frame went 0.031 → 0.013 ms per frame (−58%, about 0.02 ms of the rows above). `DefenseUiFrame.perf.scene.test.ts` runs again once its fixture was fixed, and `npm run perf` is green (7 of 7); its rows are in [Defense UI frame](#defense-ui-frame).

At 60+ enemies the cost is dominated by A* replans with peer agents (`pathfinding/astar.ts`), not allocation. The rewrite keeps `findPath` results identical (heap order is stable by insertion for equal `f`, and the peer-exclusion mask reproduces `cellBlocked`'s peer test cell for cell): a single path in a crowd of 120 peers went from ~45 ms to ~2 ms. Re-record the table when changing pathfinding, peers or the nav grid.

CI never times anything (wall-clock on a shared runner is noise). Instead
`src/scenes/defense/defensePathBudget.test.ts` runs in the normal suite and
asserts the **deterministic** counters in `src/pathfinding/pathStats.ts` —
`findPath` calls, heap expansions and exhausted searches per frame at 60
enemies, plus expansions per search. They are identical on every runner and
only move when the algorithm's work changes, so a regression back to the
pre-rewrite crowd path (~20× more expansions) fails the build. The ceilings sit
at roughly 4× the recorded values to leave room for tuning in `public/data`.

### Defense UI frame

Same opt-in `npm run perf`, real Phaser scene graph under the headless renderer, median of 5 × 120 frames on the agent box (2026-11-28, Node 24):

| Path | ms/frame |
|---|---:|
| Nameplate sync, 120 enemies, HP unchanged (ratio guard) | 0.02 ms |
| Nameplate sync, 120 enemies, HP changing every frame | 3.2 ms |
| Damage numbers, 20 live floaters, pose only | 0.01 ms |
| Damage numbers, 20 floaters re-texting every frame | 2.5 ms |
| Damage numbers, gate off (`?dmgNum=0`) | ~0 ms |
| Debug overlays, every flag off (shipping default) | ~0.0004 ms |

The split is the point: the per-frame cost here is text re-rasterisation, not transforms. Nameplate sync with static HP is 0.02 ms because the ratio guard skips `hpText.setText` and the Graphics rebuild; on a frame where every enemy's HP moves it is 3.2 ms — what the night paid every frame before the guard. Damage numbers behave the same way: `update()` re-poses live floaters for ~0.007 ms, while re-texting 20 of them costs ~2.5 ms. These run HEADLESS, so the render pass (GPU upload, batching) is not in the numbers.

**Re-measured 2026-12-13, median and worst frame.** The `benchEnemy` fixture now builds its bodies with `mockEnemyInstance`, so they carry the shipped `combatTuning`; the old literal had none, and the facing pass threw on `combatTuning.melee` before a single row was timed. `npm run perf` is green again (7 of 7). Every row now prints the worst frame as well as the median:

| Path | Median | Worst |
|---|---:|---:|
| Nameplate sync, 120 enemies, HP unchanged | 0.057 ms | 0.80 ms |
| Nameplate sync, 120 enemies, HP changing every frame | 0.209 ms | 4.05 ms |
| Damage numbers, 20 live floaters, pose only | 0.005 ms | 2.54 ms |
| Damage numbers, 20 floaters re-texting every frame | 2.75 ms | 22.7 ms |
| Damage numbers, maxActive floaters, pose only | 0.008 ms | 0.10 ms |
| Damage numbers, gate off (`?dmgNum=0`) | ~0 ms | 0.010 ms |
| Debug overlays, every flag off | 0.0003 ms | 0.025 ms |

The churning-nameplate row reads 0.209 ms here and 3.2 ms in the 2026-11-28 table above, because plate labels are `BitmapText` now (`ensurePlateFont`) and a HP change no longer re-rasterises a canvas texture. That table stays as history: the two are not a before/after of one change. The worst frame of a re-texting AoE frame was 22.7 ms in that run — a single frame over the 16.67 ms budget — while posing the same maxActive floaters is 0.008 ms; text re-rasterisation is the whole cost, and the max is where a player sees it. The cut below removes half of that work.

**Cut again 2026-12-13: the duplicate re-raster.** `DamageNumberFx.syncText` re-texted each floater with `text.setText(...)` and then always called `text.setStyle(...)`. A canvas `Text` re-draws and re-uploads its own texture on every `setStyle` call, even when the style object is identical, so a busy AoE frame rasterised every number twice. The pooled text now remembers the style key and the label it already shows: it restyles only when the kind, the crit/incoming flag, the font size or the fill changes, and it re-texts only when the string changes. `applyPose` also takes the entry it already has instead of scanning the active list again for every floater.

Three runs per tree on the same box, alternating with `git stash`; the numbers are the median of the three medians and of the three worst frames:

| Row | Before (median / worst) | After (median / worst) |
|---|---:|---:|
| 20 floaters re-texting every frame | 2.52 / 9.82 ms | 1.15 / 6.05 ms |
| 20 floaters, pose only | 0.006 / 0.33 ms | 0.004 / 0.06 ms |

The worst frame moves a lot between runs (8.4–12.5 ms before, 4.3–9.1 ms after), so read the worst column as a range, not a fixed cost. The median is the stable part: 2.52 ms to 1.15 ms. `npm run perf` is green on the new tree (7 of 7). The other rows did not move.

A fixed canvas width was measured and dropped: `fixedWidth: 120` on every floater gave 1.05 ms, inside the run-to-run noise, and it would clip a longer label. The remaining ~1.1 ms is one canvas rasterisation per changed label (~0.05 ms each); canvas `Text` pays that on every new string. The cut below removes it.

**Glyph atlas 2026-12-13: what is left of the re-text row.** `src/scenes/defense/damageNumberFont.ts` bakes one small atlas per label variant at the render resolution, through the same `ensurePlateFont` the enemy nameplates use, and `DamageNumberFx` now draws its labels as `BitmapText`. A new number only rebuilds glyph quads; no canvas is touched. Fill and stroke are baked into the atlas (a BitmapText can only tint, which would recolour the stroke too), so the key carries kind, crit, incoming and resolution. The charset is the 19 glyphs a label can show: digits, `+`, `-` and `BLOCKED`. Canvas `Text` stays as the fallback when the build has no BitmapText, and as the `{ labels: "canvas" }` switch the perf row uses.

Three runs on the same box, both backends timed in one run so they share the machine:

| Row | canvas `Text` (median / worst) | glyph atlas (median / worst) |
|---|---:|---:|
| 20 floaters re-texting every frame | 1.09 / 3.98 ms | 0.18 / 1.95 ms |
| 20 floaters, pose only (atlas) | — | 0.004 / 0.06 ms |

That is 2.52 ms → 0.18 ms for the row against the 2026-11-28 table, and the worst frame drops from 9.82 ms to 1.95 ms. The canvas column timed in the same run is 1.09 ms, so the atlas removes about 83% of that row.

**The bake, and why it now happens at setup.** A variant used to bake its atlas on its first hit, mid-fight. The perf row warms up, so it never measured that. A dedicated row now times each variant cold (`DamageNumberFx` with `{ prebake: false }` keeps them cold, and `damageNumberFont` is called directly): one atlas costs **0.37 ms median, 2.8–10.4 ms worst** at resolution 1, and **0.54 ms median, 3.1–3.7 ms worst** at resolution 3 (three runs). A 3 ms frame is a fifth of the 16.67 ms budget, so it can drop one.

`DamageNumberFx` now calls `prebakeDamageNumberFonts` when the scene is built: all 27 variants (9 kinds × hit, crit and incoming) in **14–19 ms** measured at resolution 2, once per night, while no frame is due. The gate-off path (`?dmgNum=0`) and the canvas backend bake nothing.

**Glyph spacing, checked before keeping it.** `scripts/perf/damage-number-glyphs.mjs` renders both backends with the shipped fonts in a real browser, prints the width table below and writes a screenshot. To re-measure:

```
npm ci                             # full install: Playwright, left out of the lean one
npx playwright install chromium
node scripts/perf/damage-number-glyphs.mjs        # --zoom 2, --port 47315, --out <png>
```

Without Playwright the script stops and says so; it does not start a server first.

It starts its own Vite dev server and loads `scripts/perf/damage-number-glyphs.html`, which imports the real `damageNumberFont`, so the page cannot drift from the game. The atlas bakes at the page's device pixel ratio, so the widths can move by a pixel on another machine.

A canvas `Text` box is the glyph run plus one full stroke width of overhang (half on each side), so add the stroke back before comparing:

| Label | canvas `Text` (with stroke) | glyph atlas run + stroke | Δ |
|---|---:|---:|---:|
| `18` | 32.0 px | 31.5 px | −0.5 |
| `347` | 52.0 px | 51.0 px | −1.0 |
| `1234` | 62.0 px | 61.5 px | −0.5 |
| crit `18` | 44.0 px | 43.0 px | −1.0 |
| `-25` | 46.0 px | 45.0 px | −1.0 |
| `+40` | 52.0 px | 51.0 px | −1.0 |
| `BLOCKED` | 99.0 px | 100.5 px | +1.5 |

The runs match within a pixel: the atlas keeps the digit advances of "DG Digits" and **no kerning**, so `BLOCKED` is 1.5 px wider over seven letters and the other labels are up to 1 px narrower. Both objects keep their 0.5 origin, so the label stays centred over the target. The look in `docs/perf-results/2026-12-13-damage-number-glyphs/` (`1x-full.png`, `2x-labels.png`, `2x-blocked.png`) is the same glyphs and stroke; only `BLOCKED` spacing is visible at 2×. Kept on that evidence. The script writes the same view as `perf-results/damage-number-glyphs.png`, so the pictures can be taken again.

The cost moves to the renderer: each glyph is its own quad from one shared texture, where 20 canvas labels were 20 textures. `docs/PERF_AUDIT.md` #8 measured no frame-time gain for the nameplate atlas on SwiftShader, but the nameplates were already cheap per frame; here the win is the CPU rasterisation a new number used to pay on every hit.

The last row of the table above is the enemy tick only. One shared `PlayerAggroProbe` per tick means the player-aggro line-of-sight ray runs once per enemy instead of twice (the brain's movement target and the combat target resolve from the same positions; a wall-melee snap moves the enemy, which invalidates the probe), cutting LOS calls per frame by ~40–45% at every crowd size. Enemy combat targets are likewise refreshed into a pooled list once per `DefenseScene.update` instead of being rebuilt at each `enemyTargets()` call; that cost sits outside the harness above.

**Busy night in the real game, numbers on and off.** Every row above is headless: it times the game's own update, not the renderer. `scripts/perf/damage-numbers-on-off.mjs` drives a real night instead, from the E2E build in Chromium: 60 enemies in a ring, god mode, auto attack on, a spell and a ranged tap every 250 ms, and 8 s recorded per run, twice on `?dmgNum=1` and twice on `?dmgNum=0` at canvas ratio 1.28 (2026-12-13). It reads frame time from the rAF delta, game CPU from prestep to postrender, and draws from the WebGL calls counted by `renderProbe.js`. A second session replayed the same scenario by hand at ratio 2 (2026-12-14), because the lean install has no Playwright and the script could not run there. Machine both times: Apple M4 Pro, ANGLE Metal WebGL, canvas 690×1536.

| Canvas | Setting | Run | CPU p50 | Draws p50 / p90 / max |
|---|---|---:|---:|---:|
| ratio 1.28 | numbers on | 1 | 10.0 ms | 20 / 24 / 26 |
| ratio 1.28 | numbers on | 2 | 11.6 ms | 19 / 22 / 24 |
| ratio 1.28 | numbers off | 1 | 9.5 ms | 19 / 21 / 24 |
| ratio 1.28 | numbers off | 2 | 10.0 ms | 18 / 21 / 22 |
| ratio 2 | numbers on | 1 | 9.9 ms | 18 / 21 / 24 |
| ratio 2 | numbers on | 2 | 9.9 ms | 18 / 20 / 23 |
| ratio 2 | numbers off | 1 | 10.5 ms | 16 / 19 / 22 |
| ratio 2 | numbers off | 2 | 9.6 ms | 16 / 21 / 25 |

The draw count is the finding: the numbers add one draw at the median at ratio 1.28 (20 and 19 against 19 and 18) and two at ratio 2 (18 against 16), and two at the worst frame in the first session (26 and 24 against 24 and 22). Those extra draws are the extra glyph quads. Game CPU reads 9.5–11.6 ms in all eight runs, on both settings, so it cannot separate them from the spread. Compare draws within one canvas ratio only: the driver opens 540×1200 at ratio 1 by default, so another resolution gives other counts. One wave size and one machine, so a phone may cost more per draw than this.

Frame time is not tabulated because every frame figure was a window's own floor, not the game's cost: the tab behind the 2026-12-13 rows was first called throttled at 9.5 fps, but a visible window reached the same figure, rendered an idle Town screen at 33.3 ms per frame and an empty night at 50 ms, so the limit is how the window presents a busy night, not a hidden-tab timer.

To repeat it:

```
npm ci                                # full install: Playwright, left out of the lean one
npx playwright install chromium
npm run build:e2e
node scripts/perf/damage-numbers-on-off.mjs     # --seconds 8, --repeat 2, --dpr 1.28, --port 47317
```

Without Playwright the script stops and says so. It serves `dist/` with `vite preview` (or `--dist <dir>`), records each run itself, and writes `perf-results/damage-numbers-on-off-<stamp>.json`. It alternates the settings run by run (on, off, on, off) so a drift in machine load spreads over both, and it reads the live gate in each run: a run whose numbers are not in the state its URL asked for fails instead of printing a zero delta. Each run line carries the canvas size, the device pixel ratio, the live label count at the end and the label backend. The script prints the fps column first on purpose: when fps is well under 60, read the CPU and draw columns and not the frame time. Before each run it samples the idle Town screen for 60 frames and stops if the median frame is over 50 ms (under 20 fps): a hidden, minimised or background window renders at about 1 fps, so its frame numbers would measure the browser timer and not the game.

### Foot-y depth sort

Same opt-in `npm run perf` (`src/world/worldDepth.perf.test.ts`): the sync that gives the hero, the allies and the enemies the draw order of their foot, with a night's worst crowd (120 bodies walking at 100 px/s) and 20 standing props. Median of 5 × 200 frames on the agent box (2026-12-13, Node 24). `writes` counts `setDepth` calls the sync made; `ties` counts bodies whose depth equaled a prop's depth, which is the palisade case. Run by hand, one step at a time, by editing `FOOT_SORT_STEP` in `src/world/worldDepth.ts`:

| Band step | ms/frame | writes/frame (of 120) | ties/frame |
|---|---:|---:|---:|
| 0.001 (shipped) | 0.008 ms | 118.7 | 0.79 |
| 0.002 | 0.009 ms | 118.6 | 1.61 |
| 0.005 | 0.009 ms | 80.8 | 3.60 |
| 0.01 | 0.008 ms | 40.5 | 7.03 |
| 0.02 | 0.006 ms | 20.3 | 13.97 |
| 0.05 | 0.009 ms | 8.2 | 35.10 |

The millisecond column does not move: the sync costs about **0.008 ms of a 16.67 ms frame** at every step (0.05%), and the spread across rows is the box's noise. A coarser step does cut the writes, but a write is nearly free here — `setDepth` in the project's Phaser build only stores the number, and the display list sorts once per frame whatever the count is. The ties are what the step buys back with: one step covers `step × 489` px of foot y (3.4 depth units over a 1664 px field), so a resting body ties a palisade only when its foot is that close to the prop's foot. The `night-plaza` readings found a body 2 px south of a palisade foot, so 0.001 (0.49 px) keeps that clear, 0.002 (0.98 px) still does, and 0.005 (2.44 px) would tie it again. That is why the step stays at 0.001: a coarser step saves no measured time.

The bench runs in Node with a stub sprite: it times the sync loop, not the render pass or the display-list sort. Re-record the table after changing `footDepth`, `syncFootDepth`, the band in `DEFENSE_RENDER_DEPTH`, or the prop set a night stands.

## Complexity gate

Biome's `noExcessiveCognitiveComplexity` runs as an error with a cap of
**25** per function, with no exceptions: every function in the repo is under
it. If one grows past 25, split it rather than adding a `biome.json` override.

Under that hard cap sits a ratchet (`npm run check:complexity`, also in
`verify` and CI). Every function at or above **20** is recorded per file in
`scripts/data/complexity-baseline.json`; a file's count and its highest
complexity may only go **down**. Growing either fails with the file and the
numbers. Shrinking either passes and is reported, so a refactor is never
blocked by its own improvement; lock it in when convenient:

```bash
npm run check:complexity                 # whole tree, compare with the baseline
npm run check:complexity -- --changed    # files changed since origin/main
node scripts/check-complexity.mjs --update-baseline   # re-record the whole tree
```

The check runs Biome once with a temporary config that reports everything at or
above 20. A full run covers `src`, `e2e` and `scripts` (about 2 s); CI's `verify`
job measures only what a pull request changed (`--changed=<base sha>`, because
only an edited file can grow), and a push to `main` measures the whole tree.
`--changed` also picks up untracked files, so a local run sees work that is not
committed yet. `--update-baseline` always re-records the whole tree, so a
narrowed run can never drop a file from the baseline. It has no per-file
exceptions: split a function, or record the deliberate new one in the baseline
so the review sees it.

## Other scripts

Commands that do not fit the sections above. `docScripts.test.ts` fails when a
`package.json` script is missing here and in [AGENTS.md](./AGENTS.md).

| Script | Use |
|--------|-----|
| `npm run typecheck:lean` | Typecheck `tsconfig.lean-stub.json` without the full toolchain. |
| `npm run config-studio` | Serve the local JSON config editor on :8790 (needs `python3`; takes `config-studio:snapshot` first). |
| `npm run check:sim-stamp` | Recompute the sim baselines' stamp and fail when a committed report no longer matches the data. |
| `npm run sim:fights` | Replay sim saves in headless Chromium to fit the win model (see [ECONOMY_SIM.md](./ECONOMY_SIM.md)). |
| `npm run sim:structures` | Fortifier sweep for wall defenses (see [STRUCTURES.md](./STRUCTURES.md)). |
| `npm run sim:gear-vs-talents` | Compare gear and talent power in the sim. |
| `npm run perf:menus` | Full menu audit with millisecond timings, for a before/after. |
| `npm run perf:sapper-path` | Opt-in (`PERF=1`): A* evaluations per fast-sapper turret-vs-wall pick; see `docs/ENEMY_AI_PATH_DISTANCE.md`. |
| `node scripts/perf/damage-numbers-on-off.mjs` | Busy night in the real game, damage numbers on vs off: game CPU and WebGL draws, plus the idle frame sample that stops it in a throttled window (needs `npm run build:e2e` and Playwright). |
| `npm run perf:menus:headless` | Headless menu build counters. CI's gate runs it with `MENU_BENCH_GATE=1` as `perf:menus:check`. |
| `npm run test:e2e:ui` | Playwright UI mode for local debugging. |
| `npm run build:atlas-pack` | Repack the town atlas (needs `python3`; see [TOWN_ART.md](./TOWN_ART.md)). |
| `npm run build:ui-atlas` | Pack the 41 UI parts into one sheet and rewrite their rects (needs `python3`; see [PERF_LOAD_AUDIT.md](./PERF_LOAD_AUDIT.md)). |
