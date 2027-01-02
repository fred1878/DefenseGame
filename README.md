# DefenseGame

Top-down **real-time action RPG**: upgrade your town **by day**, defend the **north wall by night**. Built with **Phaser 4**, **Vite**, and **TypeScript** — no game editor, all logic in code + JSON.

**Portrait touch UI:** design resolution **540×1200** (9:20), scaled with Phaser `FIT` for phones and desktop browsers.

## Play

| Build | URL |
|-------|-----|
| **Latest (GitHub Pages)** | https://fred1878.github.io/DefenseGame/ |
| **Local dev** | `npm run dev` → http://127.0.0.1:5173 |

After merging to `main`, Pages updates automatically (see [docs/CI_RELEASES.md](./docs/CI_RELEASES.md)).

---

## What you do in the game

1. **Town (day)** — Spend gold on wall upgrades; shop at the **Moon Brazier** (blacksmith gear) and **Market Stall** (trader, night); arrange spells on the 8-slot bar; manage gear in the bag; then open the Day Planner from **Gallows Square** to do optional daytime activities, quests and adventures, or start the night.
2. **Adventures (day)** — Optionally leave town for real-time adventures across single maps or multi-map routes, completing objectives and quests and bringing back rewards.
3. **Defense (night)** — Move with the virtual stick, melee/ranged/auto combat, cast spells, use potions/bombs, keep wall HP above zero, clear waves.
4. **Results** — Win or lose returns a `NightResult`; gold, loot, and wall damage apply in town (campaign shows a loot summary). Progress saves to **`localStorage`**.

**Campaign content today:** nights **1–25** in `public/data/waves.json` (6–20 step up in bodies and add the herald, splitter and shaman; 17–20 add tier-4 bodies; 21–25 are a tier-4 core with a tier-5 spearhead). The campaign has no set end — **25 is just the current content limit**. Until nights 26+ are authored, `DataStore.getWaveForNight` **reuses the night-25 wave** for them.

---

## Features implemented

Verified against the current codebase (not a wish list):

