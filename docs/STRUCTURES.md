# Structures, Fortify and the breach AI (Milestone J)

Between nights the player visits **Gravewright's Yard** (new Town building) and opens **Fortify**: a scrollable view of the real night field on its 64 px tile grid where they place palisades, traps and turrets. The layout **persists between nights** with wear and repair. At night the same structures fight alongside the hero, and enemies **break through** structures when walking around is too long or impossible.

Status: implemented (Milestone J, phases P0-P12 done). This page is the design and data reference; keep it in sync with `public/data/structures.json`.

## Decisions (owner-confirmed)

- The layout persists between nights (wear on won nights only; a lost night keeps end-of-night damage, no refunds).
- The field **can be fully blocked**; there is no lane rule. Enemies breach instead.
- Per-enemy willingness to bash walls: `breachDetourCells` on every `enemies.json` row, global fallback `structures.json -> breach.defaultDetourCells`.
- Endless and Wave Planner are **debug modes**: they use the base layout (default) or a saved sandbox layout as a throw-away full-HP copy and never persist wear.
- Sandbox layouts have **everything unlocked** (all types and tiers) and there is **no copy-to-base**. Sandbox opens from Fortify, so the Yard must be level 1+.
- Yard costs 15 / 45 / 90 gold; unlocks at night 3.
- Building is cheap: every structure build, upgrade and repair price was halved after the PR #405 review (Yard 30 / 90 / 180 became 15 / 45 / 90). Halved prices round **.5 up** to whole gold (palisade 15 / 25 / 40 became 8 / 13 / 20); see "Prices" below.
- Art: Pixor library (CC0) recoloured to the field palette; see "Art pipeline".
- Milestone J moved ahead of G/H/I in `ROADMAP.md`.

## Phases (one commit each)

P0 docs and roadmap · P1 data + save + placement · P2 structures in the night world · P3 breach AI A (melee/siege) · P4 breach AI B (ranged, crowds, performance) · P5 Yard + Fortify v1 (palisade) · P6 HP, wear, repair, night end · P7 traps · P8 turrets · P9 upgrades and Yard levels · P10 layouts for Endless / Wave Planner · P11 balance + sim · P12 art pass and polish (all phases done).

## Breach AI

Solid structures are **soft obstacles** for enemy pathfinding. `findPath` (in `src/pathfinding/astar.ts`) is given a per-enemy-kind `BreachProfile`: entering a structure costs its step plus `extraCost[breakId]` **once** (moving between cells of the same structure costs only the step), so A* simply picks the cheaper of walking around and bashing through, whatever the wall's depth. Rocks stay hard walls.

- `extraCost = T x (hp / referenceHp) x own / (own + attackers)`; `T = (breachDetourCells ?? defaultDetourCells) x detourScale`, then capped at `maxDetourCells` (the cap applies to the scaled value). `referenceHp` is the L1 palisade's HP (derived, not configured). `T` is the detour (nav cells, 16 px) at which an enemy is indifferent for a full-HP L1 palisade it attacks alone. Tougher walls cost more, damaged walls less, and a wall already under attack gets cheaper for everyone (crowds converge on one breach).
- `own` / `attackers` are damage per second against structures (`attackers` sums the dps of every enemy in reach of that structure, swinging or not); cost arrays are cached per enemy kind and rebuilt only when a structure crosses a 25% HP bucket or the rounded attacker dps on a structure changes.
- **Hysteresis:** the structure an enemy is committed to costs `hysteresis` (0.75) of its cost on a replan, `committedDiscount` (0.5) while it is mid-swing. This is a one-sided sticky discount (alternatives are never penalised), so it does not flip targets.
- `nav.breach` records the first structure on the chosen path. When the enemy is in reach, `resolveBreachAttack` (`DefenseEnemyBreach.ts`) points its normal wall attack at the nearest point of that structure; the hit calls `DefenseStructures.damage` instead of the town wall. Damage is `combat.wall.damage x (structureDamageMul ?? structureDmgMul)`.
- **Stall fallback:** an enemy that is heading somewhere but barely moves for `stallBreachMs` next to a structure bashes it anyway (physics got it stuck on a corner). That target survives replans until the structure falls or the enemy moves more than twice its reach away.
- A destroyed solid marks the nav grid dirty; it is rebuilt once at the next nav read (a keg chain is one rebuild). Enemies that were bashing it replan immediately; everyone else replans over the next 8 frames (16 ms apart) so the A* runs do not all land on one frame.
- Retreating enemies never breach (`replanEnemyPath(..., allowBreach = false)`).
- Nav note: the clearance band plus the coarse 16 px cells make a **one-tile gap** between palisades impassable for A*; enemies treat it as a wall and bash a neighbour. Two tiles is a real hole.

