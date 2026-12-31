# Agent guide — DefenseGame

Code-only top-down real-time action RPG: **town by day**, **defend the settlement by night**. No game editor. Work is TypeScript + JSON.

**Stack:** Phaser 4 · Vite · TypeScript · Vitest · Playwright. Playable build: https://fred1878.github.io/DefenseGame/

## Product loop

BootScene (load `public/data/*.json` + assets, restore save) → TownScene (upgrades, Day Planner) → optional AdventureScene and back to TownScene → DefenseScene (real-time waves, wall HP) → TownScene. A new game starts with the first night in Defense.

**Invariant:** defense code never edits town state (gold, buildings, gear) field by field. At night end, `scenes/defense/DefenseNightEnd.ts` calls the pure rules in `systems/nightEndRules.ts` once (`resolveCampaignNightEndSave` → `resolveCampaignNightEnd` → `applyNightResultDetailed` in `core/save/GameState.ts`, or `resolveRunExitSave` → `applyEndlessRunExit` for endless and wave-planner runs), then persists the returned `SaveGame`. `DefenseNightEnd` itself only does presentation (HUD, loot panel, return button, SFX).

## Commands

**Install: run exactly this, once** (agents and low-resource VMs):

```bash
npm run setup -- --with-tsc-biome
```

**Never run** `npm ci`, `npm install`, or `npm install --no-save typescript @biomejs/biome` (or any `npm install` after setup). The command above already installs TypeScript (locked 5.9.3) and Biome (2.6.9). `CI=true` does not make those safe.

Then: `npm run dev`, `npm test`, `npm run perf`, `npm run build:app`, `npm run typecheck` (full `tsconfig.json` in CI, `tsconfig.lean.json` here), `npx biome check --error-on-warnings <files>`. Details: [.cursor/rules/install.mdc](../.cursor/rules/install.mdc).

Full toolchain (Playwright, knip, coverage, `build:phaser`; ~700 MB, big machines only): `DEFENSEGAME_FULL_INSTALL=1 npm install --include=dev`. GitHub Actions runs `npm ci --include=dev`. `.npmrc` sets `omit=dev`, so a stray `npm install` skips the heavy devDependencies, and `node_modules/phaser` on the lean tree is a stub around the vendored bundle.

```bash
npm run dev              # Vite, http://127.0.0.1:5173
npm run verify           # typecheck + lint + check:arch + check:complexity + check:data + check:artifacts + check:shared-state + vitest (default agent check)
npm run typecheck        # tsc: src + configs (e2e too on a full install)
npm run lint             # Biome check: lint + formatting; warnings fail too (CI gate)
npm run knip             # unused files/exports/deps (CI only — never run this in an agent session)
npm run check:arch       # import cycles + layer rules vs scripts/data/architecture-baseline.json (CI gate)
npm run check:complexity # complexity ratchet: functions at/above 20 per file may not grow (CI gate; improvements reported; -- --changed limits to this branch)
npm run check:data       # public/data refs + shop/building level drift, via config-editor validate.js (CI gate)
npm run check:assets     # every asset queued by the loader exists under public/assets (CI gate)
npm run check:artifacts  # Actions uploads: allowlisted names, retention ceilings, unique names per workflow, 3-day names match PRUNE (CI gate)
npm run check:shared-state # module-level state audit: reset in bootPublicConfig.ts (directly or via reset/clear helpers it calls) or exempted with a reason in scripts/data/shared-state-allowlist.json (CI gate)
npm run check:coverage-ignores # inline v8 ignore audit: every pragma in scanned src/** must be listed with a reason in scripts/data/coverage-ignores.json (CI gate)
npm run docs:sync        # rewrite the config-derived doc rows that docParity.test.ts checks
npm run docs:check       # every doc test file: parity, links + heading anchors, DATA_FIELDS, coverage claims
npm run format           # Biome formatter (fix what `lint` reports as unformatted)
npm run test             # Vitest only (the economy-sim suite is NOT included)
npm run test:sim         # economy-sim suite: opt-in only, never gates, sim.yml dispatch only
npm run test:coverage    # Vitest + coverage thresholds
npm run test:isolation   # shuffled shared suite in one worker across fixed + rotating seeds (PR verify runs --seed 4242; quality.yml runs all)
npm run test:isolation:repeat # stateful key files repeated in one worker (quality.yml)
npm run build            # tsc -b + production bundle → dist/ (plain tsc, so full install; lean: build:app)
npm run build:e2e        # production build with E2E hooks
npm run test:e2e         # Playwright (run build:e2e first; not part of verify)
npm run preview
npm run sim:economy      # headless campaign economy sim → sim-output/ (see ECONOMY_SIM.md)
npm run sim:bands        # fixed-seed balance drift, opt-in only (never a gate)
```