| Area | Detail |
|------|--------|
| **Scenes** | `BootScene` (load JSON + assets), `TownScene`, `TownShopInteriorScene`, `DefenseScene`, `AdventureScene`, `FortifyScene`, `EndlessModeSetupScene`, `WavePlannerSetupScene`, `DebugMenuScene` |
| **Save** | `GameState` persist/restore (autosave); five manual slots from the daylit Market Stall; town reset (tap twice on Town) |
| **Enemies** | **18 enemy families** (90 tiered rows), JSON-driven stats/behaviors (`public/data/enemies.json`) |
| **Waves** | **25 authored nights** of scheduled groups + gold rewards; per-group `hpMul` / `damageMul`, elites |
| **Town** | Layout from `town_layout.json`; wall upgrades via Witchlight Beacon; **Moon Brazier** opens blacksmith + gear; **night Market Stall** opens trader + gear; daylit beacon opens spell sort panel |
| **Gear & inventory** | 11 equipment slots plus an unlockable Relic slot, 40-slot bag (45 with the `bag_row_5` permanent), compare/sell/equip; night and adventure drops from `loot.json`; stats and procs from `items.json` ([#362](https://github.com/fred1878/DefenseGame/pull/362)–[#363](https://github.com/fred1878/DefenseGame/pull/363)) |
| **Shops & consumables** | Trader (random stock, rerolls each night) and blacksmith catalogue (unlock by night); potions/bombs in combat ([#364](https://github.com/fred1878/DefenseGame/pull/364)) |
| **Daytime adventures** | Day Planner (morning, afternoon, evening); town and adventure activities across 23 maps and 7 multi-map routes; quest chains; rewards include gold, loot, night buffs, materials, special shops, four companion contracts and permanent unlocks ([docs/ADVENTURE.md](./docs/ADVENTURE.md)) |
| **Talents** | Seven trees (Blade, Destruction, Bone Choir, Kairos, Wager, Survivor, Defender) from the town Talents screen; 2 starting vigils and 2 more per night won, plus `talentPoint` rewards from daytime activities and quests; data in `talents.json` ([#374](https://github.com/fred1878/DefenseGame/pull/374), [docs/TALENTS.md](./docs/TALENTS.md)) |
| **Endless / wave planner** | Haunted Well opens endless training (pick enemies + caps); Plague Clinic opens the wave planner (build a custom night) |
| **Save menu** | Daylit Market Stall opens five slots. The run autosaves into the slot it was started or loaded from (a fresh install claims Slot 1), which is marked **LIVE · AUTOSAVE** in the menu; an empty slot offers **Save**, which copies the current run into that slot, and **Start New Save**, which begins a Night 1 run there; Save copies the current run into the selected slot, and the slot just saved becomes the live autosave slot, and deleting the slot you are playing restarts it from the beginning. Older slots (and the autosave) are migrated to the current `SAVE_VERSION` through `src/core/save/migrations.ts`; a slot written by a newer build is labelled "Saved by a newer version" and asks for confirmation before overwrite. |
| **Night loot summary** | Campaign end-of-night overlay: result, gold, rarity-coloured drops, wall HP ([#366](https://github.com/fred1878/DefenseGame/pull/366)) |
| **Menus** | Settings in Town for separate sound-effect and music volume; adventure Pause menu (Resume, Settings, Abandon outing) |
| **Enemy animation** | Idle, walk and attack clips for all 18 enemy families; most are still flagged as placeholder art |
| **Audio** | SFX for melee slashes, fire whoosh and coin gain/spend (`src/audio/`, `public/assets/audio/sfx/`), looping music for Town, Defense and daytime screens, and a Settings panel for separate SFX and music volume |
| **Performance** | Enemy and projectile pooling in Defense |
| **Combat** | Melee arcs, ranged shots, enemy melee/ranged/lob/arrow-rain behaviors, A* pathing, knockback, focus target |
| **Spells** | **29 spells** in `spells.json`; **8 equipped slots** (4×2); channeling, ground targeting, auto-cast (long-press); cooldown UI |
| **HUD** | Combat chrome, spell bar, cast bar under player, minimap (debug toggle, off by default), mode/auto toggles, wall/night status text |
| **Debug** | Hitboxes, touch overlay, enemy paths, minimap toggle (session-only); world pixel scale and cheats (stored in the save) |
| **Deploy** | Versioned bundles + `version.json` cache bust on Pages |

**Not implemented yet:** title screen, player-facing pause menu for night defense, tutorial, **campaign nights past 25** (25 is the content limit, not the end; the night-25 wave repeats until 26+ are authored), spell combos, full upgradeable-town economy. Equipment, talent and daytime adventure cores **are** in — see [roadmap](./ROADMAP.md) for follow-ups (stash, gear visuals, crafting, talent sign-off).

See [ROADMAP.md](./ROADMAP.md) for checklist milestones.

---

## Controls (touch)

### Town

| Input | Action |
|-------|--------|
| Building buttons | Upgrade (where wired), open spell bar, or status text |
| **Market Stall (Daylit)** | Open the save menu (multiple slots) |
| **Gallows Square** | Open the Day Planner to commit to activities and adventures or start the night (starts the night directly before the first town day exists) |
| **Settings** | Town header: sound-effect and music volume |
| **Fullscreen** | Icon left of the gold purse; toggles when supported (dimmed on iOS) |
| **Debug** | Cog icon, bottom-left: debug menu overlay |

### Defense

| Input | Action |
|-------|--------|
| **Virtual stick** (lower area) | Move; interrupts spell channeling |
| **ATK** | Manual attack (melee arc or ranged shot per mode) |
| **MEL** toggle | Cycle **Melee / Ranged / Auto combat** |
| **AUTO** toggle | Auto attack when off-stick |
| **Spell slots** | Tap to cast; long-press toggles per-slot auto-cast |
| **Tap enemy** | Focus target (for facing and some spells) |
| **Tap / hold a structure** | Show its exact HP briefly; keep holding to keep it visible |
| **Ground spells** | Tap/drag aim when casting ground-target spells |
| **Debug** | Debug menu (pauses combat scene) |

### Current target

In both adventure combat and night defense, a gently pulsing cyan ellipse with inward-pointing side chevrons marks the ground under the hero's current target (`src/scenes/defense/CurrentTargetRing.ts`). It follows the visible focused enemy while that enemy is in attack range, and otherwise the nearest visible enemy in range for the current attack mode. If no enemy is in range, it marks a visible manual focus if there is one. When the target dies, the ring moves to the next target or hides if none remain. It is drawn above the ground and below actors and nameplates, and scales with the map's `actorScale`. Each combat scene creates one ring and reuses it. The existing amber manual-focus marker, elite auras and spell aim reticle are unchanged.

### Enemy HP bars and status effects

In both adventure combat and night defense, an enemy's nameplate HP bar changes colour while the enemy has a status effect: icy cyan for stun and root, pale blue for slow, frost damage over time and Brittle, purple for curse and shadow damage over time, orange for burn, and dark red for bleed and physical damage over time. If several are active, the bar shows the highest-priority status; see [enemy HP bars](./docs/DAMAGE.md#enemy-hp-bars). The bar returns to its normal red when no such status remains.

### Adventures

Adventures use the same spell bar and loadout as Defense. **Flee** ends the run as a failure and keeps the time spent. **Pause** opens Resume, Settings and **Abandon outing**; abandoning restores the day to before the commitment.

Keyboard is not a first-class control path; the game targets touch.

---

## Getting started

**Requirements:** Node **≥ 24** (see `.nvmrc` / `package.json` `engines`).

**Install (agents and low-resource VMs): run exactly this, once:**

```bash
npm run setup -- --with-tsc-biome
```

**Never run** `npm ci`, `npm install`, or `npm install --no-save typescript @biomejs/biome` (or any `npm install` after setup). The command above already installs Vite, Vitest, jsdom, TypeScript (locked 5.9.3), Biome (2.6.9) and the vendored Phaser bundle (~230 MB). Then `npm run dev`, `npm test`, `npm run perf`, `npm run build:app`, `npm run typecheck` (full `tsconfig.json` in CI, `tsconfig.lean.json` on the lean tree). `npm run setup` without the flag is a smaller tree without tsc/Biome.

Full toolchain (Playwright, knip, coverage, `build:phaser`; ~700 MB, big machines only): `DEFENSEGAME_FULL_INSTALL=1 npm install --include=dev`. GitHub Actions runs `npm ci --include=dev`.

```bash
npm run dev          # Vite dev server
npm run build        # tsc + production bundle → dist/ (full install; lean: npm run build:app)
npm run preview      # serve dist locally
npm run verify       # typecheck + Biome lint + check:arch + check:complexity + check:data + check:assets + check:artifacts + check:shared-state + check:coverage-ignores + Vitest (default check)
npm run sim:economy  # headless balance sim → sim-output/ (see docs/ECONOMY_SIM.md)
npm run typecheck    # src + configs here; adds e2e on a full install (what CI runs)
npm run lint         # Biome lint + format check; any warning fails
npm run format       # apply Biome formatting
npm run knip         # dead files/exports/deps (CI only; not part of verify)
npm run test         # Vitest (unit tests + real-Phaser scene tests)
npm run test:coverage
npm run build:e2e    # build with VITE_E2E hooks
npm run test:e2e     # Playwright (run build:e2e first)
```

**CI gate (agents):** `main` only accepts PRs with green **`verify`** and **`e2e`** checks, run on GitHub runners. Locally `npm run verify` is the inner loop; the lean install above is all you need.

**Refresh `main` before branching:** `git fetch origin main:refs/remotes/origin/main` then `git switch -c <branch> origin/main`. Plain `git fetch origin main` updates only `FETCH_HEAD`, so `origin/main` goes stale and new work starts behind the real `main`.

---

## Project structure

```text
src/
  bootstrap.ts         # Dynamic import of gameMain (production entry)
  gameMain.ts          # Phaser.Game, scene list, viewport binding
  config/              # Layout/engine constants (not gameplay numbers)
  content/             # Asset manifests, spell catalog wiring
  core/                # DataStore, save types/migrations, display scale
  tuning/              # Read-only gameplay store (`tuning(key)`), filled from public/data JSON
  gear/                # Items, inventory, shops, loot, night summary
  talents/             # Talent tree rules and runtime
  sim/                 # Economy simulator (npm run sim:economy)
  input/               # Virtual stick, input modality, modal backdrop
  combat/              # Damage, spells, hitboxes, FX
  debug/               # Debug flags and drawers
  entities/            # Player, Enemy, Projectiles
  ai/                  # EnemyBrain + behaviors
  pathfinding/         # Nav grid, A*
  scenes/              # Boot, Town, Defense, Fortify, setup screens, DebugMenu (+ scenes/defense/*, scenes/fortify/*, scenes/loading/*, scenes/town/*)
  systems/             # Wave spawner, night-end rules, endless roster/scheduler
  audio/               # SFX and music
  ui/                  # HUD, panels, touch controls, theme, layout helpers
  world/               # Ground layers, camera, spawn points
  test/                # Vitest stub, fakes, and real-Phaser scene harness
  e2e/                 # Test hooks (VITE_E2E / ?e2e=1)
public/data/           # Runtime JSON (see below)
scripts/               # build/, assets/, capture/, plus check-architecture, econ-sim, sim-fights
e2e/                   # Playwright specs
docs/                  # AGENTS, ADVENTURE, DATA_FIELDS, ITEMS, TALENTS, STRUCTURES, ECONOMY_SIM, TESTING, CI, WAVES
```

---

## Data files (`public/data`)

Loaded at runtime in `BootScene` via `DataStore`:

| File | Purpose |
|------|---------|
| `player.json` | Player combat/movement tuning, required `bodyRadius`, melee engage slack, `endlessPanelDefaultConcurrent` |
| `defense-maps.json` | `defaultMapId`, per-map `field` (cols/rows), obstacle placements (`tileX`/`tileY`/`textureKey`), optional ordered `art.layers` (scatter, strip, place) plus a wall `art.gate`, and optional `gameplay` switches (south, side or road spawns, gate start, gate wall target, gate-only wall damage and a north or south wall); `?map=<id>` selects a map (e.g. `night-field`, `night-crossroads`, `night-plaza`) |
| `entity-physics.json` | Nav clearance margins + `knockbackVelocityCapMult` |
| `enemy-ai.json` | Global chase/aggro (`playerAggroRadiusWu`, `playerChaseMemoryMs`, `wallVelocityBlendMs`, `northWallMeleeStandoffWu`), pathing and per-behaviour movement |
| `gameplay.json` | Global rules: wall HP, wave spawn band, elite label threshold, shared combat timings, feel |
| `wall_defenses.json` | Wall defenses granted by wall level (sentries, pitch, scorpions, ward, braziers, rally, scorched ground, beacon) |
| `damage-numbers.json` | Damage popup typography, colours, pooling and combining |
| `hit-flash.json` | Hit-flash timing and colours |
| `spell_input.json` | Virtual stick thresholds for spell interrupt vs movement, aiming defaults |
| `enemies.json` | HP, speed, damage, `behavior`, required `bodyRadius` and explicit `combat` tuning, textures |
| `waves.json` | Per-night spawn groups (`atMs`, `enemyId`, `count`, `intervalMs`) and `rewardGold` |
| `items.json` | Gear templates: slots, rarities, affixes, uniques |
| `loot.json` | Night-end drop tables scaled by campaign night |
| `consumables.json` | Potions, bombs (charges, combat use) |
| `shops.json` | Trader stock tiers and blacksmith catalogue unlock nights |
| `talents.json` | Talent tree: branches, ranks, costs, effects |
| `buildings.json` | Upgrade defs: `wall`, `blacksmith` (`costByLevel`, effects) |
| `town_buildings.json` | Town menu labels, textures, `upgradeId` / `opensDayPlanner` / `opensSpellBar` / `opensShop` / `opensEndlessMode` / `opensWavePlanner` |
| `day_activities.json` | Day planner activity rows: segment cost, night window and reward lines |
| `adventure-maps.json` | Adventure map ids, place names, spawn zones, stage layout and optional backdrop art |
| `adventure_routes.json` | Multi-map route legs and travel beats |
| `adventure_encounters.json` | Per-map encounter objectives, spawn groups and loot |
| `adventure_random_events.json` | Random event pool gated by activity id |
| `day_reward_profiles.json` | Night-band reward bundles referenced by activities |
| `quests.json` | Quest chains, steps and step rewards |
| `night_buffs.json` | Next-night buff definitions and handler ids |
| `town_materials.json` | Cap material ids, sources and spend targets |
| `allies.json` | Ally combat stats and contract metadata |
| `day_shops.json` | Segment vendor unlocks and stock tables |
| `permanents.json` | Permanent upgrade id registry |
| `town_layout.json` | Building slot positions on the town screen |
| `spells.json` | Full spell catalog (damage, channeling, targeting, per-spell geometry/timing, knockback, icons) |
| `structures.json` | Wall structures (palisade, spike trap, tar pit, powder keg, arrow turret, ballista, catapult): tiers, costs, HP, breach detour, layout limits, wear and repair |

Edit these JSON files to change gameplay numbers. Boot fetches them at runtime; the economy sim and some tests also import the same files (that double path is intentional, so values stay easy to edit). After load, values are frozen in the read-only store `src/tuning/gameTuning.ts` (`tuning(key)`). Field reference: [docs/DATA_FIELDS.md](./docs/DATA_FIELDS.md). Prefer new JSON rows over growing scene files (the 2026 file-split history is in [docs/archive/REFACTOR_PLAN.md](./docs/archive/REFACTOR_PLAN.md)).

---

## Testing and CI

| Workflow | Trigger | What runs |
|----------|---------|-----------|
| `ci.yml` | PR to `main` (required check) / push to `main` | **verify** (typecheck, Biome lint, knip, Vitest coverage, build), then conditional **e2e** (Playwright) |
| `pages.yml` | Push to `main` | Publish `dist/` to GitHub Pages |

Details: [docs/TESTING.md](./docs/TESTING.md), [docs/CI_RELEASES.md](./docs/CI_RELEASES.md).

---

## Documentation

| Doc | Description |
|-----|-------------|
| [docs/AGENTS.md](./docs/AGENTS.md) | Architecture, data formats, commands, agent workflow |
| [docs/ADVENTURE.md](./docs/ADVENTURE.md) | Day planner, daytime adventures and quests |
| [docs/ITEMS.md](./docs/ITEMS.md) | Rarity, item level, affixes, sets and the Traitwright (gear) |
| [docs/TALENTS.md](./docs/TALENTS.md) | Talent tree rules, current talents, placeholder values |
| [docs/TALENT_FLAVOUR.md](./docs/TALENT_FLAVOUR.md) | Which tree owns which idea, and what each tree carries as secondary |
| [docs/ECONOMY_SIM.md](./docs/ECONOMY_SIM.md) | Headless progression / balance simulator |
| [docs/DATA_FIELDS.md](./docs/DATA_FIELDS.md) | Every boot-required JSON field (checked by `dataFieldsDoc.test.ts`) |
| [docs/TESTING.md](./docs/TESTING.md) | Unit/e2e test map and CI gates |
| [docs/archive/REFACTOR_PLAN.md](./docs/archive/REFACTOR_PLAN.md) | Completed Nov 2026 file-split plan (historical; line counts are stale) |
| [ROADMAP.md](./ROADMAP.md) | Milestones and known gaps |
| [docs/WAVES.md](./docs/WAVES.md) | Night-by-night wave reference |
| [docs/CI_RELEASES.md](./docs/CI_RELEASES.md) | Deploy and CI |

---

## License / assets

Game code in this repository is developed for the DefenseGame project. Art and spell assets under `public/assets/` include placeholders and synced MRPG-derived assets (see `scripts/` for sync tooling).