Ranged kits (sentry/arrow-rain archers, javelineer, lobber, reaver) bash from point-blank: the attack target carries `structure: true`, which lifts their minimum-volley distance (`rangedMinDistance`). Their dps against structures uses the ranged kit's attack cycle (`enemyWallCycleMs`).

Performance (`npm run perf`, headless tick harness, one dev machine): 113 enemies cost ~2.3 ms/frame on an open field and ~1.8 ms/frame against a sealed field of 20 structures, so no per-profile flow field or staggering was needed.

Tuning knobs: `breach.detourScale` (one number for all enemies), each enemy row's `breachDetourCells` / `structureDamageMul` in `enemies.json`. Debug: the "enemy paths" overlay outlines each enemy's breach target.

## Yard and Fortify (v1)

- **Gravewright's Yard** is a Town building (`town_special_gravewright_yard`, slot at the bottom of the town square). Before night `yardUnlockNight` its plate is locked ("Night N"). From then the first tap builds level 1 (`buildings.json` `yard`, 15 / 45 / 90 g); later taps open **Fortify**. Its art reuses lit-atlas frames until a dedicated lit sprite is packed.
- **Fortify** is the lazy scene `TownFortify` (`src/scenes/FortifyScene.ts`), launched over paused Town like the other setup scenes. It shows the real night field (9 x 22 tiles of 64 px) scaled to the screen width, drag on open ground to pan, tap to act. The pure rules live in `src/structures/fortifyController.ts` (arm a type, tap a free tile to place, tap a structure to select, drag a structure to another tile to move it, Sell) and `structureEconomy.ts` (cost, refund at `refundPct`, uid allocation, slots left). Placement is validated by `placement.ts` (build band, rocks, blocked tiles); the Yard "Upgrade" button buys the next Yard level (`buildings.json` `yard.upgradeId`).
- **Unbuildable tiles** are always marked: ground the map forbids (a rock and its one-cell halo, the hero's start clearing) is hatched red with one outline per region; rows outside the build band are dimmed. While a type is armed (or a structure is being moved), tiles where that footprint cannot anchor (overlap, a 2x2 crossing a rock or the band edge, a cap) get a plain red tint. A ghost of the footprint follows the mouse (and stays on a refused tap's tile on touch): green when a tap would build, red with the refusal reason above it otherwise. All of it comes from `placementMap` / `terrainPlacementMap` (`placement.ts`), which run `validatePlacement` per tile, so the overlay can never disagree with a tap.
- Every change is written to the save straight away (`defense.structures`) and Town persists it; there is no separate "apply" step.
- E2E hooks: `api.fortifyState()`, `fortifyArm(type)`, `fortifyTapTile(x, y)`, `defenseStructureStates()`; `e2e/fortify.spec.ts` builds the Yard, places palisades and checks they stand in the night.

## Wear, ruins and repair