Use `verify` after ordinary edits. Run Playwright or `test:coverage` only for e2e or coverage work, or a merge-ready PR. CI: [TESTING.md](./TESTING.md), [CI_RELEASES.md](./CI_RELEASES.md). Node 24 (`.nvmrc`).

**Land changes through a PR.** `main` requires a pull request with green `verify` + `e2e` checks and an up-to-date branch; direct pushes are blocked, and the full gate (knip, atlas check, coverage, menu counters, build) runs on GitHub runners — keep the lean install locally (see [CI_RELEASES.md](./CI_RELEASES.md)).

**Refresh the base before branching.** `git fetch origin main` updates only `FETCH_HEAD`, so `origin/main` can be days stale and a branch cut from it starts behind the real `main`. Use `git fetch origin main:refs/remotes/origin/main`, then `git switch -c <branch> origin/main`; `git rev-parse --short origin/main FETCH_HEAD` should print the same commit.

**The economy sim is opt-in.** Nothing schedules it (only the hand-dispatched `sim.yml` runs it): do not run `test:sim` or any `sim:*` script unless the user explicitly asks for a sim run.

## Repository layout

```text
src/
  bootstrap.ts    # Production entry; dynamic import of gameMain
  gameMain.ts     # Phaser.Game (portrait 540×1200, FIT + autoRound)
  config/         # Layout/engine constants only — no gameplay numbers
  content/        # Asset keys, spell catalog ids
  core/           # data/: DataStore, normalize* (JSON validation); save/: GameState, saveTypes, saveSlots, migrations; render/: display scale, hi-DPI, pixel render; root: registry keys, events, run modes
  tuning/         # Read-only store (`tuning(key)` / `setTuning`); filled once from public/data JSON
  gear/           # Items, inventory, shops, loot rolls, night loot summary
  talents/        # Talent tree rules, text, runtime
  sim/            # Economy simulator (scripts/econ-sim.mjs → src/sim/economy/)
  input/          # VirtualStick, input modality, modal backdrop
  combat/         # rules/: hitboxes, damage, knockback, SpellCastController, SpellEffects; fx/: combat VFX + telegraphs
  debug/          # DebugState flags + debug drawers
  entities/       # Player, Enemy, projectiles
  ai/             # EnemyBrain (entry) + brainShared (helpers) + behaviors/
  pathfinding/    # Nav grid, A*, LOS
  scenes/         # Boot, Town, TownShopInterior, Defense, Adventure, Fortify, EndlessModeSetup, WavePlannerSetup, DebugMenu
  scenes/defense/ # DefenseScene helpers (HUD, ticks, spells, e2e, night end)
  scenes/fortify/ # Fortify (structure build) helpers
  scenes/loading/ # Asset loading and chunk-failure screens
  scenes/town/    # TownScene helpers (yard, spells, shops)
  systems/        # WaveSpawner, night-end rules, endless roster/scheduler, town building menu
  ui/             # hud/ (SpellBar, CastBar, HUD layout), panels/ (modal panels), touch/ (touch buttons), layout/ (screenLayout, text style), theme/, per-panel folders
  audio/          # SFX helpers (public/assets/audio/sfx)
  world/          # Ground layers, camera, spawn points
  test/           # Vitest Phaser stub, input fakes, and real-Phaser scene harness (`test/scene/`)
  e2e/            # installE2E hooks (VITE_E2E=true or ?e2e=1)
public/data/      # Runtime JSON (Boot fetches via DataStore.loadAll; sim/tests also import the same files)
public/assets/    # Sprites/audio (do not edit binaries in Cursor)
scripts/          # build/ (Phaser bundle, install, size asserts, version), assets/ (icons, MobileRPG sync), capture/ (local screenshot / video proofs), check-architecture, econ-sim, sim-fights, install-lean, data/
vendor/           # Trimmed Phaser bundle; its sha256 in phaser-defense.manifest.json is checked on install
docs/             # AGENTS, DATA_FIELDS, ITEMS, TALENTS, TALENT_KITS, TALENT_FLAVOUR, STRUCTURES, ELITE_MODIFIERS, ECONOMY_SIM, TESTING, CI_RELEASES, WAVES, TOWN_ART, DAMAGE, ROADMAP
```

