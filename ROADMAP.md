# Roadmap

Every item below still needs **some amount of work** (polish, content, tests, or engineering) unless marked done. Nothing except the noted engineering and install work is “finished” for a 1.0-quality release.

**Legend:** **Effort** — S (small), M (medium), L (large), XL (very large). **Baseline** — playable hook exists today; follow-up is polish or scope completion.

**Playable web build:** https://fred1878.github.io/DefenseGame/ (every merge to `main` via Pages; no version tags or GitHub Releases in the workflow).  
**Package version:** `0.1.0` (`package.json`) — informational only.

---

## Recently landed

| Work | Notes |
|------|--------|
| **Wall defenses (Milestone J)** | Gravewright's Yard + Fortify (daytime build screen), seven structures (palisade, spike trap, tar pit, powder keg, arrow turret, ballista, catapult; 2-3 tiers; Yard levels 1-3), per-enemy breach AI (`breachDetourCells` in `enemies.json`), persistent layout with wear and repair, Endless / Wave Planner layouts through an everything-unlocked Sandbox, Pixor CC0 art, `fortifier` sim strategy and `npm run sim:structures` ([docs/STRUCTURES.md](./docs/STRUCTURES.md)) |
| Crowd-aware sim win model + real-fight harness | `npm run sim:fights` replays sim saves in headless Chromium and fits the model (auto-cast rotation, weapon uptime, crowd, exposure); nights 13–20 retuned and checked in real fights ([ECONOMY_SIM.md](docs/ECONOMY_SIM.md)) |
| **Phaser 4.2.1** | Custom trimmed vendor chunk; Vite 8 / Vitest 5 |
| **Strict TypeScript** | `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `allowImportingTsExtensions` |
| **Nights 13–20, buy requests** | Campaign nights through 20 (`hpMul` / `damageMul` / elite groups), item tables to ilvl ~19, worse night drops, cheaper shop upgrades and rerolls, 8 wall levels, trader buy requests (Wants tab, 155% payout), win model re-weighted from real-combat runs (`e2e/win-model.spec.ts`) — see `docs/ECONOMY_SIM.md`, `docs/ITEMS.md`, `docs/WAVES.md` |
| **Test coverage** | Floors live in `vitest.config.ts` and only ever go up (see [TESTING.md](docs/TESTING.md)); real-Phaser scene tests run under jsdom + `@napi-rs/canvas` |
| **Combat targeting fixes** | [#340](https://github.com/fred1878/DefenseGame/pull/340) — chain-lightning first hop, nearest-enemy fallback skips dead enemies, projectile knockback at the impact point |
| **Damage numbers** | Pixelify Sans popups styled by damage type, pooled and combined per target |
| **Equipment (Milestone H)** | [#362](https://github.com/fred1878/DefenseGame/pull/362) — 11 slots (melee, ranged, helm, chest, hands, legs, boots, 2 rings, 2 trinkets); `public/data/items.json` with item levels, 5 rarities, random affixes and authored uniques; armour (diminishing), attack speed, spell power, damage, HP, move speed, lifesteal / burn / chain procs, element and named-spell boosts; weapons change attack style |
| **Inventory and drops (Milestone H)** | [#363](https://github.com/fred1878/DefenseGame/pull/363) — Gear panel (equip, unequip, compare, sort, sell for half price); end-of-night drops scaled by night from `public/data/loot.json`, with a `rollLoot` hook for adventure drops |
| **Shops and consumables (Milestone H)** | [#364](https://github.com/fred1878/DefenseGame/pull/364) — Trader in the night Market Stall (random stock, rerolls after each night) and Blacksmith at the Moon Brazier (catalogue unlocks by night; replaces the old damage upgrade); potions and bombs from `public/data/consumables.json`, usable in combat via buttons or Q / E |
| **Campaign night loot summary** | [#366](https://github.com/fred1878/DefenseGame/pull/366) — End-of-night overlay (result, gold, rarity-coloured drops, auto-sold items, wall HP) via `resolveCampaignNightEnd` / `NightLootSummaryPanel` |
| **Economy / progression sim** | [#367](https://github.com/fred1878/DefenseGame/pull/367) — `npm run sim:economy` Monte Carlo over real gear/loot/shop code; [docs/ECONOMY_SIM.md](./docs/ECONOMY_SIM.md) and [docs/ITEMS.md](./docs/ITEMS.md) |
| **Economy rebalance + shop upgrades** | [#371](https://github.com/fred1878/DefenseGame/pull/371) — Sell-back 30%, lost nights pay 15% and drop nothing, night 10 reward 170, cheaper late blacksmith items, stronger potions / bombs; Trader and Blacksmith upgrade 3 levels each in their shop panel (more / better stock, lower prices, masterwork items, paid trader reroll); 8 more sim profiles |
| **Talents (Milestone I)** | [#374](https://github.com/fred1878/DefenseGame/pull/374) — Talents screen from town: five stations opened by points spent anywhere, pick-one stations III and V, ranks with per-rank stat modifiers and procs that stack into gear stats (combat, Gear totals, economy sim), 1 point per night won, free reset; data in `public/data/talents.json` ([docs/TALENTS.md](./docs/TALENTS.md)) |
| **Seven talent trees + 21 pacts** | Blade, Destruction, Bone Choir, Survivor (18 nodes each), Kairos and Wager (19) and Defender (the ten old Marksman nodes parked there); Sorcery removed; all 21 tree pairs on the pact ring at the 4 / 8 / 12 ladder; seven-chip bar and fitted node labels; Kairos rebuilt around slow/stun control, Destruction around spell and bomb damage ([docs/TALENT_KITS.md](./docs/TALENT_KITS.md)) |
| **Code structure** | Import-cycle / layer gate (`npm run check:arch`), read-only tuning store (`src/tuning/gameTuning.ts` from `public/data/*.json`, including `gameplay.json` and `damage-numbers.json`), step-by-step save migrations, `scripts/` split into `build/` / `assets/` / `capture/` |

---

## Execution order (agent / team)

Do work in this sequence unless a PR blocks you. Steps **0** and **1** are **done**. **Next:** Milestone **B** (more campaign nights past 25 and night polish).

Spell interactions come next after remaining campaign polish because they sit on the spells already in the game. Town upgrades deepen the existing day phase and create the economy later systems spend into. Equipment shops need those buildings. Talents are a second progression layer on a character who can already wear gear. The wall-defense maze (Milestone J) was **moved ahead of G/H/I**: it is a large pathfinding and placement feature and a gold sink, and its first deliverable is the enemy breach AI, so nothing else blocks it. G/H/I follow-ups continue after it. Daytime adventuring is the largest new loop and is more rewarding once shops, gear, and upgrades exist to spend loot on.

| Step | Work | Effort |
|------|------|--------|
| **0** | Merge [docs PR #108](https://github.com/fred1878/DefenseGame/pull/108) (`REFACTOR_PLAN.md`, README, this roadmap) — **done** | S |
| **1** | **DefenseScene refactor** — **done** (PRs 1–12, P1, P2; pooling landed in `5bc75e1`). Historical plan: [docs/archive/REFACTOR_PLAN.md](./docs/archive/REFACTOR_PLAN.md) | L |
| **2** | Milestone **B** remaining content (more campaign nights past 25, night polish) | M–L |
| **3** | Milestone **C** remaining (cone art VFX, **spell interactions**; damage numbers — tuning only) | M–L |
| **4** | Milestone **J** — Wall defenses (Fortify: Gravewright's Yard, structures, **enemy breach AI first**) — core **done** (see Recently landed); moved ahead of G/H/I by decision; follow-ups below, design in [docs/STRUCTURES.md](./docs/STRUCTURES.md) | XL |
| **5** | Milestone **G** — Fully upgradeable town | L |
| **6** | Milestone **H** — Equipment, shops, and traders — core **done** (see Recently landed); follow-ups below | L |
| **7** | Milestone **I** — Talents — core **done** (see Recently landed); follow-ups below | L |
| **8** | Milestone **K** — Daytime adventuring and quests | XL |
| **9** | Milestone **D** — UX, audio, meta | L–XL |

The 2026 DefenseScene / touch-button / enemy-ranged file splits are done; history is in [docs/archive/REFACTOR_PLAN.md](./docs/archive/REFACTOR_PLAN.md).

---

## Milestone A — v0.1 web release

| Item | Effort | Baseline today | Remaining work |
|------|--------|----------------|----------------|
| Boot → Town → Defense loop | M | Yes | Endless training mode UX copy; scene transition polish |
| Portrait 540×1200 + touch input | M | Yes | Keyboard hints; accessibility |
| `localStorage` saves | S | Yes | Migrations and `fixtures/save-vN.json` are in place; add a fixture and a step in `core/save/migrations.ts` whenever `SAVE_VERSION` is bumped |
| CI + Pages deploy | S | Yes | Keep green under later feature PRs |
| README / agent docs | S | PR #108 | Keep synced as features land |

---

## Milestone B — Core loop (nights 1–25+)

| Item | Effort | Baseline today | Remaining work |
|------|--------|----------------|----------------|
| Waves nights 1–25 | M | Yes | Balance pass through night 25 (`WAVES.md`); nights 26+ still reuse the night-25 wave (`getWaveForNight`) until more rows exist |
| 18 enemy families (90 tiered rows) | L | Yes | More behaviors tied to buildings; tuning |
| Wall win/lose + `NightResult` | M | Yes | Clearer lose UX; endless vs campaign rules |
| Wall upgrades | M | Yes | More upgrade types — expanded in Milestone **G**. The smith damage upgrade was replaced by gear (Milestone **H**) |
| Gallows / spell bar buildings | S | Yes | Art and copy |
| **Campaign nights past 25** | M | Partial | Nights **1–25** are authored in `waves.json` / `WAVES.md`. The campaign still has no set end: on wins, `night` keeps advancing. **Night 26+** reuse the **night-25** wave until new rows land (same fallback `DataStore.getWaveForNight` already used below the last key). Future work is a 26+ ladder or a deliberate endless ruleset—not an end screen |
| **Town building wiring** | S | **Done** | Haunted Well (endless), Plague Clinic (wave planner), night Market Stall (Trader + Gear), daylit Market Stall (saves) |
| Endless concurrent spawn (if on `main`) | M | Partial | Polish, balance, docs |

---

## Milestone C — Spells & combat polish

| Item | Effort | Baseline today | Remaining work |
|------|--------|----------------|----------------|
| 28 spells in JSON | L | Yes | Balance, tooltips, VFX per spell |
| 8-slot spell bar + channeling | M | Yes | Cooldown UX, errors |
| Town spell sort panel | M | Yes | Mobile drag edge cases |
| Minimap + HUD chrome | M | Yes | Icons, scaling |
| **Cone / cone-of-fire VFX** | S | Gameplay only | Replace `SpellConeFx.ts` Graphics wedge with art |
| **Enemy + projectile pooling** | L | Yes | Landed (`projectilePool.ts`, `DefenseEnemySpawner`); profile on low-end phones |
| **Spell interactions / combos** | L | No | Spells affect each other: freeze + lightning shatters, fire spreads through groups, rain boosts lightning, and similar combos. Reward spell-bar order and timing |
| **Damage numbers** | M | Yes | Tuning only (`public/data/damage-numbers.json`, applied via `src/config/damageNumbers.ts`) |

---

## Milestone G — Fully upgradeable town

Deepen the existing day phase so the town itself is the long-term progression surface.

| Item | Effort | Baseline today | Remaining work |
|------|--------|----------------|----------------|
| Upgradeable walls | M | Partial | Wall HP upgrades exist (with an upgrade confirmation panel); eight built-in wall defenses are wired ([WALL_DEFENSES.md](./docs/WALL_DEFENSES.md)); Wall Sentry has 8-direction sprites, the other seven use markers, and more tiers/visuals remain |
| Economic buildings (income) | L | No | Buildings that generate gold (or materials) between nights; upgrade their yield |
| Market stalls | M | Wired | Night stall is the Trader (3 upgrade levels: stock, rarities, prices, reroll), daylit stall holds saves; more stall types |
| Blacksmith | M | Shop | Moon Brazier sells a catalogue unlocking by night, with 3 upgrade levels (discount, masterwork stock, earlier unlocks); add crafting, reforging affixes or upgrading item level |
| Traders | M | Partial | One Trader with daily random stock; add visiting traders or themed stock |
| Town centre | L | No | A central building that unlocks civic upgrades and later features |
| Upgrade the buildings themselves | L | Partial | Every building has tiers (look, bonuses, unlocks), not only a single purchase |

---

## Milestone H — Equipment, shops, and traders

| Item | Effort | Baseline today | Remaining work |
|------|--------|----------------|----------------|
| Gear slots and stats | L | **Done** ([#362](https://github.com/fred1878/DefenseGame/pull/362), [#363](https://github.com/fred1878/DefenseGame/pull/363)) | Balance pass once more nights exist; more uniques and affixes; gear visuals on the player sprite |
| Equipment shops / traders | L | **Done** ([#364](https://github.com/fred1878/DefenseGame/pull/364)) | Shop upgrade tiers done; buy-back of sold items |
| Consumables | M | Potions and bombs | More types (shields, wall repair kits, scrolls); a consumable belt / slot choice |
| Adventure drops | M | Hook only (`rollLoot`) | Wire into daytime adventures (Milestone **K**) with their own loot tables |
| Item sets and crafting | L | No | Set bonuses, salvage into materials, crafting at the blacksmith |
| Stash | S | No | Storage beyond the 40-slot bag |

---

## Milestone I — Talents

| Item | Effort | Baseline today | Remaining work |
|------|--------|----------------|----------------|
| Talent tree / points | L | **Done** — seven trees (Blade, Destruction, Bone Choir, Kairos, Wager, Survivor, Defender), five stations, pick-one III/V, 21 pacts, free reset ([docs/TALENTS.md](./docs/TALENTS.md)) | Values are placeholders waiting for sign-off (points per night, station gates, tree cap, effects) |
| New-tree kits | L | Blade, Destruction, Kairos and Wager have kits (melee stacks and parries; spell/bomb damage; slow/stun control with Rewind; crits and the wager coin) | Bone Choir (risen allies) and Survivor (tank wage); node-by-node plan in [docs/TALENT_KITS.md](./docs/TALENT_KITS.md). Defender's own kit replaces the parked ranged nodes |
| Town perks | M | No | Talents for shops, walls and gold (needs town stats in the bonus sum) |
| More point sources | S | Nights won only | Quests and adventures (Milestone **K**); show "+1 talent point" on the night summary |

---

## Milestone J — Wall defenses (tower-defense maze)

The player builds and expands defences in the night area over time, shaping how enemies path — a maze they grow between nights, not a one-off placement. Design, data and phases: [docs/STRUCTURES.md](./docs/STRUCTURES.md).

| Item | Effort | Baseline today | Remaining work |
|------|--------|----------------|----------------|
| More ground to defend | L | Yard L3 widens the build band to rows 1-18 | More build plots over the campaign; a bigger field |
| Real-fight checks for structures | M | `sim:economy` models structures (`fortifier`, `sim:structures`); `sim:fights` replays saves without them | Replay saves with `defense.structures` in the real game and fit the structure power terms |
| Siege rage | S | Stalled enemies bash after `stallBreachMs` only | Optional extra structure damage the longer a seal holds a wave |
| Per-tier art for traps, turrets and the keg | S | One body sprite per type; palisade has three tiers | Distinct L2 / L3 sprites |
| Witchfire brazier (a fire tower) | M | Not built | Optional later structure |
| Built-in wall defenses | L | Wired: 8 defenses unlocked by wall level, Wall Sentry 8-direction sprites, upgrade sheet rows and tests ([WALL_DEFENSES.md](./docs/WALL_DEFENSES.md)) | Final sprite art and FX for Beacon Flare, and a sim/power-model pass |

---

## Milestone K — Daytime adventuring

Leave town during the day, then bring the proceeds back for the night's defense. **Full plan:** [docs/ADVENTURE.md](./docs/ADVENTURE.md).

**Design locked in that doc:** all daytime content is **optional but well rewarded** with **varied reward archetypes** (special shops, next-night buffs, support allies, cap-raise materials, permanent unlocks, plus loot/gold); each calendar day has **morning / afternoon / evening** with **segment-exclusive** activities; activities cost **1–3 segments** (a long adventure can use the **whole day**); adventure **failure = wasted time only** (v1); **new adventure maps** (small through much larger than the 9×22 defense field); **Gallows Square** opens the **day / adventure menu** during the day — **Start night** moves there, not an instant tap on the square.

| Item | Effort | Baseline today | Remaining work |
|------|--------|----------------|----------------|
| Day planner + segments | L | Gallows starts night directly | Segment state on save; menu from Gallows; explicit night start (P1 in progress) |
| Leave town and explore | XL | Town and defense only | `AdventureScene` + `adventure-maps.json` (larger than defense); duration 1–3 segments |
| Daytime quests | L | No | Quests tied to segment-exclusive boards (e.g. evening) |
| Money and loot for the night | M | Night gold only | Reward bundles: loot/gold plus buffs, materials, shops, allies, permanents ([ADVENTURE.md](./docs/ADVENTURE.md#reward-archetypes)) |

---

## Milestone D — UX, audio, meta

| Item | Effort | Baseline today | Remaining work |
|------|--------|----------------|----------------|
| Title screen | M | No | Scene before Town |
| Settings menu | M | No | Volume, controls |
| Pause menu (player-facing) | M | No | Not only debug overlay |
| Tutorial | L | No | First night guidance |
| Audio / music | L | Partial | SFX for melee, fire and coins (`src/audio/`); no music, settings or volume yet |
| Walk-cycle animations | L | Partial | Five enemy lines animate (grunt, ward, fast_sapper, skirmisher, bruiser) as `placeholderArt`; the rest still use static facings |

---

## Milestone E — Engineering

| Item | Effort | Baseline today | Remaining work |
|------|--------|----------------|----------------|
| `DefenseScene` decomposition | L | Done (see execution order steps 0–1) | Further splits and scene-test coverage are follow-up; archived plan line counts are stale |
| `touchButton` / `EnemyRangedCombat` splits | — | Done ([#133](https://github.com/fred1878/DefenseGame/pull/133), [#134](https://github.com/fred1878/DefenseGame/pull/134)) | — |
| `defenseNightLogic` pure guard | S | Yes | Keep covered when moving `endNight` |
| Strict TypeScript + coverage floors | M | Yes | Floors are in `vitest.config.ts` and only ever go up; see [TESTING.md](./docs/TESTING.md) |
| `SAVE_VERSION` migration tests | S | **Yes** | `migrations.ts` plus `fixtures/save-v1.json` / `save-v2.json`; add a fixture and a step when bumping the version |
| Deprecated API cleanup | S | Partial | `@deprecated` shims (`DefenseWaveSpawner`, legacy save `autoCast`, spell spawn helpers) — `main.ts` removed |
| Vitest worker reuse | S | **Yes** | Shared-worker project uses `isolate: false`; files that call `vi.mock` / `vi.doMock` run in the isolated project |
| Balance tooling | S | **Yes** | `sim:economy` for tuning; keep wave/loot docs in sync with sim defaults |

---

## Proposed additions (backlog)

Candidates not yet in a milestone table above. Pull into execution order when a step owner is free.

| Item | Effort | Rationale |
|------|--------|-----------|
| **Player melee crit** | S | `BruiserPlayerCritHitFx` exists; wire crit chance from gear and reuse FX |
| **Gear on player sprite** | M | Equipped items visible in Defense (at least weapon silhouette) |
| **Spell cooldown / error UX** | S | Clear feedback when cast fails (OOM, channel interrupted, no target) |
| **Lose-night UX** | S | **Done** — wall/player campaign copy, progress notes, training/sim HUD lines |
| **Expand Vitest into scenes** | L | Real-Phaser scene tests exist (`src/**/*.scene.test.ts`, jsdom + `@napi-rs/canvas`); add more coverage of the scene orchestrators |
| **Dependabot + secret scanning** | S | Repo settings — keep `package-lock.json` patchable without manual audit |
| **Accessibility pass** | M | Touch targets audit, contrast on HUD text, reduced motion for screen shake |
| **Spell bar mobile drag** | S | Town spell sort panel edge cases at screen borders (called out in Milestone C) |
| **Night 26+ telemetry hooks** | S | Debug-only counters for how many saves sit past the current content limit (shows where to aim the next authored nights) |

---

## Optional leftovers

These were looked at in the 2026 structure work and deferred as low value. Do not treat them as open plan items:

- A `WorldScale` value object for the many `worldUnit` call sites (each call is one Map lookup; a scale change already restarts the scenes).
- A discriminated `behaviorState` on enemies in place of the optional per-behaviour fields (a type-only gain that would touch pooling, reconfigure, and many tests).

## Related docs

- [README.md](./README.md)
- [docs/AGENTS.md](./docs/AGENTS.md)
- [docs/DATA_FIELDS.md](./docs/DATA_FIELDS.md)
- [docs/ECONOMY_SIM.md](./docs/ECONOMY_SIM.md)
- [docs/ITEMS.md](./docs/ITEMS.md)
- [docs/archive/REFACTOR_PLAN.md](./docs/archive/REFACTOR_PLAN.md)
- [docs/CI_RELEASES.md](./docs/CI_RELEASES.md)
- [docs/TESTING.md](./docs/TESTING.md)
- [docs/WAVES.md](./docs/WAVES.md)