- A **won** night wears every standing solid structure by `structureWinWearPct` (8) of its max HP (never below 1 HP, so wear alone destroys nothing). A **lost** night keeps the end-of-night state with no extra wear. Traps wear through use (charges), not time; the tar pit is the exception and pays a charge upkeep.
- Structures destroyed during a night (or consumed, for kegs) become **ruins**: they keep their tile, show the ruin sprite and stop colliding. A ruin is rebuilt in Fortify for `ruinRebuildPct` of the gold invested in it (a keg uses its `rebuyPct`), or sold for nothing to clear the tile.
- Fortify's **Repair all** restores HP (`repairGoldPerHp`, 0.12, per missing HP) and charges (`repairChargePct` of the invested gold for a full refill, pro rata) of every standing structure, and rebuilds every ruin (`ruinRebuildPct` of the gold invested, `rebuyPct` for a consumed keg), for one price. The button greys out while the gold is short. There is deliberately no free full repair: it is a gold sink. The selected structure's card also has a **Repair** button (`repairStructure`, priced by `structureRepairCost`) that restores just that one for its share of the bill; it is hidden while nothing is damaged, for ruins (rebuild them) and in the Sandbox.
- Fortify's header quotes the wear **before** the night: the layout line ends with `won-night wear 4g`, the gold the next won night's wear will add to that repair bill (`wonNightWearCost`). It prices the wear on the HP that still stands, so an already worn base shows the smaller real increase, and the Sandbox shows none.
- Night end: `DefenseStructures.endStates()` feeds `settleStructuresAtNightEnd` (`src/structures/structureNightEnd.ts`) from `runDefenseCampaignNightEnd`; `NightResult.structures` is written back by `applyNightResultDetailed`, and the loot panel shows "Lost 2 palisades · repair 38g (won-night wear 4g)": the wear's own share of the bill is named, so the won-night tax is visible. The card also offers **Repair all · Ng** (`repairAllStructures`, the same bill Fortify charges, ruins included), so the player can pay it before returning to town; after paying, the note reads "… · repaired for Ng" and the button hides. The button shows only when the player's gold covers the bill, and the note keeps the cost, so a short purse never leaves a tap that does nothing. Only a run whose `DefenseStructures.persists` is true writes back (campaign nights); Endless / Wave Planner copies never do.

## Traps (P7)

Traps are driven by `DefenseStructures.tickEffects` (start of `tickDefenseWorld`) with the pure rules in `src/structures/structureCombat.ts`. All trap damage uses damage source `"structure"`: no crits, no gear mods, no lifesteal.

- **Spike trap** (non-solid, Yard 1): hits every enemy standing on the tile for `damage` every `cooldownMs`; each firing spends one charge. At 0 charges it becomes inert until repaired (Fortify "Repair all" refills charges for `repairChargePct` of the gold invested).
- **Tar pit** (non-solid, Yard 3): applies `slowPct` (a percent, 45 = 45% slower; hero slow talents do not scale it) for `slowMs` (via `EnemySpellStatusMap.applySlow`) to every enemy on the tile; spends one charge per `cooldownMs` while the tile is occupied (not per enemy). A won night also uses up `wonNightChargeWearPct` (25) percent of its charges, so a pit that never fired still owes a repair; that share is what makes the tar pit pay upkeep like the walls.
- **Powder keg** (solid, Yard 2, `maxPerLayout` 4): a one-shot full tile. Explodes when an enemy comes within `triggerWu`, or when enemies break it, for `damage` in `radiusWu`; chains to nearby kegs. The hero detonates it with a melee swing or projectile for `heroDetonateMul` x damage. A used keg leaves a ruin that re-buys for `rebuyPct` of the gold invested in it (all tiers).
- Traps never block pathing and enemies do not avoid them. Hit/trigger FX come from the shared FX sheets (`fx_explosion`, `fx_fire_small`, `fx_spark_burst`); a destroyed wall, turret or trap puffs `fx_smoke_puff`. Every tier has its own sprite; nothing is tinted by tier (see "Art pipeline").
- Tests: `structureCombat.test.ts`, `DamageSystem.structure.test.ts`, `DefenseStructuresTraps.scene.test.ts`, `DefenseStructuresKegHero.scene.test.ts`, `e2e/fortify.spec.ts`.

## Turrets (P8)

Turret logic is `tickTurret` / `pickTurretTarget` in `src/structures/structureCombat.ts`; the bolt itself is a normal player-side projectile (`src/scenes/defense/DefenseTurretShots.ts`) carrying `sourceStructureId`, so it reuses flight, hit flash and the projectile pool. Turret bolts never knock enemies back.

- **Arrow turret** (1x1, solid, Yard 1): one single-target bolt every `cooldownMs` within `rangeWu`.
- **Ballista** (2x2, solid, Yard 3): heavy bolt that hits up to `pierce` enemies in total (`pierceRemaining = pierce - 1` on the projectile), with a `minRangeWu` dead zone measured to the enemy's body edge.
- **Target priority:** among enemies in the ring `[minRange, range]` the one **closest to the settlement wall** (smallest distance to `northWallAttackY`), ties broken by distance to the turret. Turrets lead nothing: bolts are fast (`structures.json` `turretBoltSpeedWu`, independent of hero gear).
- Damage source `"structure"` (no crit, no gear mods) and no `onWeaponHit` (no lifesteal/procs). Turret bolts never set off kegs (`sourceStructureId` is skipped by the hero-detonation check).
- Turrets are solid structures: enemies can breach them like palisades, and they wear like walls (HP, ruins, repair). Turret facing uses the 4-row sheet (S/E/N/W, `turretFacingRow`).
- Fortify draws a **range preview** (filled circle + inner ring for the ballista dead zone) around the selected turret, and around the armed type at the last tile the pointer touched; the card shows damage and dps.
- Tests: `structureCombat.test.ts` (targeting, ring, cadence, pierce), `structureAssets.test.ts`, `DefenseStructuresTurrets.scene.test.ts` (real Phaser: bolt hits, out of range, pierce + min range, destroyed turret stops), `e2e/fortify.spec.ts`.