Prefer a new JSON row + a small behavior module over growing scene files.

## Where constants live

| Layer | Path | Holds |
|-------|------|--------|
| Engine | `src/config/` | Canvas/layout, HUD px, render depths. **No gameplay numbers.** |
| Code content | `src/content/` | Texture keys/paths (`assets.ts`), spell ids (`spells.ts`) |
| Runtime JSON | `public/data/` | enemies, enemy-ai, gameplay, damage-numbers, player, defense-maps, spell_input, spells, entity-physics, hit-flash, waves, buildings, structures, town_buildings, town_layout, items, loot, consumables, shops, talents… Missing fields throw `ConfigLoadError`. Schema: [DATA_FIELDS.md](./DATA_FIELDS.md). Gear design: [ITEMS.md](./ITEMS.md). Talents: [TALENTS.md](./TALENTS.md). |
| Tuning store | `src/tuning/gameTuning.ts` | Read-only `tuning(key)` after Boot (and the sim) load JSON. Edit the JSON files, not this module. The same files are fetched at runtime and bundled for the sim/tests **on purpose**, so values stay easy to edit in `public/data/`. |

Save shapes: `src/core/save/saveTypes.ts` (`SaveGame`, `NightResult`, `SAVE_VERSION`). `SaveGame.runSeed` is the run's gameplay seed: every roll draws from it (`gameplayRandom()` in `src/core/rng.ts`), the debug menu shows it, and `?seed=<number>` replays a run. Reading stored saves goes through `saveRepository.parseStoredSave` (one validator for the autosave and slots). **Bumping `SAVE_VERSION` needs a step in `core/save/migrations.ts` plus a `fixtures/save-vN.json` fixture**; `migrations.test.ts` fails if a step is missing.

## The wall face

The band of stone is drawn inside the field (`defenseWallBandLayout`), on the edge the map names in `gameplay.wallSide` (north unless authored). Its face is `northWallAttackY`. Its foot is the band's field-side edge (`defenseWallFootY`), where a body's feet stand. `defenseWallFieldSign` is `+1` when open ground lies south of the face and `-1` when it lies north: every stop line is measured into the field by that sign.

- An enemy stops with its circle on the face: `wallBodyLimitY`, used by `enforceEnemyDefenseBounds`.
- The hero stops with its circle clear of the foot: `heroWallStopY`, used by `clampPlayerOffWall` at the start of `tickDefensePlayer` and again after its movement step.
- A move that skips the physics step clamps itself with `clampYOffWall`: a hero blink (`castDefenseBlink`) and a stalker blink (`blinkStalker`) both stop on the field side of the line.
- An endless run draws no band. `bootstrapDefenseWorld` clears `defenseWallFace`, so `defenseWallFaceActive` reads false and the wall strip stays open to the hero and the crowd.
- The band is built before the hero sprite, so a body at the wall draws in front of the masonry, not behind it.
- A body that turns on the hero holds no wall standing spot (`wallBound`), so its spot frees for the crowd. A dead body leaves the same list, so its spot frees too. When more bodies than spots arrive, the next body joins the lightest column.

## Conventions

- **Content vs code:** new enemy = row in `enemies.json` + `src/ai/behaviors/*` if needed (ranged kiters reuse `behaviors/rangedKite.ts`). Changing boot-required JSON keys means updating `DATA_FIELDS.md` in the same PR (`dataFieldsDoc.test.ts` checks both ways).
- **Config vs docs:** `docParity.test.ts` fails when `public/data` and the docs disagree (night rows and `rewardGold`, the README night bound, the catalog counts README / ROADMAP quote — nights, spells, enemy families and tiers — the scene list, the structure Prices rows, talent tree headings, rarity labels). After a config edit run `npm run docs:sync`: it rewrites those parts and lists what it touched, adding a placeholder for a row or section that still needs a sentence. A talent tree dropped from `talents.json` is reported by line, not deleted: remove that section by hand. It never rewrites prose, so read the diff.
- **Vitest:** don't assert against shipped `public/data/*.json` values; use inline fixtures.
- **Combat:** Arcade bodies for movement; custom hitboxes for attacks. Player FSM `idle → windup → active → recovery` (damage only in `active`). Objective is `townWallHp`.
- **Input:** one owner at a time via `src/input/inputModality.ts`. Modals use `acquireModalInput` + `bindModalDimBackdrop`; host scenes react to `INPUT_MODALITY_CHANGED`.
- **Save safety:** extend `SaveGame` only with backward-compatible defaults in `createNewSave()` (`core/save/GameState.ts`).
- **Debug settings:** pixel-render toggles, world scale, SFX volume and cheats are stored on `SaveGame.debug` and applied when that save is loaded, so two slots can differ. Draw overlays (hitboxes, ranges, touch input, enemy paths, FPS, and the minimap toggle, which is off by default) stay on the session and are not written to the save. Fullscreen stays a device gesture. World scale still restarts an active Defense run (`core/render/worldPixelScale.ts`) and scales the defense footprint; HUD stays unscaled (`worldUnit` / `worldDisplayPx` in `config/worldScale.ts`). **Defense combat cheats** (`src/debug/debugCombat.ts`): *Ignore player aggro* stops player chase, chase memory, and melee swings on the player (enemies still siege the wall and damage fortifications). *Infinite wall HP* skips `subtractWallHp` on enemy wall hits (impact FX still play); fortified **structures** and breach damage are unchanged. *Sandbox night* (`applySandboxNightCheats` in `debugPresets.ts`) turns on infinite gold, zero spell cooldown, both of those combat cheats, and 100% SFX in one tap. Injection into AI lives in `DefenseEnemyTick` — `src/ai/` must not import `debug/`.
- **CI:** typecheck, Biome lint, knip (CI only — agents don't run it), `check:arch`, `check:data` (`public/data` references and level counts), `check:artifacts` (Actions artifact allowlist, retention ceilings, names and cleanup list), unit tests (`test:coverage` floors are in `vitest.config.ts` and only ever go up), build and Chromium Playwright must stay green. Scene tests (`src/**/*.scene.test.ts`) boot real Phaser under jsdom + `@napi-rs/canvas`; see [TESTING.md](./TESTING.md). Delete dead code rather than adding knip ignores. Merges to main publish Pages.
- **Balance:** prefer `npm run sim:economy` when changing `waves.json`, `loot.json`, shop prices, or affix power — [ECONOMY_SIM.md](./ECONOMY_SIM.md).
- **Defense pooling:** projectile sprites via `src/entities/projectilePool.ts` (`releaseProjectileSprite` on despawn); enemy shells via `DefenseEnemySpawner` + `reconfigureEnemyInstance`. Death only **retires** a shell (`retireDefenseEnemy`: timers, telegraphs, body, sprite, nameplate); it is **pooled** by `poolDefenseEnemy` when `DefenseRunState.filterDeadEnemies()` drops it from `run.enemies`, so a shell is never reused while still listed. Scene shutdown calls `destroyProjectilePool` / `destroyDefenseEnemyPool`.

## Related docs

[PERF_AUDIT.md](./PERF_AUDIT.md) · [PERF_LOAD_AUDIT.md](./PERF_LOAD_AUDIT.md) · [DATA_FIELDS.md](./DATA_FIELDS.md) · [ADVENTURE.md](./ADVENTURE.md) (daytime loop design and implementation; parallel work: claim WPs in [ADVENTURE_WORK_STATUS.md](./ADVENTURE_WORK_STATUS.md)) · [STRUCTURES.md](./STRUCTURES.md) · [WALL_DEFENSES.md](./WALL_DEFENSES.md) · [ENEMY_AI_PATH_DISTANCE.md](./ENEMY_AI_PATH_DISTANCE.md) · [ITEMS.md](./ITEMS.md) · [TALENTS.md](./TALENTS.md) · [TALENT_KITS.md](./TALENT_KITS.md) · [TALENT_FLAVOUR.md](./TALENT_FLAVOUR.md) (which tree owns which idea) · [ECONOMY_SIM.md](./ECONOMY_SIM.md) · [ENEMY_CHALLENGE.md](./ENEMY_CHALLENGE.md) · [TESTING.md](./TESTING.md) · [CI_RELEASES.md](./CI_RELEASES.md) · [WAVES.md](./WAVES.md) · [TOWN_ART.md](./TOWN_ART.md) (isometric town atlases) · [MANUAL_UI_CAPTURE.md](./MANUAL_UI_CAPTURE.md) · [ROADMAP.md](../ROADMAP.md)