## Upgrades and Yard levels (P9)

- Every type has three or more tiers in `levels`; `levels[n].cost` is the **increment** to reach tier n+1 from n. `structureUpgradeQuote` / `upgradeStructure` (`structureEconomy.ts`) price and apply it; Fortify's card shows an **Upgrade** button (`L2 · 13g`), or `Yard L2` when the Yard is too low (`tierByYardLevel`).
- Upgrading keeps the **HP and charge fraction** (a damaged wall stays proportionally damaged: an upgrade is not a free repair) and never lowers either. Selling refunds `refundPct` of **all** gold invested (build + upgrades), scaled by condition (the lower of HP share and charge share); repair never costs more than selling and rebuying (`invested - refund`). Ruins cannot be upgraded (rebuild first).
- Yard level gates: types (`types[].yardLevel`), tier (`tierByYardLevel`), cap (`maxStructuresByYardLevel` 24 / 42 / 60 — tripled from 8 / 14 / 20) and the build band (Yard 3 widens it to rows 1-18). Both Yard arrays carry one row per Yard level, so a longer pair (with `buildings.json` `yard.maxLevel`) extends the Yard past L3. The sandbox ignores all of these.
- Art: every type has its own sprite per tier, palisade included (see "Art pipeline").
- Tests: `structureEconomy.test.ts` (quote, gating, fractions, refund), `fortifyController.test.ts`, `FortifyScene.scene.test.ts` (real pointer taps through the Yard gate), `e2e/fortify.spec.ts`.

## Layouts and the Sandbox (P10)

- **Sandbox** (Fortify header button, Yard 1+): a FortifyController over the real save with the open layout swapped in, sandbox placement rules (Yard-3 band, every type and tier, `sandboxMaxStructures` cap) and an infinite-gold policy. Every type and tier is unlocked and free; the real gold, base layout and Yard are never touched. Only the named layouts fold back into the real save (`applySandboxEdit`). `sandboxMaxStructures` must equal the Yard 3 cap (tested).
- **Saved layouts** (`defense.layouts`, max `maxSavedLayouts`, names up to `layoutNameMaxLen`): the Layouts panel offers Edit / New / Rename (`window.prompt`) / Copy / Delete / Clear all. "Copy base" imports the current base into the open layout; there is **no** copy-to-base.
- **Picking** (Endless panel, Wave Planner panel): a cycle button chooses `Base layout` or a saved layout. The pick lives in the registry (`defenseLayoutPick`), not the save, and rides on the run mode (`layout`, emitted only for saved layouts). A deleted layout silently falls back to the base.
- **Debug runs** always start from a full-HP copy (`placedStructuresForRun`) and never write wear back; only a campaign night (`DefenseStructures.persists`) does.

## Prices

All build, upgrade and repair prices were halved after the PR #405 review; halves round **.5 up** to whole gold. On 10 Dec 2026 the tar pit went up 3x and the arrow turret and ballista by 50%. `levels[n].cost` is the increment to reach that tier.

| Structure | L1 build | L2 upgrade | L3 upgrade | Total to L3 |
|---|---|---|---|---|
| Palisade | 8 | 13 | 20 | 41 |
| Spike trap | 10 | 15 | 23 | 48 |
| Tar pit | 39 | 54 | 75 | 168 |
| Powder keg | 18 | 23 | 33 | 74 |
| Arrow turret | 35 | 45 | 68 | 148 |
| Ballista | 83 | 90 | 120 | 293 |
| Gravewright's Yard (L1 / L2 / L3) | 15 | 45 | 90 | 150 |

Before the PR #405 halving the same totals were 80 / 95 / 110 / 145 / 195 / 390 / 300. `ruinRebuildPct`, `repairChargePct`, `rebuyPct` and `refundPct` are percents of the gold invested, so a price rise raises that type's upkeep and rebuild with it.

## Balance and sim (P11)

- **Economy sim:** the `fortifier` strategy and `npm run sim:structures` (see [ECONOMY_SIM.md](./ECONOMY_SIM.md#structures-p11)). `sim:structures` prints a fully built base per Yard level: the greedy fill stops when the model's 50% kill cap binds or the structure cap is full. Yard 3 has 60 slots against Yard 2's 42, so it can show less invested gold and wall HP while it deals more kill damage; the 947 / 954 gold pair is that cap, not a policy bug. Structures are a strong buy, not just a gold sink; watch `maxKillShare` and the Yard-2 tier if they start to dominate. The 11 Dec bullet has the current figures.
- **Breach time:** `breach.structureDmgMul` was lowered from 3 to 2 so three grunts hold on a palisade 3.2 / 5.9 / 9.6 s at L1 / L2 / L3 (the plan wanted a lone row to hold a standard wave about 8-12 s, which L3 meets). Sappers and siege keep `structureDamageMul` 6, so they are 3x a grunt on structures and stay the wall breakers (1.9 s and 2.6 s alone against an L1 palisade).
- **Per-enemy thresholds** kept as shipped (`breachDetourCells`): sapper 4, siege 6, charger 14, bruiser 20, grunt 30, skirmisher 40, ward 45, javelineer 50, lobber 55, archers 60, reaver 70. Tune all of them with `breach.detourScale`.
- **Weaker-fortifications pass (9 Dec 2026):** won nights now wear solids by `structureWinWearPct` 8 (was 0), `repairGoldPerHp` is 0.12 (was 0.075), and the tar pit and the ballista need Yard 3 (were Yard 2). Caps, structure damage and upgrade prices are unchanged. `npm run sim:structures`: repair a night 30 / 120 / 106 -> 48 / 151 / 144 gold at Yard 1 / 2 / 3; a fully spent Yard-2 base falls 1044 -> 954 gold and 525 -> 495 wall HP (no ballista or tar pit before Yard 3), and kill damage does not move because the 50% model cap binds. `npm run sim:economy -- --strategy fortifier --runs 60 --seed 1`: gear spend 6038 -> 5161, Yard + structures 5610 -> 6732, banked gold 1130 -> 869, purchasing power 3.84 -> 3.79, losses 0 either way. The `fortifier` row of `docs/sim-baselines/economy.json` (and its tolerances) now records this run.
- **Re-price and ruins (10 Dec 2026):** the tar pit costs 3x and the arrow turret and ballista 50% more (see "Prices"); the sim now also prices the ruins a night leaves behind. A fully built base costs 222 / 954 / 947 gold at Yard 1 / 2 / 3, which includes `ruinShare` (0.1) of the solid base's rebuild value. The old figures (78 / 404 / 1044) were measured at the halved prices and with no ruins.
- **Sim fix (11 Dec 2026):** `structureBoost` now gives up the solid share `ruinShare` over the night instead of fighting at full strength. `nightRepairGold` charges ruins on solids only (a spike trap or tar pit is never a breach target and stays alive), and it rounds each structure's bill up like `repairAllFullCost`. `sim:structures`: a fully built base costs 222 / 954 / 947 gold, has 257 / 470 / 428 wall HP and repairs 57 / 169 / 183 gold a night at Yard 1 / 2 / 3. The `fortifier` band was re-recorded on the compressed night 6-25 spawns (#749): gear spend p50 14306, banked gold 6457, final power ratio p50 22.29, and the median run has one loss.
- **Not done:** `sim:fights` real-fight replays with `defense.structures` saves, and a "siege rage" knob. See the implementation review.

## Art pipeline

The Fortify sprites in `public/assets/structures/` are CC0 [Pixor](https://pixor.art/library/) pieces, recoloured to the field palette (credits in [CREDITS.md](../CREDITS.md)).

- **Sources:** `scripts/assets/structures/original/*.png` (cut from the Pixor 64 px "selout" sheets; 48 px and 72 px for the L1 turrets), `manifest.json` (Pixor slug, recolour mode `material` / `tar` / `ember` / `fx`, per-sprite tweaks such as `l_gain`), `structure-palette.json` (the 50 field colours) and `LICENSE-pixor-CC0.txt`.
- **Rebuild:** `python3 scripts/assets/build-structure-art.py` rewrites `public/assets/structures/`; `--check` exits 1 when a shipped PNG no longer matches its original and the manifest (needs numpy and Pillow). Change a look by editing the manifest, not the PNGs.
- **Recolour:** `material` grades (darker, less saturated, shadows pulled cool) and snaps every pixel to the nearest palette colour in OKLab; `tar` builds a near-black glossy ramp; `ember` is `material` plus a four-tone ember ramp (the field palette has no warm bright tone, so a flame snapped to it alone goes brown), and only the L3 spike trap uses it; `fx` (explosion, fire, sparks) only grades lightly and drops Pixor's baked contact-shadow disc. Alpha is binary so the sprites stay hard-edged like the painted field.
- **Tiers:** every type has its own sprite per tier, so an upgrade changes the look and no tint is drawn: palisade L1 woodpile, L2 stone fence (the earlier gate-wood piece was only 34 x 24 px of a 64 px cell and read as a gap), L3 castle wall; spike trap L1 spikes, L2 saw blade, L3 flame vent; tar pit L1 puddle, L2 quicksand, L3 mud pool; powder keg L1 barrel, L2 open powder barrel, L3 bomb; arrow turret L1 crossbow, L2 watchtower, L3 castle tower; ballista L1 ballista, L2 catapult, L3 trebuchet. A Pixor animation is cut to the sheet length the game expects (the trap sheets hold `STRUCTURE_FX_FRAMES.spike` frames, so the 4- and 6-frame traps are resampled to 12), and a still piece is one frame. Turrets and ballista are 4-facing sheets (S / E / N / W) cut from the Pixor sheet's front / right / back / left rows. The ballista's L2 and L3 are the exception: the catapult and trebuchet seen from the front are a narrow A-frame that read as a sliver in a 2x2 tile, so those two tiers take the Pixor side elevation (mirrored on the east-aiming rows), scaled to fill the cell.
- **Connected walls:** palisade tiers 2 and 3 autotile, so a run reads as one wall and a turn reads as a corner. `palisadeLinkMasks` (`src/structures/wallConnections.ts`) gives every wall tile a 4-bit mask of the palisade neighbours it shares an edge with (`WALL_LINK` N/E/S/W; any tier links, so a stone fence still joins the castle wall beside it), and `wallVariantPasses` / `ensurePalisadeWallTexture` (`src/world/palisadeWallArt.ts`) bake the variant once per scene from that tier's own sprite: a wall that runs left-right is that sprite spread across the whole tile width so neighbouring segments meet, and a wall that runs up-down is that sprite's top face — the coping, `WALL_TOP_SHARE` of its height — turned a quarter turn and drawn at `WALL_VERTICAL_WIDTH_SHARE` of the wall's thickness, so it reads as a wall seen from above rather than a block lying on its side. A wall running up the screen is the sprite's top face turned a quarter turn, and it runs the tile's **full height** so the top face stretches over the joint to the segment stacked above or below it, instead of leaving a dash of coping per tile. Where the vertical wall stops, `verticalEndsOnFace` ends it on the wall's own face: the last `WALL_FACE_SHARE` of the tile (`verticalWallBands`) is the same horizontal sprite's face, turned the same way. That is the bottom of a vertical run and also the leg of an L or a T, so a corner is capped where it turns and the two walls join there. Nothing is stretched from one tile into the next: each segment paints its own tile edge to edge, so a run reads as the tile it is. Where a run turns, each wall is cut to the half it runs into (the horizontal one reaching half the vertical wall's width past the middle, so it closes on the leg's far edge), so two walls make an **L** (not a cross) and three make a T; a four-way connector keeps both walls whole. Fortify and the night both go through `createStructureArt`, so the yard and the field agree; a tile with no links (and every L1 fence) keeps the plain sprite, a wall that falls re-derives its neighbours' masks, and a scene that cannot make a canvas falls back to the plain sprite.
- **Not used:** the Pixor smoke puff (the existing smoke effects cover it) and a witchfire brazier (not built).
- **Sound:** Fortify plays the shared coin spend / gain sound when gold changes (build, upgrade, sell, repair, Yard).
