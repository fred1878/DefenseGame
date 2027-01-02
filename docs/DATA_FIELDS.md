# `public/data/` field reference

Boot loads every file here in `DataStore.loadAll` (fetched at runtime). The economy sim and some tests also import the same files; that double path is **intentional**, so gameplay numbers stay easy to edit here. After load, values are frozen in the read-only store [`src/tuning/gameTuning.ts`](../src/tuning/gameTuning.ts) (`tuning(key)` / `setTuning`). Missing boot-required fields throw `ConfigLoadError` with a JSON path.

## Documentation format (CI)

Each boot-required field must appear in that file's `## *.json` section as either:

- `autoAttackMeleeRange` — px; derived melee engage range at Boot (example bullet), or
- A table row `| \`fieldName\` | … |` where cells after the field name combine to ≥15 characters of **type, unit, and meaning** (no `TBD` / `TODO`).

**Bidirectional parity:** `src/core/data/dataFieldsDoc.test.ts` compares exported `*BOOT_KEYS` from `normalize*` (and `dataFieldsDocKeys.ts`) to parsed field names per section. CI fails on **missing** keys (new config not documented) and **extra** keys (renamed/removed config still in the doc). Update normalize key lists and this file in the **same PR**.

## Units

| Label | Meaning |
|-------|---------|
| **px** | Phaser world pixels at the 540×1200 design resolution (arcade physics, ranges, speeds). |
| **ms** | Milliseconds (windup, channel, cooldown, invulnerability). |
| **WU** | World units: authored distances that scale with debug **World scale** via `worldUnit()` (same numeric baseline as layout at default 2× sprite scale, where one WU is one screen pixel). |
| **deg** | Degrees (arc sweep). |
| **dimensionless** | Multipliers, ratios, counts, gold, levels (no physical unit). |

## Shipped files (`origin/main`)

| File | Loaded in Boot |
|------|----------------|
| `buildings.json` | yes |
| `day_activities.json` | yes (`normalizeDayActivities`) |
| `day_defense_encounters.json` | yes (`normalizeDayDefenseEncounters`) |
| `adventure-maps.json` | yes (`normalizeAdventureMaps`) |
| `adventure_routes.json` | yes (`normalizeAdventureRoutes`) |
| `adventure_encounters.json` | yes (`normalizeAdventureEncounters`) |
| `adventure_random_events.json` | yes (`normalizeAdventureRandomEvents`) |
| `day_reward_profiles.json` | yes (`normalizeDayRewardProfiles`) |
| `quests.json` | yes (`normalizeQuests`) |
| `night_buffs.json` | yes (`normalizeNightBuffs`) |
| `town_materials.json` | yes (`normalizeTownMaterials`) |
| `allies.json` | yes (`normalizeAllies`) |
| `day_shops.json` | yes (`normalizeDayShops`) |
| `permanents.json` | yes (`normalizePermanents`) |
| `defense-maps.json` | yes (`normalizeDefenseMaps`) |
| `enemies.json` | yes (`normalizeEnemyRow`, `resolveEnemyCombat`) |
| `enemy-ai.json` | yes (`normalizeEnemyAi`) |
| `entity-physics.json` | yes (`normalizeEntityPhysics`) |
| `hit-flash.json` | yes (`normalizeHitFlash`) |
| `items.json` | yes (`normalizeItems`) |
| `loot.json` | yes (`normalizeLoot`) |
| `consumables.json` | yes (`normalizeConsumables`) |
| `shops.json` | yes (`normalizeShops`) |
| `structures.json` | yes (`normalizeStructures`) |
| `talents.json` | yes (`normalizeTalents`) |
| `player.json` | yes (`normalizePlayerConfig`) |
| `spell_input.json` | yes (`normalizeSpellInput`) |
| `spells.json` | yes (`normalizeSpellCatalog`) |
| `town_buildings.json` | yes (no schema validator) |
| `town_layout.json` | yes (`normalizeTownLayout`) |
| `waves.json` | yes (no schema validator) |
| `gameplay.json` | yes (`normalizeGameplay`) |
| `wall_defenses.json` | yes (`normalizeWallDefenses`) |
| `damage-numbers.json` | yes (`normalizeDamageNumbers`) |

### TypeScript types

| File | Input (authorable) | Resolved / runtime | Module |
|------|---------------------|-------------------|--------|
| `buildings.json` | — | [BuildingDef](../src/core/data/DataStore.ts) | [DataStore.ts](../src/core/data/DataStore.ts) |
| `defense-maps.json` | [DefenseMapsFileInput](../src/core/data/normalizeDefenseMaps.ts), [DefenseMapInput](../src/core/data/normalizeDefenseMaps.ts) | [DefenseMapsRegistry](../src/core/data/normalizeDefenseMaps.ts), [DefenseMapDef](../src/core/data/normalizeDefenseMaps.ts) | [normalizeDefenseMaps.ts](../src/core/data/normalizeDefenseMaps.ts) |
| `enemies.json` | [EnemyDefInput](../src/core/data/normalizeEnemy.ts), [EnemyCombatPartial](../src/core/enemyTuning.ts) | [EnemyDef](../src/core/data/DataStore.ts), [ResolvedEnemyCombat](../src/core/enemyTuning.ts) | [normalizeEnemy.ts](../src/core/data/normalizeEnemy.ts), [enemyTuning.ts](../src/core/enemyTuning.ts) |
| `enemy-ai.json` | [EnemyAiInput](../src/core/data/normalizeEnemyAi.ts) | [EnemyAiTuning](../src/config/enemy.ts) | [normalizeEnemyAi.ts](../src/core/data/normalizeEnemyAi.ts), [enemy.ts](../src/config/enemy.ts) |
| `entity-physics.json` | [EntityPhysicsInput](../src/core/data/normalizeEntityPhysics.ts) | [EntityPhysicsTuning](../src/core/data/normalizeEntityPhysics.ts) | [normalizeEntityPhysics.ts](../src/core/data/normalizeEntityPhysics.ts) |
| `hit-flash.json` | [HitFlashInput](../src/core/data/normalizeHitFlash.ts) | [HitFlashConfig](../src/core/data/normalizeHitFlash.ts) | [normalizeHitFlash.ts](../src/core/data/normalizeHitFlash.ts), [hitFlash.ts](../src/config/hitFlash.ts) |
| `items.json` | — | [GearCatalog](../src/gear/gearTypes.ts) | [normalizeItems.ts](../src/core/data/normalizeItems.ts), [itemGen.ts](../src/gear/itemGen.ts), [itemStats.ts](../src/gear/itemStats.ts) |
| `consumables.json` | — | [ConsumablesConfig](../src/gear/consumables.ts) | [normalizeConsumables.ts](../src/core/data/normalizeConsumables.ts), [consumables.ts](../src/gear/consumables.ts) |
| `day_activities.json` | — | [DayActivitiesConfig](../src/core/data/normalizeDayActivities.ts), [DayActivityDef](../src/core/data/normalizeDayActivities.ts) | [normalizeDayActivities.ts](../src/core/data/normalizeDayActivities.ts), [dayActivitiesConfig.ts](../src/content/dayActivitiesConfig.ts) |
| `day_defense_encounters.json` | — | [DayDefenseEncountersConfig](../src/core/data/normalizeDayDefenseEncounters.ts), [DayDefenseEncounterDef](../src/core/data/normalizeDayDefenseEncounters.ts) | [normalizeDayDefenseEncounters.ts](../src/core/data/normalizeDayDefenseEncounters.ts) |
| `adventure-maps.json` | — | [AdventureMapsConfig](../src/core/data/normalizeAdventureMaps.ts), [AdventureMapDef](../src/core/data/normalizeAdventureMaps.ts) | [normalizeAdventureMaps.ts](../src/core/data/normalizeAdventureMaps.ts) |
| `adventure_routes.json` | — | [AdventureRoutesConfig](../src/core/data/normalizeAdventureRoutes.ts), [AdventureRouteDef](../src/core/data/normalizeAdventureRoutes.ts) | [normalizeAdventureRoutes.ts](../src/core/data/normalizeAdventureRoutes.ts) |
| `adventure_encounters.json` | — | [AdventureEncountersConfig](../src/core/data/normalizeAdventureEncounters.ts), [EncounterDef](../src/core/data/normalizeAdventureEncounters.ts) | [normalizeAdventureEncounters.ts](../src/core/data/normalizeAdventureEncounters.ts) |
| `adventure_random_events.json` | — | [AdventureRandomEventsConfig](../src/core/data/normalizeAdventureRandomEvents.ts), [AdventureRandomEventDef](../src/core/data/normalizeAdventureRandomEvents.ts) | [normalizeAdventureRandomEvents.ts](../src/core/data/normalizeAdventureRandomEvents.ts) |
| `day_reward_profiles.json` | — | [DayRewardProfilesConfig](../src/core/data/normalizeDayRewardProfiles.ts), [DayRewardProfileDef](../src/core/data/normalizeDayRewardProfiles.ts) | [normalizeDayRewardProfiles.ts](../src/core/data/normalizeDayRewardProfiles.ts) |
| `quests.json` | — | [QuestsConfig](../src/core/data/normalizeQuests.ts), [QuestDef](../src/core/data/normalizeQuests.ts) | [normalizeQuests.ts](../src/core/data/normalizeQuests.ts) |
| `night_buffs.json` | — | [NightBuffsConfig](../src/core/data/normalizeNightBuffs.ts), [NightBuffDef](../src/core/data/normalizeNightBuffs.ts) | [normalizeNightBuffs.ts](../src/core/data/normalizeNightBuffs.ts) |
| `town_materials.json` | — | [TownMaterialsConfig](../src/core/data/normalizeTownMaterials.ts), [TownMaterialDef](../src/core/data/normalizeTownMaterials.ts) | [normalizeTownMaterials.ts](../src/core/data/normalizeTownMaterials.ts) |
| `allies.json` | — | [AlliesConfig](../src/core/data/normalizeAllies.ts), [AllyDef](../src/core/data/normalizeAllies.ts) | [normalizeAllies.ts](../src/core/data/normalizeAllies.ts) |
| `day_shops.json` | — | [DayShopsConfig](../src/core/data/normalizeDayShops.ts), [DayShopDef](../src/core/data/normalizeDayShops.ts) | [normalizeDayShops.ts](../src/core/data/normalizeDayShops.ts) |
| `permanents.json` | — | [PermanentsConfig](../src/core/data/normalizePermanents.ts), [PermanentDef](../src/core/data/normalizePermanents.ts) | [normalizePermanents.ts](../src/core/data/normalizePermanents.ts) |
| `shops.json` | — | [ShopsConfig](../src/gear/shops.ts) | [normalizeShops.ts](../src/core/data/normalizeShops.ts), [shops.ts](../src/gear/shops.ts) |
| `structures.json` | — | [StructuresConfig](../src/structures/structureTypes.ts) | [normalizeStructures.ts](../src/core/data/normalizeStructures.ts), [structuresConfig.ts](../src/structures/structuresConfig.ts) |
| `loot.json` | — | [LootConfig](../src/gear/loot.ts) | [normalizeLoot.ts](../src/core/data/normalizeLoot.ts), [loot.ts](../src/gear/loot.ts) |
| `player.json` | [PlayerConfigInput](../src/core/data/normalizePlayer.ts) | [PlayerConfig](../src/core/data/normalizePlayer.ts), [PlayerTuning](../src/config/player.ts) | [normalizePlayer.ts](../src/core/data/normalizePlayer.ts), [player.ts](../src/config/player.ts) |
| `spell_input.json` | [SpellInputConfigInput](../src/core/data/normalizeSpellInput.ts) | [SpellInputTuning](../src/config/spellInput.ts) | [normalizeSpellInput.ts](../src/core/data/normalizeSpellInput.ts), [spellInput.ts](../src/config/spellInput.ts) |
| `spells.json` | [SpellsFileInput](../src/core/data/normalizeSpells.ts) | [SpellDefinition](../src/content/spells.ts) | [normalizeSpells.ts](../src/core/data/normalizeSpells.ts), [spells.ts](../src/content/spells.ts) |
| `town_buildings.json` | — | [TownBuildingDef](../src/core/data/townBuildingTypes.ts) | [townBuildingTypes.ts](../src/core/data/townBuildingTypes.ts) |
| `town_layout.json` | [TownLayoutInput](../src/core/data/normalizeTownLayout.ts) | [TownLayoutDef](../src/core/data/townBuildingTypes.ts) | [normalizeTownLayout.ts](../src/core/data/normalizeTownLayout.ts), [townBuildingTypes.ts](../src/core/data/townBuildingTypes.ts) |
| `waves.json` | — | [WaveDef](../src/core/data/DataStore.ts), [WaveGroup](../src/core/data/DataStore.ts) | [DataStore.ts](../src/core/data/DataStore.ts) |
| `damage-numbers.json` | — | [DamageNumbersTuning](../src/config/damageNumbers.ts) | [normalizeDamageNumbers.ts](../src/core/data/normalizeDamageNumbers.ts), [damageNumbers.ts](../src/config/damageNumbers.ts) |
| `gameplay.json` | — | [GameplayTuning](../src/core/data/normalizeGameplay.ts) | [normalizeGameplay.ts](../src/core/data/normalizeGameplay.ts), [gameplay.ts](../src/config/gameplay.ts) |
| `wall_defenses.json` | — | [WallDefensesConfig](../src/wallDefenses/wallDefenseTypes.ts), [WallDefenseDef](../src/wallDefenses/wallDefenseTypes.ts), [WallDefenseTier](../src/wallDefenses/wallDefenseTypes.ts) | [normalizeWallDefenses.ts](../src/core/data/normalizeWallDefenses.ts), [wallDefenseTypes.ts](../src/wallDefenses/wallDefenseTypes.ts), [wallDefenses.ts](../src/systems/wallDefenses.ts) |

**Removed (do not re-add):** `enemy-combat-defaults.json`, `spell-mechanics.json` — combat is fully per row in `enemies.json`; Shadowform tuning lives on the `shadowform` spell row.

---

## enemies.json

**TypeScript:** [EnemyDefInput](../src/core/data/normalizeEnemy.ts), [EnemyDef](../src/core/data/DataStore.ts), [EnemyCombatPartial](../src/core/enemyTuning.ts), [ResolvedEnemyCombat](../src/core/enemyTuning.ts) — [normalizeEnemy.ts](../src/core/data/normalizeEnemy.ts), [enemyTuning.ts](../src/core/enemyTuning.ts).

Top-level object: **enemy id** → row. Ids are referenced from `waves.json` (`enemyId`) and endless mode.

### Row fields (all enemies)

| Field | Type / unit | Meaning |
|-------|-------------|---------|
| `hp` | number (px-scale HP) | `Enemy` max HP, damageable |
| `speedWu` | number (px/s) | Movement velocity magnitude |
| `damage` | number | Melee swipe damage (behaviors using `combat.melee`); baseline damage stat |
| `damageType` | string | Damage type authored for the kit (`impact`, `fire`, `frost`, `lightning`, `water`, `shadow`, `arcane`). Every kit authors one; all enemies currently use `impact`. |
| `bodyRadiusWu` | number (px) | Arcade circle radius, contact distance, nav clearance |
| `weight` | number (dimensionless) | Knockback resistance (`100` = full authored knockback) |
| `challengeRating` | number (≥ 0) | Endless / wave UI threat tier (not combat math) |
| `behavior` | string | AI module in `src/ai/behaviors/`; one of `meleeChaser`, `bruiser`, `arrowRainArcher`, `javelineer`, `stationaryRanged`, `wallSiege`, `charger`, `lobber`, `caster`, `artillery`, `rangedHybrid`, `ward`, `shieldBearer`, `blinkStalker` (unknown values fail at load) |
| `textureKey` | string | Boot texture key (`enemy_<id>`; tier rows reuse their base line's key) |
| `displayName` | string optional | HUD nameplate; defaults from id if omitted |
| `placeholderArt` | boolean optional | The shipped animation sheet for this enemy's `textureKey` is a free stand-in, not final art (see CREDITS.md). Presentation only: no gameplay reads it. Drop the key when the real sprite lands. |
| `breachDetourCells` | number ≥ 0, nav cells (16 px), optional | Breach AI threshold: the longest detour this enemy walks to get around a full-HP reference palisade before it bashes through instead. 0 = always bash; large = almost always walk around. Missing uses `structures.json` `breach.defaultDetourCells`. Sappers low, reaver high; tune the whole army at once with `breach.detourScale`. |
| `structureDamageMul` | number > 0, optional | Multiplies `combat.wall.damage` when this enemy hits a structure instead of the town wall. Missing uses `structures.json` `breach.structureDmgMul`. |
| `combat` | object | Passed to `resolveEnemyCombat` (see below) |

### `combat` by behavior

Every row needs `combat.wall`. Other sections depend on `behavior`:

| Behavior id | Required `combat` sections |
|-------------|---------------------------|
| meleeChaser, bruiser, wallSiege, charger, ward, rangedHybrid, shieldBearer, blinkStalker | `wall`, `melee` (+ kit below) |
| arrowRainArcher | `wall`, `arrowRain` |
| javelineer | `wall`, `javelineer` |
| stationaryRanged | `wall`, `stationaryRanged` |
| lobber | `wall`, `lobber` |
| caster | `wall`, `caster` |
| artillery | `wall`, `artillery` |
| wallSiege (also) | `wallSiege` kit |
| charger (also) | `charger` kit |
| ward (also) | `ward` kit |
| rangedHybrid (also) | `stationaryRanged`, `hybrid` kits |
| shieldBearer (also) | `ward`, `shield` kits |
| blinkStalker (also) | `stationaryRanged`, `hybrid`, `blink` kits |

**Do not** add `combat.melee` on `arrowRainArcher`, `javelineer`, `stationaryRanged`, `lobber`, `caster`, `artillery`.

#### `attackMovement` (`combat.melee`, `combat.arrowRain`, `combat.javelineer`, `combat.stationaryRanged`, `combat.lobber`, `combat.caster`, `combat.artillery`)

Per-attack-kit walk-speed multipliers during that kit's combat phases. The block on the attack currently executing is used — for example a reaver uses `combat.melee.attackMovement` during a melee swing and `combat.stationaryRanged.attackMovement` during a volley. `0` holds the enemy still (knockback still applies). `1` is full walk speed. Values are required and must be `>= 0`.

Shipped rows keep current on-screen movement: bruiser melee is `0.5` in every phase, and every other kit is `0` in every phase (stand still while attacking). The older shared chase helper had an unreachable `0.35` scale on the `active` phase; set `activeMul` to `0.35` on a kit to opt into that slow-close during hit frames. Javelineer movement previously special-cased a `1` scale in the chase helper, but the combat tick still zeroed velocity mid-throw; set all three multipliers to `1` on `combat.javelineer.attackMovement` if you want them to keep orbiting while throwing.

Wall melee standoff holds still independently when the enemy is inside the wall trigger during a swing.

| Field | Unit | Meaning |
|-------|------|---------|
| `windupMul` | dimensionless | Walk-speed multiplier during windup. `0` holds still. |
| `activeMul` | dimensionless | Walk-speed multiplier during the active/hit frames. The previously unused shared-chase value was `0.35`. |
| `recoveryMul` | dimensionless | Walk-speed multiplier during recovery. `0` holds still. |

#### `combat.wall` (all behaviors)

North wall objective attacks (`EnemyCombat` wall FSM).

| Field | Unit | Meaning |
|-------|------|---------|
| `damage` | number | Damage for melee swipe or kit baseline; wall kit uses combat.wall.damage. |
| `triggerRangeWu` | px | Distance in px to begin attack windup toward target or wall. |
| `hitRangeWu` | px | Distance in px within which wall strikes connect. |

#### `combat.melee` (melee-activation behaviors)

Player-facing arc swipe (`meleeChaser`, `bruiser`, `wallSiege`, `charger`, `ward`, `rangedHybrid`, `shieldBearer`, `blinkStalker`).

Every kit that can deal damage to the player — `melee`, `arrowRain`, `javelineer`, `stationaryRanged`, `charger`, `lobber`, `caster` and `artillery` — requires both `critChancePct` and `critDamagePct`. `critChancePct` outside 0–100, or a negative `critDamagePct`, fails the load.

| Field | Unit | Meaning |
|-------|------|---------|
| `triggerRangeWu` | px | Distance in px to begin attack windup toward target or wall. |
| `rangeWu` | px | Maximum melee swipe reach in px from attacker center. |
| `arcDeg` | deg | Melee swipe arc width in degrees. |
| `windupMs` | ms | Milliseconds in windup before active damage frames. |
| `activeMs` | ms | Milliseconds the attack hitbox can deal damage. |
| `recoveryMs` | ms | Milliseconds after active before the FSM returns to idle. |
| `cooldownMs` | ms | Milliseconds before the same attack can be queued again. |
| `fxStartMs` | ms | Required. Delay from **windup start** (idle→windup) until melee swipe VFX spawns. `0` = first windup frame. |
| `fxDurationMs` | ms | Optional. Target on-screen swipe length. **Omit** → sheet plays at natural speed (no timeScale). **Shorter** → `timeScale = natural / fxDurationMs` (speed up). **Longer** → timeScale &lt; 1 (slow/stretch). Ends on anim complete, not clipped early. |
| `fxRecycleOnDeath` | boolean | Required. `true` → a swipe that is still playing is stopped and returned to the sprite pool the instant the enemy dies. `false` → the swing finishes its animation after death. Does not affect swipes cancelled by a new swing, or by a stun when `fxSurvivesStun` is true. |
| `fxSurvivesStun` | boolean | Required. A stun always ends the swing; this only decides the animation. `true` → a swipe already playing keeps running to its end (reaver scythe); `false` → the stun stops it and returns the sprite to the pool. A pending swing timer is cancelled either way. |
| `vfxDisplayW` | px | Art px melee swipe PVFX width before world display scaling; should read against `rangeWu`. |
| `vfxDisplayH` | px | Art px melee swipe PVFX height before world display scaling. |
| `vfxOffsetWu` | WU | Spawn offset along attack facing from attacker center (positions swipe along thrust). |
| `meleeChaseStandoffWu` | WU | Extra WU gap when chase stops short of player body contact. |
| `critChancePct` | percent 0–100 | Required. Chance each landed swipe (row `damage`) crits the player. `0` = never crits. |
| `critDamagePct` | percent | Required. Extra damage a swipe crit adds (`50` = ×1.5). Required even at `0` chance. |
| `onHitPlayer` | debuff[] | Optional. Debuffs applied when this kit **damages the player** (melee swipe connect). Each entry is `{ kind, ms, … }` where `kind` is `grievous` (`healReceivedPct`), `chilled` or `dazed` (`slowPct`), `weakened` (`damageDealtPct`), or `silence`. |

#### `combat.arrowRain` (`arrowRainArcher`)

Telegraphed ground zone ticks.

| Field | Unit | Meaning |
|-------|------|---------|
| `damage` | number | Damage dealt by this attack mode. |
| `preferredRangeWu` | px | Ideal standoff distance in px from target. |
| `attackTriggerRangeWu` | px | Px range to begin attack windup. |
| `kiteBandSlackWu` | WU | WU slack around preferred range for kite band. |
| `windupMs` | ms | Ms before attack active frames begin. |
| `activeMs` | ms | Ms the attack hitbox can deal damage. |
| `recoveryMs` | ms | Ms after active before returning to idle. |
| `cooldownMs` | ms | Ms before this attack can be used again. |
| `zoneRadiusWu` | px | Px radius of telegraphed ground AoE. |
| `tickIntervalMs` | ms | Ms between AoE damage ticks. |
| `tickDamageScale` | dimensionless | Per-tick damage multiplier (dimensionless). |
| `maxTicks` | count | Maximum tick applications per zone. |
| `critChancePct` | percent 0–100 | Required. Chance a zone tick crits the player (`0` = never). |
| `critDamagePct` | percent | Required. Extra damage a tick crit adds (`50` = ×1.5). |

#### `combat.javelineer` (`javelineer`)

| Field | Unit | Meaning |
|-------|------|---------|
| `damage` | number | Damage dealt by this attack mode. |
| `minRangeWu` | px | Minimum px range to use ranged attack. |
| `maxRangeWu` | px | Maximum px range for ranged attack. |
| `kiteBandSlackWu` | WU | WU slack around preferred range for kite band. |
| `strafeSpeedMul` | dimensionless | Multiplier on strafe speed while kiting. |
| `orbitFlipMs` | ms | Ms between orbit direction changes. |
| `windupMs` | ms | Ms before attack active frames begin. |
| `activeMs` | ms | Ms the attack hitbox can deal damage. |
| `recoveryMs` | ms | Ms after active before returning to idle. |
| `cooldownMs` | ms | Ms before this attack can be used again. |
| `projectileSpeedWu` | px/s | Projectile speed in px/s. |
| `projectileMaxTravelWu` | px | Maximum projectile travel in px. |
| `critChancePct` | percent 0–100 | Required. Chance a thrown javelin crits the player (`0` = never). |
| `critDamagePct` | percent | Required. Extra damage a javelin crit adds (`50` = ×1.5). |

#### `combat.stationaryRanged` (`stationaryRanged`, `rangedHybrid`)

| Field | Unit | Meaning |
|-------|------|---------|
| `damage` | number | Damage dealt by this attack mode. |
| `preferredRangeWu` | px | Ideal standoff distance in px from target. |
| `attackTriggerRangeWu` | px | Px range to begin attack windup. |
| `kiteBandSlackWu` | WU | WU slack around preferred range for kite band. |
| `windupMs` | ms | Ms before attack active frames begin. |
| `activeMs` | ms | Ms the attack hitbox can deal damage. |
| `recoveryMs` | ms | Ms after active before returning to idle. |
| `cooldownMs` | ms | Ms before this attack can be used again. |
| `projectileSpeedWu` | px/s | Projectile speed in px/s. |
| `projectileMaxTravelWu` | px | Maximum projectile travel in px. |
| `critChancePct` | percent 0–100 | Required. Chance a thrown javelin crits the player (`0` = never). |
| `critDamagePct` | percent | Required. Extra damage a javelin crit adds (`50` = ×1.5). |
| `onHitPlayer` | debuff[] | Optional. Debuffs applied when a bolt from this kit damages the player. Same schema as `combat.melee.onHitPlayer`. |

#### `combat.wallSiege` (`wallSiege`)

| Field | Unit | Meaning |
|-------|------|---------|
| `playerAggroRadiusWu` | px | Overrides global aggro while sieging |

#### `combat.charger` (`charger`)

| Field | Unit | Meaning |
|-------|------|---------|
| `chargeDamage` | number | Damage dealt when charger dash connects. |
| `critChancePct` | percent 0–100 | Required. Chance a dash hit crits the player (`0` = never). |
| `critDamagePct` | percent | Required. Extra damage a dash crit adds (`50` = ×1.5). |
| `dashMinRangeWu` | WU | Minimum WU spacing required to start dash. |
| `dashTriggerRangeWu` | px | Px distance to enter dash windup. |
| `dashWindupMs` | ms | Dash windup duration in ms. |
| `dashDurationMs` | ms | Dash movement duration in ms. |
| `dashSpeedMul` | dimensionless | Speed multiplier during dash burst. |
| `dashCooldownMs` | ms | Ms cooldown before next dash. |
| `dashOvershootRangeWu` | WU | WU overshoot past dash aim point. |
| `chargeHitSlackWu` | WU | Extra touch slack on dash hits (added to body + player radii). |

#### `combat.lobber` (`lobber`)

| Field | Unit | Meaning |
|-------|------|---------|
| `damage` | number | Damage dealt by this attack mode. |
| `preferredRangeWu` | px | Ideal standoff distance in px from target. |
| `attackTriggerRangeWu` | px | Px range to begin attack windup. |
| `kiteBandSlackWu` | WU | WU slack around preferred range for kite band. |
| `windupMs` | ms | Ms before attack active frames begin. |
| `activeMs` | ms | Ms the attack hitbox can deal damage. |
| `recoveryMs` | ms | Ms after active before returning to idle. |
| `cooldownMs` | ms | Ms before this attack can be used again. |
| `projectileSpeedWu` | px/s | Projectile speed in px/s. |
| `blastRadiusWu` | px | Px blast radius on lob impact. |
| `blastDamageScale` | dimensionless | Dimensionless lob blast damage scale. |
| `impactVfxBlastMul` | dimensionless | Smoke B impact sprite size as `blastRadiusWu × mul` in world pixels (matches blast read). |
| `attackCreepSpeedMul` | dimensionless | Mid-attack in-range creep toward the target. `0` stays still (shipped default). `0.35` is the previously unreachable creep speed. Not stacked with `attackMovement`. Lobbers do not retreat or chase mid-throw; if knocked out of attack range they hold still until the attack ends. |
| `playerAggroRadiusWu` | px | Optional. Overrides the global player aggro radius (the same rule as `combat.wallSiege`). A small value makes this lobber a wall-siege bomber: it walks to its lob standoff from the wall and lobs the wall until the player comes close. |
| `critChancePct` | percent 0–100 | Required. Chance a lob blast crits the player, rolled per blast (`0` = never). |
| `critDamagePct` | percent | Required. Extra damage a blast crit adds (`50` = ×1.5). |

#### `combat.caster` (`caster`)

Telegraphed building spell. The caster stops in its kite band, locks a zone on the densest building cluster inside `castRangeWu`, and drops one blast on it. Every live structure whose body reaches the zone takes `damage × structureDamageScale`; the player takes `damage` only when they stand in the same zone. With no building in range the zone falls back to the normal target, so the caster still fights on an empty board.

| Field | Unit | Meaning |
|-------|------|---------|
| `damage` | number | Spell damage to the player and the base for building damage. |
| `critChancePct` | percent 0–100 | Required. Chance the spell crits the player (`0` = never). |
| `critDamagePct` | percent | Required. Extra damage a crit adds (`50` = ×1.5). |
| `preferredRangeWu` | px | Ideal standoff distance in px from target. |
| `attackTriggerRangeWu` | px | Px range to begin the cast windup. |
| `kiteBandSlackWu` | WU | WU slack around preferred range for the kite band. |
| `castRangeWu` | WU | Furthest WU a building cluster may sit from the caster and still be chosen. |
| `zoneRadiusWu` | px | Px radius of the telegraphed spell zone that hits buildings and the player. |
| `structureDamageScale` | dimensionless | Share of `damage` each building inside the zone takes. |
| `windupMs` | ms | Ms before the blast lands. |
| `activeMs` | ms | Ms the zone stays lit after the blast. |
| `recoveryMs` | ms | Ms after active before returning to idle. |
| `cooldownMs` | ms | Ms before this spell can be cast again. |
| `onHitPlayer` | debuff[] | Optional. Debuffs applied when the spell zone damages the player. Same schema as `combat.melee.onHitPlayer`. |

#### `combat.artillery` (`artillery`)

Long-range building shot. The gun stops in its kite band, locks a shell on the nearest live building inside `castRangeWu`, and lands it on that one building. The target takes `damage × structureDamageScale`; the player takes `damage` only when they stand in the blast. With no building in range the shell falls back to the normal target, so the gun still fights on an empty board.

| Field | Unit | Meaning |
|-------|------|---------|
| `damage` | number | Shell damage to the player and the base for building damage. |
| `critChancePct` | percent 0–100 | Required. Chance the shell crits the player (`0` = never). |
| `critDamagePct` | percent | Required. Extra damage a crit adds (`50` = ×1.5). |
| `preferredRangeWu` | px | Ideal standoff distance in px from target. |
| `attackTriggerRangeWu` | px | Px range to begin the shot windup. |
| `kiteBandSlackWu` | WU | WU slack around preferred range for the kite band. |
| `castRangeWu` | WU | Furthest WU a building may sit from the gun and still be chosen. |
| `zoneRadiusWu` | px | Px radius of the telegraphed zone and the blast in it. Only the aimed building takes building damage. |
| `structureDamageScale` | dimensionless | Share of `damage` the aimed building takes. |
| `windupMs` | ms | Ms before the shell lands. |
| `activeMs` | ms | Ms the zone stays lit after the shell lands. |
| `recoveryMs` | ms | Ms after active before returning to idle. |
| `cooldownMs` | ms | Ms before the gun can fire again. |
| `onHitPlayer` | debuff[] | Optional. Debuffs applied when the shell blast damages the player. Same schema as `combat.melee.onHitPlayer`. |

#### `combat.ward` (`ward`)

| Field | Unit | Meaning |
|-------|------|---------|
| `protectRadiusWu` | px | Px radius allies are protected by ward. |
| `screenOffsetWu` | WU | WU offset for ward screening position. |
| `playerAggroRadiusWu` | px | Px radius to prefer chasing player over objective. |
| `postHoldRadiusWu` | WU | Within this distance of the screen goal the ward counts as "at post" and holds. |
| `postHoldExitRadiusWu` | WU | Hysteresis: keep holding until this far from the anchored goal. |
| `postBreakMoveWu` | WU | Player or protectee movement beyond this ends the hold grace window. |
| `postGraceMs` | ms | How long to stand still at post before allowing a full reposition. |
| `postFacingSlackDeg` | deg | Ignore aim changes smaller than this while holding (stops jitter). |

#### `combat.hybrid` (`rangedHybrid`)

| Field | Unit | Meaning |
|-------|------|---------|
| `closeMeleeRadiusWu` | px | Px threshold to enter hybrid melee phase. |
| `preferredRangeWu` | px | Ideal standoff distance in px from target. |
| `maxMeleeSwings` | count | Melee swings allowed before hybrid retreat. |
| `retreatRangeSlackWu` | px | Px slack when picking hybrid retreat point. |

#### `combat.shield` (`shieldBearer`)

The bodyguard screen (`combat.ward`) plus a projectile block. Player shots
whose travel this frame passes inside `blockRadiusWu` of the bearer are stopped;
the bearer then waits `blockCooldownMs` before it can block again.

| Field | Unit | Meaning |
|-------|------|---------|
| `blockRadiusWu` | WU | Radius around the bearer that stops a player projectile. |
| `blockCooldownMs` | ms | Wait after a block before this bearer can block again. |

#### `combat.blink` (`blinkStalker`)

Gap-closing teleport on top of the `rangedHybrid` pattern. In `ranged` or
`melee` mode, a player inside the range band with line of sight starts a
windup; when it ends the stalker lands `blinkLandingRangeWu` short of the
player's current spot. Retreat mode never blinks.

| Field | Unit | Meaning |
|-------|------|---------|
| `blinkMinRangeWu` | WU | Nearest player range (WU) a blink can start from. |
| `blinkMaxRangeWu` | WU | Farthest player range (WU) a blink can start from. |
| `blinkWindupMs` | ms | Stand-still telegraph before the landing. |
| `blinkCooldownMs` | ms | Wait between blinks. |
| `blinkLandingRangeWu` | WU | Landing gap short of the player (WU). |

#### `combat.aura` (any behavior)

The herald's speed aura. Refreshed every frame: an enemy standing inside the
radius of a living herald moves at `speedMul` (the strongest aura wins). The
buff drops the same frame the body leaves the ring. The herald never buffs
itself.

| Field | Unit | Meaning |
|-------|------|---------|
| `radiusWu` | WU | Radius around the herald that buffs other enemies. |
| `speedMul` | dimensionless | Movement multiplier for enemies inside the radius. |

#### `combat.split` (any behavior)

Split on death. When the body dies it leaves `count` children on a ring around
the corpse, each at `hpPct` of the parent's authored max HP. Children never
copy elite levers (armour, speed or a volatile blast), and a child splits only
while its depth is below `maxDepth`.

| Field | Unit | Meaning |
|-------|------|---------|
| `count` | count | Bodies that break off on death. |
| `hpPct` | fraction | Each child's HP as a fraction of the parent's authored max HP. |
| `radiusWu` | WU | Spawn ring radius around the corpse. |
| `maxDepth` | count | How many splits deep the chain may go (`1` = children never split). |

#### `combat.heal` (any behavior)

The shaman's ally heal. Once per `cooldownMs` it tops up the lowest-HP living
*other* enemy inside `radiusWu` by `amount`, capped at that enemy's max HP. A
shaman never heals itself, so focus fire on the caster still works. A
full-health pack holds the pulse ready, so the first wounded body is healed at
once.

| Field | Unit | Meaning |
|-------|------|---------|
| `radiusWu` | WU | Radius the shaman can heal in. |
| `amount` | HP | HP restored per pulse. |
| `cooldownMs` | ms | Wait between pulses. |

**Shipped enemy ids:** `grunt`, `bruiser`, `arrow_rain_archer`, `skirmisher`, `sentry_archer`, `javelineer`, `slow_siege`, `fast_sapper`, `charger`, `lobber`, `caster`, `artillery`, `reaver`, `ward`, `herald`, `splitter`, `shaman`.

---

## enemy-ai.json

**TypeScript:** [EnemyAiInput](../src/core/data/normalizeEnemyAi.ts), [EnemyAiTuning](../src/config/enemy.ts) — [normalizeEnemyAi.ts](../src/core/data/normalizeEnemyAi.ts), [enemy.ts](../src/config/enemy.ts).

Global chase / wall path tuning plus per-behaviour movement (`applyEnemyAi` → `tuning("enemyAi")` in `src/tuning/gameTuning.ts`).

| Field | Unit | Meaning |
|-------|------|---------|
| `playerAggroRadiusWu` | px | Px radius to aggro on player instead of default goal. |
| `playerChaseMemoryMs` | ms | Ms to keep chasing last known player after LOS break. |
| `wallVelocityBlendMs` | ms | Ms blending velocity from chase back toward wall path. |
| `northWallMeleeStandoffWu` | px | Global px offset south of north wall for path goals. |

Nested sections below apply to every enemy of that behaviour (per-enemy attack numbers stay in `enemies.json` `combat`). Speed multipliers scale the enemy's `speedWu`; `*Wu` distances scale with `worldUnit()`.

### `pathing` (all enemies)

| Field | Unit | Meaning |
|-------|------|---------|
| `waypointRadiusWu` | WU | How close an enemy must get to a path node before advancing to the next. |
| `replanMs` | ms | Minimum ms between A* replans per enemy. |
| `stallMs` | ms | No progress toward the waypoint for this long forces an emergency replan. |
| `stallProgressWu` | WU | Movement below this distance counts as no progress for stall detection. |

### `retreat` (shared retreat steering)

| Field | Unit | Meaning |
|-------|------|---------|
| `probeDistPx` | px | Look-ahead distance used to test whether a flee or sidestep direction is blocked. |
| `defaultGoalWu` | WU | Flee goal distance when a behaviour does not pass its own. |
| `sidestepSpeedMul` | dimensionless | Speed multiplier applied when sidestepping a blocked retreat. |
| `blendReachWu` | WU | Reach of the strafe vector blended into a retreat path step. |
| `blendMinWeight` | dimensionless | Radial blend above which a javelineer backs off via retreat pathing instead of a direct strafe. |

### `javelineer`

| Field | Unit | Meaning |
|-------|------|---------|
| `strafeProbeDistPx` | px | Look-ahead used to test whether the orbit strafe direction is blocked. |
| `rangeApproachBlend` | dimensionless | Radial weight for closing in when outside the kite band. |
| `rangeRetreatBlend` | dimensionless | Radial weight for backing off when inside the band but too close. |
| `closeRetreatBlend` | dimensionless | Radial weight for retreating when inside `minRangeWu` (melee danger). |
| `idealRangeNudge` | dimensionless | Light radial weight used to settle on the ideal orbit distance. |
| `idealBandFrac` | dimensionless | Fraction of `kiteBandSlackWu` beyond which the ideal-range nudge applies. |
| `closeRetreatSpeedMul` | dimensionless | Speed multiplier when retreating from inside min range. |
| `closeRetreatExtraWu` | WU | Extra flee distance beyond min range when the player is too close. |
| `closeRetreatMinWu` | WU | Minimum flee goal distance when the player is too close. |
| `approachSpeedMul` | dimensionless | Path-follow speed multiplier when beyond max range. |
| `bandRetreatMinSpeedMul` | dimensionless | Floor on the strafe speed multiplier while backing off inside the band. |
| `bandRetreatMinWu` | WU | Minimum flee goal distance while backing off inside the band. |
| `wallRetreatSpeedMul` | dimensionless | Speed multiplier when backing off from the north wall. |
| `wallRetreatExtraWu` | WU | Extra distance beyond min range when backing off from the wall. |
| `wallRetreatMinWu` | WU | Minimum flee goal distance when backing off from the wall. |

### `stationaryRanged`, `arrowRainArcher`, `caster`, `artillery`, `rangedHybrid`, `lobber`, `ward`

| Field | Unit | Meaning |
|-------|------|---------|
| `followSpeedMul` | dimensionless | Path-follow speed multiplier while approaching the kite band (stationaryRanged, arrowRainArcher, lobber). |
| `wallRetreatSpeedMul` | dimensionless | Speed multiplier when too close to the wall (stationaryRanged, arrowRainArcher; javelineer has its own). |
| `wallRetreatMinWu` | WU | Minimum flee goal distance from the wall (stationaryRanged, arrowRainArcher; javelineer has its own). |
| `playerRetreatSpeedMul` | dimensionless | Speed multiplier when the player is too close (stationaryRanged, arrowRainArcher). |
| `playerRetreatMinWu` | WU | Minimum flee goal distance from the player (stationaryRanged, arrowRainArcher). |
| `retreatSpeedMul` | dimensionless | Speed multiplier in retreat mode (rangedHybrid after melee swings; lobber when too close). |
| `retreatMinWu` | WU | Minimum flee goal distance in retreat mode (rangedHybrid, lobber). |
| `meleeChaseSpeedMul` | dimensionless | rangedHybrid chase speed multiplier in melee mode. |
| `closeChaseSpeedMul` | dimensionless | rangedHybrid chase speed multiplier when the player is inside melee trigger range in ranged mode. |
| `kiteRetreatSpeedMul` | dimensionless | rangedHybrid retreat speed multiplier while kiting in ranged mode. |
| `kiteRetreatMinWu` | WU | rangedHybrid minimum flee goal distance while kiting. |
| `kiteFollowSpeedMul` | dimensionless | rangedHybrid path-follow speed multiplier while kiting. |
| `chaseSpeedMul` | dimensionless | ward chase speed multiplier toward its post or the player. |

---

## entity-physics.json

**TypeScript:** [EntityPhysicsInput](../src/core/data/normalizeEntityPhysics.ts), [EntityPhysicsTuning](../src/core/data/normalizeEntityPhysics.ts) — [normalizeEntityPhysics.ts](../src/core/data/normalizeEntityPhysics.ts).

Nav inflation and knockback cap (`applyEntityPhysics`).

| Field | Unit | Meaning |
|-------|------|---------|
| `enemyPathClearanceMarginWu` | px | Extra px clearance around enemies on nav grid. |
| `staticObstacleNavClearanceWu` | px | Px inflation around obstacles for pathfinding. |
| `knockbackVelocityCapMult` | dimensionless | Caps knockback velocity to strength times this mult. |

---

## spell_input.json

**TypeScript:** [SpellInputConfigInput](../src/core/data/normalizeSpellInput.ts), [SpellInputTuning](../src/config/spellInput.ts) — [normalizeSpellInput.ts](../src/core/data/normalizeSpellInput.ts), [spellInput.ts](../src/config/spellInput.ts).

Virtual stick thresholds for spell cast interrupt vs movement detection, plus aiming defaults (`applySpellInputTuning` → `tuning("spellInput")`).

| Field | Unit | Meaning |
|-------|------|---------|
| `castInterruptStickAngleDeg` | deg | Bearing change from cast-start stick aim that cancels windup/channel; release/neutral stick does not interrupt. |
| `stickMovingMagnitudeEps` | dimensionless | Raw stick magnitude above which the player counts as moving (`isStickMoving`, auto-cast stationary skip). |
| `groundAimFacingRangeFrac` | dimensionless | With no enemy to aim at, ground spells land this fraction of max range along facing. |
| `groundAimEnemyRadiusFrac` | dimensionless | Enemy pick radius for ground aim, as a fraction of the enemy sprite display width. |
| `instantTargetFallbackPx` | px | Instant-target spell VFX travel along facing when nothing is hit. |
| `enemyTapRadiusWu` | WU | Tap radius on enemy sprites for focus selection. |
| `groundTapAutoCastSpellIds` | string[] | Documented list of targeted ground AoE spell ids (`spellUsesManualGroundAim`; Boot replaces with catalog-derived ids). Short tap auto-targets; press-drag stays manual. |

---

## hit-flash.json

**TypeScript:** [HitFlashInput](../src/core/data/normalizeHitFlash.ts), [HitFlashConfig](../src/core/data/normalizeHitFlash.ts), [HitFlashFamilyEntry](../src/core/data/normalizeHitFlash.ts) — [normalizeHitFlash.ts](../src/core/data/normalizeHitFlash.ts), [hitFlash.ts](../src/config/hitFlash.ts).

Damage-type hit flash duration and per-family tint application (`normalizeHitFlash` → `applyHitFlashConfig` → `HitFlash.ts`).

| Field | Unit | Meaning |
|-------|------|---------|
| `durationMs` | ms | Linear tween length for hit-flash strength 1→0 on damaged sprites; inside a `families` entry it overrides the root duration for that family, which otherwise inherits it. |
| `families` | object | Required map keyed by presentation family (`physical`, `fire`, `frost`, `lightning`, `water`, `shadow`, `arcane`); one entry per family. `impact` renders with `physical`. |
| `tint` | dimensionless | ARGB tint integer (0–16777215) applied at flash peak via fill or multiply mode. |
| `mode` | string | `fill` uses `setTintFill` at full tint; `multiply` uses `setTint` (optionally lerped toward white). |
| `peakAlpha` | dimensionless | Sprite alpha ceiling at strength 1 when `alphaFade` is true (`peakAlpha * strength` each frame). |
| `colorFade` | boolean | When true on `multiply`, tween tint from family colour toward white as strength drops; `fill` always uses full tint. |
| `alphaFade` | boolean | When true, scales sprite alpha with strength; when false alpha stays 1 for the whole flash. |

---

## items.json

**TypeScript:** [GearCatalog](../src/gear/gearTypes.ts) — [normalizeItems.ts](../src/core/data/normalizeItems.ts), [itemGen.ts](../src/gear/itemGen.ts), [itemStats.ts](../src/gear/itemStats.ts), [gearRuntime.ts](../src/gear/gearRuntime.ts).

Equipment: item bases, random affixes, rarities and authored uniques. Saves store only `baseId`, `rarity`, `itemLevel`, `uniqueId` and rolled affix values, so editing a base or unique here changes items players already own. Items whose base or unique is removed are dropped from saves on load.

Top level:

| Field | Meaning |
|-------|---------|
| `armour` | Object with the armour damage-reduction curve (`halfReductionAt`, `maxReductionPct`). |
| `halfReductionAt` | Armour value that gives 50% reduction on night 1; reduction = armour / (armour + halfReductionAt(night)). |
| `maxReductionPct` | Hard cap on armour damage reduction, in percent (0–100), before optional siege cap shrink. |
| `siegeFatiguePerNight` | Optional. Added to `halfReductionAt` for each campaign night after the first (`halfReductionAt + siegeFatiguePerNight × (night − 1)`). Endless and wave-planner runs use night 1. |
| `siegeCapShrinkPerNight` | Optional. Lowers `maxReductionPct` each night after the first (0 = cap fixed). |
| `siegeCapFloorPct` | Optional. Lowest `maxReductionPct` allowed after siege shrink (defaults to `maxReductionPct` when shrink is 0). |
| `itemLevelPriceStepPct` | Base price grows by this percent per item level above the base's `minItemLevel`; the rounded base price is then multiplied by rarity and affix factors (ITEMS.md §6). |
| `statCaps` | Object of per-stat caps applied after summing gear (any flat stat id or `spellCooldownPct`). Omitted stats are uncapped; capped today: `spellCooldownPct` (99), `critChancePct` (100), `windupPct` (40) and `recoveryPct` (40). Caps clip the gear sum only — the player's own base from `player.json` is added on top, and total crit chance is clamped at 100% in code. Crit damage has no cap. |
| `uniqueChanceByRarity` | Object of percent chance per rarity that a roll becomes an authored unique (below). |
| `uniqueChanceBySource` | Optional percent modifier per roll source (`loot`, `trader`, `blacksmith`) applied multiplicatively to those per-rarity chances (−50 halves them; a 20 % magic chance becomes 10 %), clamped to 0–100; omitted sources are unchanged. A miss keeps the rarity that was rolled (including a 100 % `uniqueChanceByRarity` tier whose unique does not fit), so the modifier changes how often a rarity is unique, never which rarity the item is. |
| `generation` | Object of random item roll rules (below). |
| `families` | Optional object keyed by family id: pseudo-sets counted across equipped affix `family` tags. Each row is `{ label, bonuses }` with the threshold rows below; a family referenced by an affix must exist here or boot throws. |
| `sets` | Optional object keyed by set id: authored sets of uniques. Each row is `{ name, members, bonuses }`; `members` must be uniques that carry the same `setId` back, checked both ways at boot. |
| `subtypeSets` | Optional object keyed by set id: sets counted by an equipped **item's** base `subtype` instead of an affix `family` or a unique `setId`, so they can be completed from drops. Each row is `{ label, match, bonuses }`; the id may not repeat a family or authored-set id (they share the `set:<id>` mechanic source). |
| `match` | `subtypeSets` only: `{ subtypes?, family?, tags? }` membership rule. The fields are alternatives — a subtype counts when it is one of `subtypes`, belongs to `family`, or carries one of `tags`. At least one field is required; `family` and `tags` must exist on some subtype and `subtypes` must be known ids, or boot throws. |
| `traits` | Optional object keyed by trait id: rolled rule modifiers (row fields below). `generation.traitChanceByRarity` decides how often a roll gets one; unknown ids in a save are dropped at load. |
| `subtypes` | Optional object keyed by subtype id (`sword`, `axe`, `spear`, `hammer`, `dagger`, `greatsword`, `bow`, `crossbow`, `javelin`, `sling`, `cloth`, `leather`, `mail`, `plate`): the rules identity of weapon and armour bases, separate from the animation `style`. Missing ids fall back to a default row (id label, inferred slot, own family, no tags). |
| `rarities` | Object keyed by `common`, `magic`, `rare`, `epic`, `legendary` (all five required). |
| `bases` | Object keyed by base id: the item types players can own (weapons, armour, rings, trinkets). |
| `affixes` | Object keyed by affix id: random prefix / suffix pool rolled onto magic, rare and epic items. |
| `uniques` | Object keyed by unique id: authored items at each rarity above common, with fixed stats, procs, optional `mechanics` (thorns, aegis, spell echo, execute, momentum, wallbond, flurry, kill heal, kill refund, condition damage, thermal shock, stormchain, riposte, soulflare, arc aura) and an optional active-ability `active` row. |

`uniques.*.mechanics` rows — one row per flag; every number is the authored absolute value (no percentage of a base), parsed by `normalizeGearMechanic` and folded per kind by `mergeMechanics` (stacking rules: [ITEMS.md](./ITEMS.md) §9). Not boot-required: a unique may omit `mechanics` entirely.

| Field | Kinds | Meaning |
|-------|-------|---------|
| `kind` | every row | Which flag the row is: `thorns`, `aegis`, `spellEcho`, `execute`, `momentum`, `wallbond`, `flurry`, `killHeal`, `killRefund`, `conditionDamage`, `thermalShock`, `stormchain`, `riposte`, `soulflare` or `arcAura`. |
| `condition` | `conditionDamage` | State the row reads before it pays out: `{ kind: belowHpPct, pct }`, `{ kind: aboveHpPct, pct }`, `{ kind: targetBelowHpPct, pct }`, `{ kind: nearWall }` or `{ kind: awayFromWall }`. Evaluated at the damage choke point with live player HP, the target's HP and the scene's wall proximity. |
| `pct` | `conditionDamage` | Threshold percent for an HP condition (inclusive: at 30% HP a `belowHpPct` 30 row is active). Not used by the wall conditions. |
| `flat` | `thorns` | Damage reflected to a melee attacker that hits the player, in HP. |
| `cooldownMs` | `aegis`, `thermalShock`, `soulflare` | Aegis: milliseconds each spent charge takes to regenerate; charges queue, so a shortfall refills one per interval. Thermal shock / soulflare: per-enemy (or global) cooldown before that reaction may fire again. Must be greater than 0. |
| `charges` | `aegis`, `riposte` | Aegis: optional hits the shield starts with (defaults to 1). Riposte: most counters the item banks; both are positive integers. |
| `chancePct` | `spellEcho` | Percent chance that a cast spell resolves a second time. |
| `powerPct` | `spellEcho` | Power of the repeated cast, as a percent of the original. |
| `belowPct` | `execute` | Enemy health percent at or below which the damage bonus applies. |
| `bonusPct` | `execute`, `thermalShock`, `riposte` | Extra damage percent: execute uses it inside the health window, thermal shock on a reacting hit (or, with `buffMs`, on every hit inside that window), riposte on the weapon hit that spends a counter. |
| `perStackPct` | `momentum`, `flurry` | Attack-speed percent granted by each stack of the buff. |
| `maxStacks` | `momentum`, `flurry` | Most stacks the buff holds before it stops growing. |
| `durationMs` | `momentum`, `flurry`, `riposte` | Milliseconds a stack or a banked riposte counter lasts before it decays away. |
| `rangeWu` | `wallbond` | Distance from the wall band that still counts as "near the wall", in WU. |
| `damagePct` | `wallbond` | Extra damage percent while the player is near the wall. |
| `healPct` | `killHeal` | Percent of max HP healed to the player when an enemy dies. |
| `damagePct` | `conditionDamage` | Extra damage percent while the condition holds; rows with the same condition add, different conditions stay separate. |
| `ms` | `killRefund` | Milliseconds taken off every active-ability cooldown when an enemy dies. |
| `damageType` | `thermalShock`, `stormchain`, `soulflare`, `arcAura` | Damage type the reaction, arc, detonation or aura deals. Thermal shock also picks its side: `fire` reacts to a chilled target, `frost` to a burning one. |
| `damage` | `stormchain`, `arcAura` | Damage each chain arc or aura pulse deals to one enemy, in HP. |
| `everyHits` | `stormchain` | Weapon hits the meter counts before it arcs; positive integer. |
| `jumps` | `stormchain` | Most enemies one arc hits, nearest first; positive integer. |
| `stunMs` | `thermalShock` | Milliseconds the reacted enemy is stunned for. |
| `buffMs` | `thermalShock` | Optional. When set, the reaction does not boost the hit that triggered it: it opens a window of `bonusPct` extra damage on every hit the player lands for this many milliseconds. Must be greater than 0. |
| `radiusWu` | `soulflare`, `arcAura` | Radius the detonation or aura reaches, in WU. |
| `damagePctMaxHp` | `soulflare` | Detonation damage as a percent of the killed enemy's max HP. |
| `intervalMs` | `arcAura` | Milliseconds between aura pulses while equipped; must be greater than 0, since a zero interval would pulse every frame. |

`generation`:

| Field | Meaning |
|-------|---------|
| `traitChanceByRarity` | Optional percent chance per rarity that a rolled item carries a trait (`magic`, `rare`, `epic`, …). Omitted rarities never roll one. |
| `maxAffixesPerPosition` | Most affixes of one position (prefix or suffix) a rolled item can get (integer). |
| `outdatedBaseStartLevels` | Item levels below the roll level at which bases start losing pick weight (4). |
| `outdatedBaseEndLevels` | Item levels below the roll level at which bases never roll, weight 0 (8). |
| `outdatedBaseStartWeight` | Pick weight at `outdatedBaseStartLevels` stale, tapering linearly to 0 (0.5). |
| `pools` | Optional per-pool affix roll rules, keyed by pool (`stat`, `mechanic`). A pool without a row keeps weight 1 and no per-item cap. |
| `weightMulByRarity` | Per-rarity multiplier on the pick weight of every affix in that pool (`0` removes the pool from that rarity). |
| `maxPerItemByRarity` | Most affixes of that pool one item of that rarity may carry (whole number ≥ 0). Checked between picks, so a cap of 1 leaves the item's other slots to the other pools. |

`uniqueChanceByRarity` (percent, 0–100 each; common never rolls a unique):

| Field | Meaning |
|-------|---------|
| `magic` | Percent chance a magic roll is an authored magic unique instead of a base with affixes. |
| `rare` | Percent chance a rare roll is an authored rare unique instead of a base with affixes. |
| `epic` | Percent chance an epic roll is an authored epic unique instead of a base with affixes. |
| `legendary` | Percent chance a legendary roll is an authored legendary unique. 100 means every legendary roll tries for a unique; a miss stays a plain legendary. |

Each rarity:

| Field | Meaning |
|-------|---------|
| `label` | Display name of the rarity in item tooltips and lists. |
| `color` | `#rrggbb` text colour used for item names of this rarity. |
| `minAffixes` | Fewest random affixes an item of this rarity rolls (integer). |
| `maxAffixes` | Most random affixes an item of this rarity rolls (integer, ≥ minAffixes; max 3 prefixes + 3 suffixes). |
| `priceMul` | Price multiplier over the base price for generated items of this rarity; the final price also applies the affix count, type and quality factors (ITEMS.md §6). |
| `minItemLevel` | Lowest item level at which this rarity can roll (drops, trader). |
| `weight` | Default relative roll weight; shops and drops can override per source. |

Each base (`minItemLevel` and `price` are also used here):

| Field | Meaning |
|-------|---------|
| `name` | Display name of the base item (affix labels wrap around it). |
| `subtype` | Weapon / armour subtype id (below). Every weapon and armour base must name it (the animation `style` never stands in for it); jewellery takes none. A subtype's slot must match the base type, so a `plate` base can never be a weapon. |
| `type` | Item type: meleeWeapon, rangedWeapon, helm, chest, hands, legs, boots, ring or trinket. |
| `price` | Gold price of a common copy at its `minItemLevel` (rarity and level scale it). |
| `modifiers` | Optional array of implicit stat modifiers (see Modifiers below). |
| `melee` | Required for meleeWeapon: attack profile that replaces player.json melee values. |
| `ranged` | Required for rangedWeapon: attack profile that replaces player.json ranged values. |

Each subtype (`label` and `tags` are also used here):

| Field | Meaning |
|-------|---------|
| `label` | Display name on the item card and detail line ("Rare Spear · item level 7"). |
| `slot` | Equip group the subtype belongs to: meleeWeapon, rangedWeapon or armour. Validated against each base's `type`. |
| `family` | Broad family later phases group on (`blade`, `polearm`, `blunt`, `bow`, `thrown`, `light`, `medium`, `heavy`). |
| `tags` | Playstyle tags (`fast`, `reach`, `heavy`, `cleave`, `crit`, …) that talent and spell requirements can join on. |
| `implicit` | Optional rolled base implicit `{ stat, min, max }`: every random item of this subtype carries one value in that range, shown above its affixes and never removable. It is not an affix and does not count toward the rarity's affix count. Authored uniques and blacksmith base stock carry none. |

Trait rows (`traits.<id>`):

| Field | Meaning |
|-------|---------|
| `label` | Display name ("Ancient", "Hollow"), shown as `Trait: Ancient` on the item. |
| `weight` | Pick weight among the traits available at the item's rarity; 0 disables the row. |
| `minRarity` | Lowest rarity that can roll it (defaults to `magic`). |
| `exclusiveGroup` | Optional group: a second trait in the same group can never share an item. Absent = stackable. |
| `stackable` | Whether a second copy of the same trait may be added (data says it explicitly). |
| `learnable` | Whether the Traitwright can teach and imprint it. Requires at least one `effects.modifiers` or `effects.mechanics` entry: a generation-only trait marked learnable fails to load, because imprinting it would change nothing. |
| `pricePoints` | Imprint price weight: `pricePoints × (4 + item level)`, rounded to the nearest 5 gold. Ignored when the trait is not learnable. |
| `effects` | Object of the effects below. |
| `affixCountBonus` | (Inside `effects`.) Extra affixes this trait asks for; the per-position cap still applies. |
| `affixValueMulPct` | (Inside `effects`.) Percent multiplier on every affix value rolled with this trait (25 = +25%). |
| `banStats` | (Inside `effects`.) Stats this trait forbids on its own item; those affix rows are removed from the roll pool, and any row of those stats in the item's base block (base, implicit, unique, trait) is dropped at resolve time. A saved roll of one is rerolled to a legal affix of the same position at resolve time, seeded from the item uid so it stays stable. A set row of a banned stat is dropped for the pieces that ban it, and a unique refuses the trait when one of its own rows would be lost. |
| `requiresSubtypeTags` | (Inside `effects`.) Only rolls on bases whose subtype carries one of these tags. |
| `onDeath` | (Inside `effects`.) Only `destroy` is supported: on a campaign night lost by the player's death, every equipped piece with the trait is removed from the save (slot emptied), and the lost-night card names it in a Tip. Endless and custom-wave exits do not destroy gear. `explode` is rejected. |
| `cannotUnequip` | (Inside `effects`.) Only `true` is supported: while worn, the item cannot be unequipped to the bag and another item cannot be equipped into its slot. Does not block Fragile `onDeath` removal on a campaign death loss; salvage still refuses equipped items. |
| `modifiers` / `mechanics` | (Inside `effects`.) Stats and mechanics applied while the item is equipped. |

Family and set threshold rows (`bonuses`, shared by both blocks):

| Field | Meaning |
|-------|---------|
| `pieces` | Pieces needed to unlock this row (positive integer). Rows are sorted by it, so the first unmet one is the next unlock. |
| `bonuses` | Array of threshold rows; each may grant `modifiers`, `mechanics` or both. |
| `members` | Authored sets only: the unique ids in the set (each carries `setId`). |
| `label` | Short text for what the threshold grants ("+8% frost damage"), shown in the item detail. |

Weapon profiles (`melee` and `ranged`; attack speed divides the three timings):

| Field | Meaning |
|-------|---------|
| `style` | Free-text weapon family shown in tooltips (sword, axe, spear, hammer, bow…). |
| `damage` | Base hit damage before flat damage and damagePct bonuses. |
| `windupMs` | ms before the hit lands (melee swing or shot release). |
| `activeMs` | ms of the active hit window. |
| `recoveryMs` | ms after the hit before the next attack can start. |
| `rangeWu` | WU; melee strike reach, or ranged max travel distance. |
| `arcDeg` | deg; melee only — width of the swing arc. |
| `knockbackWu` | WU; knockback applied to enemies hit. |
| `projectileSpeedWu` | Ranged only — shot speed in px/s. |
| `projectile` | Ranged only — COMBAT_FX_TEXTURE key for the shot sprite (e.g. stoneThrow, fireBolt). |
| `projectileTint` | Ranged only, optional — `#rrggbb` tint for the shot sprite. |

Each affix (`label`, `weight` and `minItemLevel` are also used here):

| Field | Meaning |
|-------|---------|
| `position` | prefix or suffix; an item gets at most two of each, and its name uses the first of each. |
| `types` | Array of item types this affix can roll on. |
| `requires` | Optional extra gate `{ subtypes: [...] }`: the affix only rolls on bases whose subtype is in the list (a spear can never roll a bow affix). Omit for the current behaviour. |
| `pool` | Optional roll pool: `stat` (default) or `mechanic`. Pools carry the per-rarity weight multipliers and caps in `generation.pools`. |
| `priceWeight` | Optional price weight of this affix's effect (0 or more, default 1): 0.6 utility and conditional damage, 1.3 main stats, 1.4 crit chance and lifesteal. The item price divides the mean rolled weight by the eligible pool average (ITEMS.md §6). |
| `family` | Optional family id (pseudo-set). Pieces are counted across equipped items whenever stats are summed, so nothing is stored in the save. |
| `trigger` | Optional event that fires the effect: `hit` (default, weapon hits) or `kill`. A `kill` trigger must carry a kill mechanic and a `hit` trigger must not (boot rejects the mismatch). |
| `effect` | What the affix adds: `{ stat }`, `{ stat: elementDamagePct, element }`, `{ stat: classDamagePct, class }`, `{ stat: spellDamagePct, spells }`, `{ stat: spellCooldownPct, schools }`, `{ proc, … }`, `{ mechanic }` or `{ split, … }`. |
| `mechanic` | Mechanic-keyed affixes: a kind string (`thorns`, `killHeal`, `killRefund`) or a row `{ kind, … }` for `execute` (`belowPct`), `wallbond` (`rangeWu`), `flurry` (`weapon`, `maxStacks`, `durationMs`) and `momentum` (`maxStacks`, `durationMs`). The rolled value fills the magnitude: `flat`, `bonusPct`, `damagePct`, `perStackPct`, `healPct` or `ms`. Each named field may itself be a band. |
| `tiers` | Array of `{ minItemLevel, min, max }`; the highest unlocked tier rolls a value in [min, max], kept to 2 decimal places. |
| `maxItemLevel` | Item level at which the affix stops rolling (exclusive: a 1–9 window writes 10); items that already carry the affix keep their saved tier. Required on every unique, where it ends that unique's drop band. |
| `tierBands` | Optional array of `{ from, name }`: the tiers from `from` until the next band display that name in item names, so one affix climbs through several names. |
| `from` | 1-based index into `tiers` where a `tierBands` name starts; the first band starts at 1 and bands ascend. Also the source class of a `split` row, which is always `physical`. |
| `min` | Lowest rolled value of a tier (stat value, or the proc's power: dot dps, slowPct, stun ms). |
| `max` | Highest rolled value of a tier (inclusive). |
| `proc` | Effect kind for on-hit affixes: dot, slow or stun (the rolled value fills dps, slowPct or ms). |
| `spells` | For spellDamagePct effects: spell ids, one picked at roll time. |
| `schools` | For spellCooldownPct effects: pool schools (`physical`, `fire`, `frost`, `lightning`, `shadow`, `arcane`, `heal`), one picked at roll time. The roll shortens every spell in that school. |
| `split` | Conversion (`convert`) or gain (`gain`) effect. Convert moves a slice of the hit's physical damage into `to` (total unchanged); gain copies that slice and adds it on top, so the physical hit keeps every point. The rolled tier value is the share in percent. |
| `to` | Damage type a split lands as: an elemental (magic) type — fire, frost, lightning, water, shadow or arcane. |
| `scope` | Gain rows only: `weapon` fires on weapon-caused hits and `any` (the default) on every physical hit. Convert rows take no scope. |
| `splashPct` | Gain rows only, generation 3: share of the gain that also lands on the nearest other enemy. Authored together with `radiusWu`. |
| `radiusWu` | Gain rows only: splash radius in WU. Authored together with `splashPct`. |
| `rider` | Optional conditional bonus on a stat effect: the base stat is always on, and the rider pays its own `value` only while the condition holds. `{ condition, args, value }`; one rider per effect, generation 1 rows carry none. |
| `condition` | Rider condition, a closed set: `whileBelowHpPct`, `whileAboveHpPct`, `vsBelowHpPct`, `vsAboveHpPct`, `whileStationaryMs`, `whileMoving`, `afterMissMs`, `afterHitTakenMs`, `afterDodgeMs`, `afterKillMs`, `noDamageTakenMs`, `outOfCombatMs`, `atRangeMin`, `nearbyEnemiesMin`, `vsArmourAbove`, `vsShielded` or `atFullResource`. |
| `args` | Rider arguments required by its condition, and only those: `pct` (HP thresholds), `ms` (time windows), `wu` (range), `n` (nearby enemies) or `value` (target armour). Each may be a `{ min, max }` band. |
| `ramp` | Optional build-up on a stat effect: the base stat is always on, and every qualifying event adds `perStack` up to `maxStacks`, decaying after `decayMs`. `{ source, perStack, maxStacks, decayMs }`; one ramp per effect, generation 1 rows carry none. |
| `source` | Ramp event source, a closed set: `consecutiveHit`, `skillUsed` or `hitTaken`. |
| `perStack` | Ramp only: stat value added by each stack; may be a band. |
| `maxStacks` | Ramp only: most stacks the ramp can hold; may be a band. |
| `decayMs` | Ramp only: milliseconds without a qualifying event before the whole stack set drops; may be a band. |

Any numeric effect field above (`chancePct`, `ms`, `belowPct`, `rangeWu`, `maxStacks`, `durationMs`) may be a band `{ "min": n, "max": n }` instead of a number. A value field's band may carry fractional ends (a ramp's `perStack` 2.5–3.5) and rolls to 2 decimal places like an affix value (6.37, not 6); a count or millisecond window (`ms`, `durationMs`, `maxStacks`, a ramp's `decayMs`, a rider's `args.n` and `args.ms`) needs whole ends and rolls a whole number. Each item rolls a value in the band when it drops and keeps it, so two copies of the same affix can trigger at different rates; items saved before bands existed read the band midpoint. A rider's `value` and its `args`, and a ramp's `perStack`, `maxStacks` and `decayMs`, follow the same rule and roll in that order after the effect's own bands.

Each unique (`name`, `price`, `modifiers` are also used here):

| Field | Meaning |
|-------|---------|
| `rarity` | Rarity of the unique: magic, rare, epic or legendary (common is rejected at load). |
| `baseId` | Base item this unique is built on (sets its type and weapon profile). |
| `itemLevel` | Lowest roll level the unique appears at; the item keeps the rolled level (never below this). |
| `maxItemLevel` | Item level at which the unique stops rolling (exclusive, six-wide band by default in the authored data); required, and must be above `itemLevel`. |
| `procs` | Array of on-hit procs (see Modifiers below); empty array for none. |
| `setId` | Optional authored set id. The unique counts as one piece of that set while equipped; the set's `members` must list it. |
| `note` | Short flavour line shown in the item detail. |

Modifiers and procs:

| Field | Meaning |
|-------|---------|
| `stat` | meleeDamage, rangedDamage, damagePct, attackSpeedPct, windupPct (shorter weapon windup), recoveryPct (shorter weapon recovery), knockbackPct, projectileSpeedPct, armourPct, critChancePct (added to the player base; direct hits only), critDamagePct (extra crit damage, added to the player base), maxHp, armour, moveSpeedPct, spellPowerPct, lifestealPct, spellVampPct (heal a share of spell damage dealt), meleeArcPct (wider swing arc), rangedRangePct (longer ranged range), meleeRangePct (longer melee reach), flatDamageReduction (flat points off every hit taken, after armour; negative values add damage taken), cooldownPct (every spell), allyArmour / allyArmourPct / allyMaxHpPct / allyFlatReduction / allyLifeStealPct / allyDamagePct / allyAttackSpeedPct / allyFrostRiderPct (risen allies), elementDamagePct (including `shadow`), classDamagePct (weapon and physical-spell damage, keyed by damage class), spellDamagePct or spellCooldownPct. `damagePct` is general physical damage (all physical hits); `classDamagePct` is weapon damage, and physical-class spells take `classDamagePct.physical` instead of `spellPowerPct`. |
| `value` | Amount added; flat for damage, HP and armour, percent for every *Pct stat. |
| `element` | Damage type for `elementDamagePct` (`impact`, `slashing`, `piercing`, `bludgeoning`, `fire`, `frost`, `lightning`, `water`, `shadow`, `arcane`); boosts damage of that type. |
| `class` | Damage class for `classDamagePct` (`physical` or `magic`); boosts every type of that class (Obsidian Glaive's +10% physical). |
| `spell` | Spell id for spellDamagePct (more damage). Talents may still name one spell on spellCooldownPct. |
| `school` | Pool school for a spellCooldownPct modifier. Shortens every spell in that school. |
| `kind` | Proc kind on weapon hits: dot (damage over time), slow or stun. |
| `damageType` | Damage type of a dot proc (sets its damage-number colour), or of a weapon subtype (`items.json` `subtypes`): every player melee/ranged hit carries its weapon subtype's type. |
| `chancePct` | Percent chance per weapon hit that the proc triggers. |
| `dps` | Damage per second of a dot proc. |
| `ms` | Duration of the proc effect in ms. |
| `slowPct` | Percent movement slow of a slow proc. |

---

## loot.json

**TypeScript:** [LootConfig](../src/gear/loot.ts) — [normalizeLoot.ts](../src/core/data/normalizeLoot.ts), [loot.ts](../src/gear/loot.ts).

Bag size, sell-back rate and gear drop tables. `nightWon` / `nightLost` roll at the end of a campaign night with the night number as the level; the `adventure-*` tables roll through `rollLoot` for adventure encounters and day rewards.

| Field | Meaning |
|-------|---------|
| `inventoryCapacity` | Max unequipped items in the bag; drops beyond it are sold automatically. |
| `sellBackPct` | Percent of an item's price paid when selling it (30 = 30% of the price; shipped 30). Shown on the shop and inventory Sell buttons. |
| `lostNightGoldPct` | Percent of a night's `rewardGold` paid when a campaign night is lost (default 25). |
| `tables` | Object keyed by table id (`nightWon`, `nightLost`; more can be added for adventures). |

Each table:

| Field | Meaning |
|-------|---------|
| `minRolls` | Fewest items rolled per drop (integer, can be 0). Fallback when the table has no `rollsByLevel` bands. |
| `maxRolls` | Most items rolled per drop (integer, ≥ minRolls). Fallback when the table has no `rollsByLevel` bands. |
| `rollsByLevel` | Optional array of `{ fromLevel, minRolls, maxRolls }` bands; the highest band at or below the level sets how many items drop (e.g. 2–3 at night 1 rising to 3–5 by night 20). Cannot be combined with `rollWeights`. |
| `rollWeights` | Optional array with one weight per item count from minRolls to maxRolls (e.g. `[80, 20]` with 1–2 rolls = one item 80%, two 20%); missing = every count equally likely. Only for a table with no `rollsByLevel`. |
| `firstRollRarityMul` | Optional object of rarity id → weight multiplier applied to a drop's first item only (e.g. `common: 0.5, magic: 1.5` halves the common weight and multiplies magic by 1.5), so the first slot reaches the better rarities more often. Rarities left out are ×1; unknown ids and negatives are rejected. |
| `minItemLevelOffset` | Lowest offset added to the level (night) for each item's item level. |
| `maxItemLevelOffset` | Highest offset added to the level for each item's item level. |
| `rarityByLevel` | Array of `{ fromLevel, weights }` bands; the highest band at or below the item level applies. |
| `fromLevel` | Level at which a band starts: item level for a `rarityByLevel` band, drop level for a `rollsByLevel` band. |
| `weights` | Object of rarity id → relative weight; rarities left out never roll (rarity `minItemLevel` still applies). |

---

## consumables.json

**TypeScript:** [ConsumablesConfig](../src/gear/consumables.ts) — [normalizeConsumables.ts](../src/core/data/normalizeConsumables.ts), [consumables.ts](../src/gear/consumables.ts).

Potions and bombs usable in combat from the Potion / Bomb HUD buttons (keys Q / E). Each button uses the first owned item of its kind in file order. Saves store charges by id.

| Field | Meaning |
|-------|---------|
| `items` | Object keyed by consumable id. |
| `name` | Display name in shops, the bag summary and HUD toasts. |
| `kind` | heal (drink: restores HP) or bomb (thrown at the nearest target in range). |
| `price` | Base gold price before the shop's priceMulPct. |
| `maxStack` | Most charges of this id the player can carry. |
| `cooldownMs` | Shared cooldown of the HUD button after use, in ms. |
| `healHp` | Required for heal: HP restored per use. |
| `bomb` | Required for bomb: blast settings below. |

Each bomb:

| Field | Meaning |
|-------|---------|
| `damage` | Damage dealt to every enemy in the blast radius. |
| `radiusWu` | WU; blast radius. |
| `rangeWu` | WU; max throw distance to the target enemy. |
| `damageType` | Damage type (`impact`, `fire`, `frost`, `lightning`, `water`, `shadow`, `arcane`) for damage numbers. |
| `knockbackWu` | WU; knockback away from the blast centre. |
| `throwMs` | ms; flight time of the thrown bomb before it lands and blasts. |
| `projectile` | COMBAT_FX_TEXTURE name for the thrown sprite (e.g. spellArcBomb). |
| `blast` | COMBAT_FX_TEXTURE name for the blast flash (e.g. spellFireNova). |
| `dotDps` | Optional burn / DoT damage per second applied to enemies hit. |
| `dotMs` | Optional DoT duration in ms. |
| `slowPct` | Optional movement slow percent applied to enemies hit. |
| `slowMs` | Optional slow duration in ms. |
| `stunMs` | Optional stun duration in ms. |

---

## shops.json

**TypeScript:** [ShopsConfig](../src/gear/shops.ts) — [normalizeShops.ts](../src/core/data/normalizeShops.ts), [shops.ts](../src/gear/shops.ts).

Town shops. The trader (night Market Stall) rolls new random stock and new buy requests after every campaign night; the blacksmith (Moon Brazier) sells a fixed catalogue of plain bases that unlocks with nights. Items sell back for `loot.json` sellBackPct of their item price.

Both shops can be upgraded in their shop panel. Level costs and the max level live in `buildings.json` (`trader`, `blacksmith`, effect `shopLevel`); what each level does lives here in `levels`. Level N applies the rows `levels[0..N-1]` in order on top of the base fields, so a row only lists what changes. The bought level is saved in the save's `buildings` map.

| Field | Meaning |
|-------|---------|
| `trader` | Random daily stock settings (below). |
| `blacksmith` | Fixed catalogue settings (below). |
| `title` | Shop name shown in the shop panel title. |
| `priceMulPct` | Percent of the item / consumable price charged by this shop (125 = 25% markup). |

Trader:

| Field | Meaning |
|-------|---------|
| `itemCount` | Random items rolled per day. |
| `minItemLevelOffset` | Lowest offset added to the current night for each item's item level. |
| `maxItemLevelOffset` | Highest offset added to the current night for each item's item level. |
| `rarityWeights` | Rarity id → relative weight for trader items (rarity `minItemLevel` still applies; missing rarities never roll). |
| `rerollCost` | Gold to reroll the day's trader stock from the shop panel; 0 hides the Reroll button. A paid reroll does not change the buy requests. |
| `requestCount` | Buy requests the trader posts each night (Wants tab); 0 = none. |
| `typeWeights` | Relative weights for each gear slot's shop category before subtype pick. Omitted = legacy unconstrained base rolls. |
| `weapons` | Under `typeWeights`: relative weight for a weapon slot (melee or ranged). |
| `armour` | Under `typeWeights`: relative weight for an armour slot (any armour piece). |
| `jewellery` | Under `typeWeights`: relative weight for a jewellery slot (ring or trinket). |
| `typeSubtypeWeights` | Optional per-category subtype weights: a `weapons` map and/or a `jewellery` map (below). Armour subtypes default to equal across helm, chest, hands, legs, boots. |
| `meleeWeapon` | Under `typeSubtypeWeights.weapons`: relative weight for melee weapons. |
| `rangedWeapon` | Under `typeSubtypeWeights.weapons`: relative weight for ranged weapons. |
| `ring` | Under `typeSubtypeWeights.jewellery`: relative weight for rings. |
| `trinket` | Under `typeSubtypeWeights.jewellery`: relative weight for trinkets. |
| `guaranteedJewelleryFromLevel` | At this trader upgrade level or above, at least one gear row per restock targets jewellery (ring/trinket roll; may widen to any type on miss per stock fallback). |
| `requests` | Buy-request settings: `payoutPct`, `kindWeights`, `minRarityWeights` (below). Requests are rolled from every item in items.json, so the player may never own a match. |
| `payoutPct` | Gold paid for a matching bag item as a percent of its value (its item price before shop markup); 155 = 1.55× value. Default 150. |
| `kindWeights` | Relative odds of each request kind: `base` (one specific base item, any rarity), `type` (any item of a slot type at or above a minimum rarity, e.g. "Rare+ Ring") and `unique` (one specific unique). Kinds left out never roll. |
| `minRarityWeights` | Rarity id → relative weight for the minimum rarity of `type` requests (missing rarities never roll). |
| `levels` | Upgrade rows (level 1, 2, …). Each row may override `itemCount`, `minItemLevelOffset`, `maxItemLevelOffset`, `priceMulPct`, `rarityWeights`, `rerollCost` and `requestCount` (trader) or `priceMulPct`, `stockCount`, `stockItemLevelOffset`, `stockRarityWeights` and `unlockNightsEarly` (blacksmith). |
| `consumables` | Array of `{ id, qty, chancePct }` consumable offers rolled per day. |
| `id` | consumables.json id offered. |
| `qty` | Charges in stock that day. |
| `chancePct` | Percent chance the offer appears that day. |

Blacksmith (`consumables` rows here are `{ id, unlockNight }` and always in stock):

| Field | Meaning |
|-------|---------|
| `items` | Array of `{ baseId, unlockNight }`: plain common copies of items.json bases, unlimited stock. |
| `baseId` | items.json base sold. |
| `unlockNight` | Campaign night from which the row is for sale. |
| `stockCount` | Masterwork items rolled per day (qty 1 each, listed first); 0 at the base level. |
| `stockItemLevelOffset` | Offset added to the current night for masterwork item levels. |
| `stockRarityWeights` | Rarity id → relative weight for masterwork items (rarity `minItemLevel` still applies; missing rarities never roll). |
| `unlockNightsEarly` | Catalogue rows (`items`, `consumables`) unlock this many nights before their `unlockNight`. |

---

## structures.json

**TypeScript:** [StructuresConfig](../src/structures/structureTypes.ts) — [normalizeStructures.ts](../src/core/data/normalizeStructures.ts), [structuresConfig.ts](../src/structures/structuresConfig.ts), [placement.ts](../src/structures/placement.ts). Design notes: [STRUCTURES.md](./STRUCTURES.md).

Daytime build mode: the Gravewright's Yard and the Fortify scene let the player place palisades, traps and turrets on the night field. The field is 64 px tiles; "row" and "col" below are tile indices from the top-left corner. The structure type ids are `palisade`, `wall`, `spike_trap`, `tar_pit`, `powder_keg`, `arrow_turret`, `ballista` and `catapult`; each one needs an entry under `types`.

| Field | Meaning |
|-------|---------|
| `buildRowMin` | First tile row structures may occupy (Yard level 1-2); keeps the spawn edge and the hero's back edge clear. |
| `buildRowMax` | Last tile row structures may occupy (Yard level 1-2). |
| `buildRowMinYard3` | First buildable tile row at Yard level 3 (a wider band). The sandbox uses this band too. |
| `buildRowMaxYard3` | Last buildable tile row at Yard level 3. |
| `heroClearingColMin` | First tile column of the hero's reserved start area, where nothing can be placed. |
| `heroClearingColMax` | Last tile column of the hero's reserved start area. |
| `heroClearingRowMin` | First tile row of the hero's reserved start area. |
| `heroClearingRowMax` | Last tile row of the hero's reserved start area. |
| `refundPct` | Percent of everything invested (build + upgrades) refunded when a structure is sold in Fortify, scaled by its condition (HP share for solids, charge share for traps and kegs, the lower of the two). A battered wall or a spent trap refunds little; a ruin refunds nothing. |
| `ruinRebuildPct` | Percent of the total gold invested in a structure (all tiers) charged to rebuild it after it was destroyed in a night; a consumed powder keg uses its `rebuyPct` instead. |
| `repairHpPct` | Refilling all missing HP of a damaged solid in Fortify costs this percent of what was invested (build + upgrades); the bill is pro rata to the missing HP share (rounded up per structure). Repair never costs more than selling and buying back at the same level (`invested - refund`). |
| `repairChargePct` | Refilling all charges of a trap, tar pit or keg in Fortify costs this percent of what was invested in the structure; a partial refill pays the missing share (rounded up). |
| `structureWinWearPct` | Percent of max HP every standing solid structure loses at the end of a night that was won (never below 1 HP, so wear alone does not destroy it); 0 turns off HP wear only, not a type's own charge wear. A lost night adds no wear. |
| `yardUnlockNight` | Campaign night from which the Yard can be built in town (and Fortify is offered). |
| `maxStructuresByYardLevel` | One whole number per Yard level (at least 3): the total structure cap. Extra entries extend the Yard, e.g. `8 / 14 / 20 / 26 / 32` for a level-5 Yard. |
| `tierByYardLevel` | One number per `maxStructuresByYardLevel` entry (1..the longest `types[].levels`): the highest structure tier that Yard level unlocks. |
| `maxSavedLayouts` | Sandbox layouts the player can save (Endless / Wave Planner debug modes). |
| `layoutNameMaxLen` | Longest saved layout name, in characters. |
| `sandboxMaxStructures` | Structure cap in the sandbox layout editor (every type and tier is unlocked there). |
| `turretBoltSpeedWu` | Flight speed of arrow turret, ballista and catapult bolts, in world units per second. Structure bolts never knock enemies back. |
| `wearVisuals` | HP-share thresholds for the wear drawn on solid structures (below). |
| `breach` | Enemy breach AI settings (below). |
| `materialFeedback` | Optional. Hit debris, hit sounds and destruction style per `wearMaterial` (below). Absent materials, or an absent section, use the shipped defaults. |
| `types` | Structure type id to its definition (below). |

Breach AI (`breach`): an enemy compares walking around against bashing through a solid structure. Each enemy's own `breachDetourCells` in `enemies.json` is its threshold; these values shape the cost model.

| Field | Meaning |
|-------|---------|
| `defaultDetourCells` | Nav cells (16 px) of extra walking an enemy without its own `breachDetourCells` accepts before it bashes instead. |
| `detourScale` | Multiplies every enemy's detour threshold; one number to make the whole army more or less willing to bash. |
| `hysteresis` | Ratio in (0, 1]: sticky bash target. The structure an enemy is already committed to bashing costs this share of its price on later replans, so it does not flip between walls every replan. One-sided: an enemy that is walking around gets no matching bonus for keeping its detour. |
| `committedDiscount` | Multiplier in (0, 1] on the bash cost while the enemy is already swinging at its target (sunk cost). |
| `maxDetourCells` | Upper bound on any enemy's detour threshold. |
| `structureDmgMul` | Multiplier applied to an enemy's wall damage when it hits a structure instead of the town wall. |
| `stallBreachMs` | Time in ms an enemy may stand almost still next to a structure before it bashes it anyway (safety net for physics sticking in a gap). |
| `sapperTurretPathMarginCells` | Nav cells of breach-aware path-cost slack for fast sappers choosing turret vs wall goals; avoids flip-flopping when costs are nearly tied. |

Wear stages (`wearVisuals`): a standing solid structure shows its wear on the sprite itself (material-themed wear marks and a slight darkening), in Fortify and live during a night. Each threshold is a percent of max HP, above 0 and below 100, and they must strictly decrease (`scuffedBelowPct` > `crackedBelowPct` > `crumblingBelowPct`). Ruins are not a stage; they show the ruin sprite. The marks follow the type's `wearMaterial`; a type with `wearMaterial: "tint"` only darkens. Structures show no HP bars; wear is their only health display. Spike traps have no HP, but a spike whose anchor is crumbling gets a warning hint (a slight tilt and a warm tint).

| Field | Meaning |
|-------|---------|
| `scuffedBelowPct` | Below this HP share the structure looks scuffed: a few hairline cracks and scratches, slightly darkened. At or above it the structure looks clean. |
| `crackedBelowPct` | Below this HP share (and at or above `crumblingBelowPct`) the structure looks cracked: longer cracks with branches and a chipped corner, darker. |
| `crumblingBelowPct` | Below this HP share the structure looks crumbling: cracks across the whole body, missing chunks, a broken top edge and the darkest tint. Spikes mounted on it show the warning hint. |

Structure type (`types.<id>`):

| Field | Meaning |
|-------|---------|
| `label` | Name shown in Fortify and the sandbox editor. |
| `w` | Footprint width in 64 px tiles (whole number). |
| `h` | Footprint height in 64 px tiles (whole number). |
| `solid` | true: blocks movement and enemies can bash it (palisades, turrets, kegs); false: enemies walk over it (traps, tar). |
| `yardLevel` | Yard level that unlocks the type (the sandbox unlocks all). |
| `maxPerLayout` | Per-type cap on one layout; 0 means only the total cap applies. |
| `heroDetonateMul` | Powder keg only: damage multiplier when the hero's attack sets it off. |
| `rebuyPct` | Consumed structures only (powder keg): percent of the total gold invested in it (build + upgrades, like `ruinRebuildPct`) to put it back after it explodes. |
| `wonNightChargeWearPct` | Tar pit only: percent of the type's max charges a won night uses up, on top of the charges spent slowing enemies, so the pit pays a repair like the walls; 0 or absent means charges drop only through use. |
| `wearMaterial` | Optional. Material of the wear marks drawn on a worn solid structure of this type, in Fortify and at night: `stone` (cracks, chips, missing edge chunks; shipped: `wall`), `wood` (splinters, split planks, gouges, broken stake tips; shipped: `palisade`, `arrow_turret`, `ballista`, `catapult`), `metal` (dents, scratches, bent plates; no shipped type) or `tint` (no marks, only the darkening; shipped: `powder_keg`). Absent: `stone`. Every worn stage also darkens the body by the same amount for that stage, and the hit flash still overrides the darkening while it flashes. A spike mounted on it still warns when its HP is below `wearVisuals.crumblingBelowPct`. |

Material feedback (`materialFeedback.<material>`, material `stone`, `wood`, `metal` or `tint`): what a night hit on a structure of that `wearMaterial` looks and sounds like, and how it breaks when destroyed. Every field is optional and falls back to the shipped default.

| Field | Meaning |
| --- | --- |
| `debris` | Pieces a hit knocks off: `chips` (grey stone chips and dust; default for `stone`), `splinters` (pale wood splinters; default for `wood` and `tint`, the wooden keg) or `sparks` (bright sparks and metal flakes; default for `metal`). |
| `sound` | Sound family: `stone` (thud), `wood` (knock, and a crack on a stage drop) or `metal` (clang). Defaults: `stone` for `stone`, `wood` for `wood` and `tint`, `metal` for `metal`. A hit that drops the structure a wear stage plays the heavier variant; destruction plays the family's collapse cue. |
| `destroy` | Destruction burst: `rubble` (stone chunks and dust; default for `stone`), `planks` (flying planks or stakes), `splinters` (pieces flying apart; default for `wood`), `plates` (bent plates, shards and sparks; default for `metal`) or `none` (nothing extra; default for `tint`, so the keg keeps only its explosion and gets no destruction cue). |
| `destroyStyle` | Optional. How this type breaks apart when destroyed, overriding `materialFeedback.<wearMaterial>.destroy`: `rubble`, `planks`, `splinters`, `plates` or `none`. Shipped: `palisade` uses `planks`. Absent: the material's style. |
| `levels` | Array of 1 or more level rows (tier 1, 2, ...), see below. |

Level row (`levels[i]`):

| Field | Meaning |
|-------|---------|
| `hp` | Durability; must be above 0 for solid types and is 0 for traps and tar pits (they wear through `charges`). |
| `cost` | Gold: the build price on level 1, the upgrade price on later levels. |
| `yardLevel` | Optional on tier 2 and above: Yard level required for that tier when it differs from the global `tierByYardLevel` gate (ballista and catapult L2 need Yard 3). |
| `damage` | Damage per trap trigger, turret shot or keg blast. |
| `cooldownMs` | Time between trap triggers on one enemy, between turret shots, or (tar pit) between charges spent while an enemy stands in it, in ms. |
| `charges` | Uses before a trap, tar pit or keg is spent; refilled in Fortify (`repairChargePct`). |
| `rangeWu` | Turret firing range in world units (WU). |
| `minRangeWu` | Ballista and catapult minimum range in WU; closer enemies are ignored. |
| `pierce` | Enemies one ballista bolt can hit in total (3 = the first target and two more). |
| `slowPct` | Tar pit move-speed reduction in percent (0-100), the same unit as the gear and talent `slowPct` fields (`spells.json` `slowPct` is a 0-1 fraction). Structure slows ignore the hero's slow-strength talents. |
| `slowMs` | Tar pit slow duration in ms, refreshed while the enemy stands in it. |
| `radiusWu` | Blast radius in WU: the powder keg's explosion, or the burst a catapult bolt leaves where it lands. |
| `triggerWu` | Distance in WU at which an enemy walking past sets a powder keg off. |

---

## talents.json

**TypeScript:** [TalentCatalog](../src/talents/talentTypes.ts) — [normalizeTalents.ts](../src/core/data/normalizeTalents.ts), [talentLogic.ts](../src/talents/talentLogic.ts), [talentRuntime.ts](../src/talents/talentRuntime.ts). Design notes: [TALENTS.md](./TALENTS.md).

One flat board per **tree**, five **stations** deep, with no sub-structure: nodes sit wherever the tree needs them and a station row can hold one node or four. Three currencies come from the same spend: rows open on total vigils spent, attunement opens on vigils spent in one tree, and pact ranks open on vigils spent in each tree of a pair. Nodes, attunement and pacts all feed the same gear stat sum, so combat, the Gear panel totals and the economy sim see them. Saves store only `{ ranks: { id: rank }, earned }`; ranks that no longer fit the tree after an edit are refunded on load.

Top level:

| Field | Meaning |
|-------|---------|
| `config` | Object with vigil income, the row ladder and the attunement / pact gates (below). |
| `trees` | Array of trees; each is one screen, one axis, with its own flat node board. |
| `pacts` | Array of tree pairs that pay out at 4 / 8 / 12 vigils in each of the two trees. |

`config`:

| Field | Meaning |
|-------|---------|
| `pointsPerNightWon` | Vigils earned for each campaign night won (integer ≥ 0). |
| `pointsPerNightLost` | Vigils earned for each campaign night lost (integer ≥ 0). |
| `startingPoints` | Vigils a new save starts with (old saves get this plus nights won × pointsPerNightWon). |
| `rowGates` | Ascending array of total vigils spent needed to open each station, station I first (0 / 6 / 12 / 18 / 24). Rows are global: spend anywhere counts. |
| `capstoneAttunement` | Attunement tier a station V capstone needs in its own tree (3 = attunement III). |
| `pactGates` | Ascending array of vigils needed in *each* tree of a pair for pact ranks 1, 2 and 3. |
| `freeResetAfterLoss` | Boolean: a lost night also refunds every vigil. Reset is free either way. |

Each tree:

| Field | Meaning |
|-------|---------|
| `id` | Unique tree id, used by the tree bar, the pact web and save ranks. |
| `name` | Display name of the tree. |
| `icon` | Line icon name: sword, hammer, wind, droplet, shield, star, bow, target, eye, snowflake, arrowUp, sparkles, flame, zap, refresh, link. |
| `nodes` | Flat array of talent nodes; station numbers order the board, nothing else groups them. |
| `attunement` | Exactly three free passives, gained at 5, 10 and 15 vigils spent in this tree. Same effect shape as a node's `perRank`. |

Each node:

| Field | Meaning |
|-------|---------|
| `station` | Station I–V, 1-based; must match an entry in `config.rowGates`, and a pick-one group must not span two stations. |
| `attunement` | Optional attunement tier this node needs in its tree (whole number ≥ 0). Omitted = the capstone rule: a station V node needs `capstoneAttunement`, every other station 0. Station III pick-one nodes set `2` (attunement II). `0` opts a station V node out (Ironclad). |
| `maxRank` | Highest rank (integer ≥ 1); each rank costs one vigil. |
| `requires` | Optional array of parent objects; every parent must be learned at its `minRank`. Parents live in the same tree, on the child's station or a lower one; a dependency loop is rejected at load. |
| `description` | Short sentence shown under the node's name on the card. |
| `perRank` | Object with what one rank adds; values multiply by the rank (proc chance multiplies too). |
| `modifiers` | Optional array of stat modifiers inside `perRank` (items.json Modifiers format). |
| `procs` | Optional array of on-hit procs inside `perRank` (items.json Modifiers format). |
| `abilities` | Optional array of runtime behaviours inside `perRank` (below). A modifier is always-on; an ability needs combat state (stacks, parry windows, conditional damage). Chances multiply by the rank; durations and caps do not. |

Each ability entry (`abilities[]`):

| Field | Meaning |
|-------|---------|
| `kind` | One of `wideArcStacks`, `sweepingStrikes`, `riposte`, `damagePct`, `riposteWard`, `hangOn`, `heavyBlow`, `flurryStacks`, `crushingBlow`, `momentumStacks`, `bloodthirst`, `spellEcho`, `stillness`, `combustion`, `frostBrittle`, `spellCritBurn`, `powderKeg`, `damageVsControlPct`, `critVsControlPct`, `meleeCritChance`, `critDamageOnMeleeKill`, `meleeCritBleed`, `meleeHasteOnHit`, `meleeDamageVsControl`, `meleeCooldownRefund`, `meleeDamageVsBurning`, `spellDamageInMeleeRange`, `meleeElementalRider`, `spellPhysicalRider`, `armourPerEnemyInRange`, `armourFromMaxHp`, `lifestealFromMaxHp`, `allyKillWeaponDamage`, `meleeKillHealAllies`, `elementSpellBurn`, `controlDuration`, `critMoveSpeed`, `frostCritDamage`, `controlCrit`, `lowHpNova`, `spellCritChance`, `spellCritDamage`, `coinHeadsFreeSpell`, `lowHpFreeCasts`, `empoweredBomb`, `rewind`, `refuseDeath`, `stillField`, `timeStop`, `movingSpeed`, `cooldownReset`, `enemyPhase`, `dodgeHit`, `reflectIgnoredHit`, `stunDurationDouble`, `slowTrail`, `slowStrength`, `lineStun`, `critReroll`, `wildcard`, `critHaste`, `loadedDeck`, `coinFlip`, `coinBias`, `coinDouble`, `coinGold`, `coinHeadsHaste`, `sureCrit`, `critWeaponDamage`, `snakeEyes`, `luckySeven`, `critDamageAtLowHp`, `doubleCrit`, `fateRoll`, `risenZombie`, `risenWraith`, `zombieRevive`, `allyOnHitSlow`, `spellVampOnAllyHit`, `summonMaxHp`, `chorusSpeed`, `frostShadowRider`, `boneWall`, `gravePact`, `deathlessShadowform`, `allyDamageHeal`, `allySlowAura`, `coinHeadsSpellVamp`, `lowHpSpellVamp`, `allyCrit`, `summonedMaxHp`, `channelGuard`, `castGuard`, `holdTheLine`, `lowHpReduction`, `gritStacks`, `cornered`, `armourStacks`, `windHeal`, `healingReceived`, `slashingArmour`, `outOfCombatRegen`, `mailRangedGuard`, `critIgnore`, `thunderousRebuke`, `lowHpMeleeDamage`, `nineLives`. Unknown kinds fail the load. |
| `pctPerStack` | `wideArcStacks`: melee damage percent each enemy hit adds for `ms`. `flurryStacks`: attack speed percent each melee hit adds for `ms`. `momentumStacks`: attack speed percent each kill adds for `ms`; `critDamageOnMeleeKill`: crit damage percent each melee kill adds for `ms`. Both stack kinds multiply by the rank. |
| `maxStacks` | `wideArcStacks` / `flurryStacks` / `momentumStacks` / `critDamageOnMeleeKill`: most stacks that can be held at once (integer ≥ 1); `gritStacks`: most stacks Grit banks; `loadedDeck`: the deck size (52 cards). |
| `ms` | `wideArcStacks` / `flurryStacks` / `momentumStacks` / `critDamageOnMeleeKill`: how long each stack lives before it expires; `meleeCritBleed`: how long the bleed takes to pay out; `meleeHasteOnHit`: the haste window; `meleeCooldownRefund`: cooldown taken off every cooling spell, paid once per landing swing (not once per enemy the arc catches); `critMoveSpeed`: how long the move-speed window stays up; `frostBrittle`: how long Brittle lasts on the target. `boneWall`: how long the wall stands at rank 1; each further rank adds half of this. |
| `chancePct` | `sweepingStrikes` / `heavyBlow`: percent chance per melee hit; `spellEcho`: percent chance per cast; `dodgeHit`: percent chance a hit taken deals no damage; `stunDurationDouble`: percent chance a stun doubles; `lineStun`: chance a Long Second stun proc spreads down a line instead of stunning one enemy. Multiplied by the node's rank. |
| `windowMs` | `riposte`: how long after being hit the answer may land; `rewind`: how far back the restored health is sampled. |
| `cooldownMs` | `riposte`: time before another hit can open a new window (from the hit taken); `timeStop`: time between stop pulses; `cooldownReset`: time between full spell-cooldown resets. |
| `stunMs` | `riposte`: stun applied by the answer; `timeStop`: how long nearby enemies and their shots stop; `reflectIgnoredHit`: stun on the attacker a reflected hit punishes; `lineStun`: optional legacy duration when `lineStun` is a standalone weapon hit (Kairos' Due omits this and uses the Long Second proc's stun). |
| `invulnMs` | `riposteWard`: invulnerability granted when a riposte lands. |
| `maxMultiplier` | `hangOn`: lifesteal multiplier reached near 0 HP (1 = flat, 2 = double). |
| `knockbackPct` | `crushingBlow`: extra knockback on a heavy blow (100 = twice as far). |
| `hpPerKill` | `bloodthirst`: current and max HP a kill adds for the rest of that fight. |
| `powerPct` | `spellEcho`: share of the spell's power the repeat keeps (50 = half). Gear and talent chances and powers are added into one roll. |
| `chain` | `spellEcho`: `true` lets an echo roll again and echo itself (Cascade). |
| `rampMs` | `stillness`: how long the caster must stand still to reach the full spell-damage bonus. |
| `maxSpellDamagePct` | `stillness`: spell damage at the end of the ramp. |
| `lightningKnockbackPct` | `stillness`: extra lightning knockback at the end of the ramp. |
| `critDamagePct` | `combustion`: spell crit damage each spell hit that fails to crit adds; `critChancePct` is the spell crit chance it adds. Both reset on a spell crit. |
| `pctPerSec` | `spellCritBurn`: burn damage a second, as a share of the spell crit hit; the burn lasts until the target dies. |
| `attackSpeedPct` | `critHaste`: attack speed granted for `ms` after a critical hit. |
| `chancePct` | `loadedDeck`: crit chance each loaded card adds for the night (multiplied by the node's rank); `damagePct` is the crit damage each card adds (multiplied by the node's rank), `maxStacks` the deck size and `fullDeckCritChancePct` the crit chance granted when the deck is full. |
| `fullDeckCritChancePct` | `loadedDeck`: crit chance granted once the deck holds `maxStacks` cards. Each hit the player takes discards one card, down to zero. |
| `cursePct` | `boneWall`: Curse percent of extra damage taken at rank 1; each further rank adds 5. |
| `debuffMs` | `boneWall`: how long the slow and curse last, in ms. |
| `damage` | `powderKeg`: blast damage of the keg a crit leaves behind. `boneWall`: impact damage dealt to an enemy touching or hitting the wall, multiplied by rank. |
| `fuseMs` | `powderKeg`: how long the keg waits before it detonates. |
| `radiusWu` | `powderKeg`: blast radius of the keg; `timeStop`: reach of the stop pulse; `slowTrail`: radius of one trail dot; `elementSpellBurn`: radius of the death blast; `allySlowAura`: reach around each living ally. |
| `pctPerKill` | `allyKillWeaponDamage`: weapon damage percent each ally kill adds for the rest of the fight, with no stack limit; `spellCritDamage`: spell crit damage each kill of the night adds. |
| `burnPct` | `elementSpellBurn`: fire or shadow spell damage repeated as a fire DoT, as a share of the hit (20 = 20%). |
| `burnMs` | `elementSpellBurn`: how long the burn takes to pay out, and the window a death detonates. |
| `explodePct` | `elementSpellBurn`: share of the hit that lit the burn dealt as shadow damage when the target dies inside the window. |
| `spellId` | `coinHeadsFreeSpell` / `lowHpFreeCasts` / `lowHpNova`: the spell the talent casts for free. |
| `meleePct` | `critMoveSpeed`: move speed a melee crit grants for the ability's `ms`. |
| `spellPct` | `critMoveSpeed`: move speed a direct hit spell crit grants on its own window; a burn or ground-zone tick never refreshes it. The melee and spell windows are tracked apart and stack. |
| `pctOfFrost` | `frostCritDamage`: share of the build's frost damage bonus added as crit damage (50 = half). |
| `radiusMult` | `lowHpNova`: multiplier on the cast spell's blast radius (2 = double). |
| `casts` | `lowHpFreeCasts`: how many times the free spell casts in one burst. |
| `intervalMs` | `lowHpFreeCasts`: the gap between the free casts. |
| `pct` | `coinHeadsSpellVamp`: spell vamp while the coin is heads; `armourFromMaxHp`: armour as a share of max HP; `controlDuration`: extra duration on every control the player applies; `spellCritChance`: extra crit chance on spell hits; `spellCritDamage`: flat spell crit damage; `lifestealFromMaxHp`: lifesteal as a share of max HP; `damageVsControlPct`: extra damage against rooted, stunned or slowed enemies; `critVsControlPct`: extra crit chance against rooted or stunned enemies; `meleeCritChance`: crit chance on melee weapon hits; `meleeDamageVsControl`: extra melee damage against controlled enemies; `meleeDamageVsBurning`: extra melee damage against enemies burning with a fire DoT; `spellDamageInMeleeRange`: extra spell damage against enemies in melee reach; `meleeCritBleed`: share of a melee crit the bleed pays; `frostBrittle`: extra damage non-frost hits deal while Brittle is up. Multiplied by the node's rank. |
| `multiplier` | `heavyBlow`: damage multiplier of the heavy blow itself; `empoweredBomb`: damage multiplier of the charged bomb; `stillField`: multiplier on the flat damage reduction while the player stands still; `stunDurationDouble`: how much longer the doubled stun lasts; `coinDouble`: how many times over the coin's payout and cut are on one rank (2 = ×2 per rank). |
| `wardMs` | `refuseDeath` / `rewind` / `fateRoll`: how long player hits are ignored after the refused blow. |
| `chancePct` (coin) | `coinBias`: extra heads chance the node adds to the coin. |
| `every` | `luckySeven`: which crit in the cycle pays the bonus (7 = every seventh). |
| `pctByRank` | `luckySeven`: crit-damage bonus per rank, in order (e.g. `[50, 100, 777]`). |
| `perCritPct` | `critWeaponDamage`: crit chance needed for one step of the weapon-damage bonus (10 = +`damage` per 10% crit chance). |
| `gold` | `coinGold`: gold a won coin flip banks; the night pays it only on a win, and a loss pays none of it. |
| `attackSpeedPct` | `coinHeadsHaste`: attack speed while the coin is heads (multiplied by the node's rank); `meleeHasteOnHit`: attack speed for the window a melee hit opens. |
| `moveSpeedPct` | `coinHeadsHaste`: move speed while the coin is heads (multiplied by the node's rank); `meleeHasteOnHit`: move speed for the same window. |
| `rangeWu` | `spellPhysicalRider`: how far past melee reach a spell's target still counts as close; `armourPerEnemyInRange`: reach from the player in which each enemy pays `armour`. |
| `hpFloor` | `refuseDeath`: HP left after the refused blow (at least 1). |
| `count` | `risenZombie` / `risenWraith`: how many bodies the night raises. |
| `lifeStealPct` | `risenWraith`: extra lifesteal only the wraiths get (Deathless Vow). |
| `kills` | `zombieRevive`: enemy kills the revive charge needs at 0 ranks. |
| `allyKillsCount` | `zombieRevive`: charge credited when an ally lands the killing blow (2 = double). |
| `reductionPerRank` | `zombieRevive`: kills cut from the requirement per rank (Kindred Bones). |
| `slowPct` | `allyOnHitSlow`: slow a melee ally's hit applies inside the window; `allySlowAura`: movement slow around each living ally, in percent (40 = 40%). `boneWall`: movement slow percent applied to an enemy touching or hitting the wall at rank 1; each further rank adds 5. |
| `windowMs` | `allyOnHitSlow`: how long after a frost cast the melee slow stays open. |
| `hp` | `summonMaxHp`: max HP one summon adds to the player (Choir Initiate). `boneWall`: wall HP, multiplied by rank. |
| `pctPerAlly` | `chorusSpeed`: player attack speed per living ally, per rank; `summonedMaxHp`: max HP per ally currently summoned, as a percent. |
| `healPct` | `gravePact`: share of max HP healed over its window; `allyDamageHeal`: share of wraith damage the player heals. |
| `damageTakenMult` | `gravePact`: multiplier on damage taken while the window is open (0.5 = half); `channelGuard`: multiplier on damage taken while a spell channel runs, after mitigation (0.5 = half). |
| `durationMs` | `deathlessShadowform`: how long Shadowform lasts while the node is learned. |
| `moveSpeedPct` | `deathlessShadowform`: extra move speed while Shadowform is up. |
| `shadowDamagePct` | `deathlessShadowform`: extra shadow spell damage while Shadowform is up. |
| `boltPowerPct` | `deathlessShadowform`: power of the extra fireball and shadow bolt, as a share of the cast's damage. |
| `stillMs` | `stillField`: how long the player must stand still before the multiplier applies. |
| `minPct` | `movingSpeed`: move speed bonus at the start of the ramp, before time spent moving. |
| `maxPct` | `movingSpeed`: move speed bonus at the end of `rampMs`; multiplied by the node's rank; `lowHpSpellVamp`: spell vamp reached at 0 HP. |
| `dropMs` | `slowTrail`: how often a moving player leaves another trail dot. |
| `lifeMs` | `slowTrail`: how long each dot stays on the ground. |
| `slowPct` | `slowTrail`: movement slow applied to enemies standing in a dot, before slow strength. |
| `pctPerRank` | `slowStrength`: extra slow percent per rank; every slow the player applies is multiplied by 1 + this / 100. `castGuard`: mitigation percent per rank while a spell's cast windup runs. |
| `aoeRadiusPct` | `slowStrength` (Winds of Change): extra blast radius and cone reach on **frost** spells per rank (15 = 15% wider at rank 1, 30% at rank 2, 45% at rank 3). |
| `widthWu` | `lineStun`: full width of the line behind the stunned target. |
| `lengthWu` | `lineStun`: how far behind the stunned target the line reaches. |
| `stepMs` | `holdTheLine`: how long the player stays planted for each extra step of flat reduction. |
| `decayMs` | `holdTheLine`: how long moving takes to shed one planted step. |
| `maxSteps` | `holdTheLine`: most planted steps; multiplied by the node's rank. |
| `maxBonus` | `lowHpReduction`: flat reduction reached at 0 HP. |
| `fromHpPct` | `lowHpReduction`: health percentage where the scaling starts (50 = nothing above half health); `lowHpSpellVamp`: health percentage where spell vamp starts rising. |
| `perStack` | `gritStacks`: flat reduction each banked hit taken adds; multiplied by the node's rank. |
| `holdMs` | `gritStacks`: how long a stack survives after the last hit taken. |
| `hpPct` | `cornered`: health percentage below which the bonuses apply (35 = below 35% HP); `lowHpNova`: the health percentage the free cast waits for (40 = at 40% HP). |
| `damagePct` | `cornered`: extra damage while cornered; `allyCrit`: crit damage added to each ally. |
| `flatReduction` | `cornered`: flat reduction while cornered. |
| `armour` | `slashingArmour`: armour the node adds while the melee weapon deals slashing damage. |
| `delayMs` | `outOfCombatRegen`: how long the player must go unhit before it ticks. |
| `hpPctPerSec` | `outOfCombatRegen`: share of max HP healed a second, once `delayMs` has passed. |
| `knockbackWu` | `thunderousRebuke`: world units the shockwave pushes each enemy it hits. |
| `maxBonusPct` | `lowHpMeleeDamage`: extra melee damage at 0 HP, in percent. |
| `reductionPct` | `mailRangedGuard`: how much less a ranged hit deals while every armour slot is mail. |
| `weaponDamagePct` | `thunderousRebuke`: share of the player's melee weapon damage the shockwave deals. |
| `maxHpPct` | `thunderousRebuke`: share of the player's max HP added to the shockwave, so a low-weapon tank build is still paid. |
| `armourPerRank` | `armourStacks`: armour each banked stack adds; multiplied by the node's rank. |

Each requirement:

| Field | Meaning |
|-------|---------|
| `node` | Id of the parent node, in the same tree, on the child's station or a lower one. |
| `minRank` | Rank the parent must have reached (integer ≥ 1). |

Each pact (a pair of trees):

| Field | Meaning |
|-------|---------|
| `id` | Unique pact id; a tree pair may appear only once. |
| `name` | Display name shown on the pact card. |
| `icon` | Line icon name drawn on the pact's gem. |
| `trees` | Array of exactly two tree ids; rank gates need the spend in both. |
| `ranks` | Array with one effect per `config.pactGates` entry, in order. Ranks stack: each entry carries every bonus unlocked so far, so rank 3 pays ranks 1–3 together. Only the current rank's entry is read (`pactEffectWith`), so a new rank must repeat the bonuses of the ranks below it; the loader rejects a rank that drops one (`Pact <id> rank 3 drops … from rank 2`), so the rule fails `check:data` rather than eating a bonus in play. |

## player.json

**TypeScript:** [PlayerConfigInput](../src/core/data/normalizePlayer.ts), [PlayerConfig](../src/core/data/normalizePlayer.ts), [PlayerTuning](../src/config/player.ts) — [normalizePlayer.ts](../src/core/data/normalizePlayer.ts), [player.ts](../src/config/player.ts).

Player combat tuning (`normalizePlayerConfig` → `applyPlayerTuning`).

| Field | Unit | Meaning |
|-------|------|---------|
| `moveSpeedWu` | px/s | Player locomotion speed in px/s during Defense. |
| `maxHp` | number | Player maximum hit points at night start. |
| `bodyRadiusWu` | px | Arcade physics circle radius in world px. |
| `meleeWindupMs` | ms | Boot-required `meleeWindupMs`; see normalize* and combat code for usage. |
| `meleeActiveMs` | ms | Boot-required `meleeActiveMs`; see normalize* and combat code for usage. |
| `meleeFxStartMs` | ms | Required. Delay from player melee **windup start** until swipe VFX. `0` = first windup frame. |
| `meleeFxDurationMs` | ms | Optional. Target player slash fade length. **Omit** → default fade at `meleeActiveMs`. When set, fade timeline matches target (faster/slower vs default). |
| `meleeRecoveryMs` | ms | Boot-required `meleeRecoveryMs`; see normalize* and combat code for usage. |
| `meleeStrikeRangeWu` | px | Px reach of player melee swipe centerline. |
| `meleeEngageTargetRadiusWu` | px | Px enemy proximity required to allow melee engage. |
| `meleeActivationSlackWu` | WU | WU subtracted when deriving autoAttackMeleeRange. |
| `meleeArcDeg` | deg | Player melee arc width in degrees. |
| `meleeDamage` | number | Player melee hit damage per connect. |
| `critChancePct` | percent | Chance a player-dealt hit crits (melee, ranged, spells, their procs and DoT ticks); 0 disables crits and the total is clamped at 100. |
| `critDamagePct` | percent | Extra damage a crit deals, in percent (50 → ×1.5). Thorns and untagged damage never crit. |
| `meleeKnockbackWu` | knockback strength | Knockback impulse strength for player melee. |
| `rangedWindupMs` | ms | Boot-required `rangedWindupMs`; see normalize* and combat code for usage. |
| `rangedActiveMs` | ms | Boot-required `rangedActiveMs`; see normalize* and combat code for usage. |
| `rangedRecoveryMs` | ms | Boot-required `rangedRecoveryMs`; see normalize* and combat code for usage. |
| `rangedDamage` | number | Player bow shot damage. |
| `rangedMaxRangeWu` | px | Maximum player ranged shot distance in px. |
| `rangedKnockbackWu` | knockback strength | Knockback impulse for player ranged hits. |
| `projectileSpeedWu` | px/s | Projectile travel speed in px/s. |
| `autoAttackRangedRange` | px | Px range for automatic ranged target acquisition. |
| `targetTapRadiusWu` | px | Px pick radius for manual enemy tap targeting. |
| `playerHitInvulnMs` | ms | Ms of invulnerability after player takes damage. |
| `nightSpawnInvulnMs` | ms | Ms invulnerability immediately after Defense spawn. |
| `endlessPanelDefaultConcurrent` | count | Initial concurrent enemy cap in endless UI. |

- `autoAttackMeleeRange` — px; derived at boot from meleeStrikeRange, meleeEngageTargetRadius, and meleeActivationSlackWu (not stored in JSON).

**Derived at boot (not in JSON):** `autoAttackMeleeRange` = `meleeStrikeRangeWu` + `meleeEngageTargetRadiusWu` − `meleeActivationSlackWu`.

---

## spells.json

**TypeScript:** [SpellsFileInput](../src/core/data/normalizeSpells.ts), [SpellDefinition](../src/content/spells.ts) — [normalizeSpells.ts](../src/core/data/normalizeSpells.ts), [spells.ts](../src/content/spells.ts).

Root object requires a `spells` array (non-empty): `{ "spells": [ ... ] }`.


### Boot-validated spell fields (`normalizeSpellCatalog`)

| Field | Meaning |
|-------|---------|
| `spells` | Root array of spell rows; must be non-empty at Boot. |
| `id` | Unique string spell id used in save spell bar and casting. |
| `mechanicType` | Selects cast pipeline and which numeric fields are required. |
| `swingRangeWu` | WU melee swing reach for swing and tracking_swing types. |
| `swingArcDeg` | Swing arc width in degrees. |
| `swingFxSizePx` | Display size in px (width and height) of the swing slash sprite for swing and tracking_swing types. |
| `baseDamage` | Damage per hit (or total channel budget for channeled) before spell damage mult; required for every damaging mechanic (projectile, projectile_aoe, tracking_projectile, swing, tracking_swing, cone, channeled_cone, blast, channeled, instant_targeted, totem). |
| `projectileSpeedWu` | Projectile travel speed in px/s; required for projectile, projectile_aoe, tracking_projectile and totem rows (no hidden speed default). |
| `projectileMaxTravelWu` | Maximum projectile travel in WU; required for projectile mechanics and totem bolts. Authored per spell — no player-range fallback. |
| `groundTargetMaxRangeWu` | Cast/aim range in WU; required on every ground-target and instant_targeted row. Authored per spell — no global fallback. |
| `healAmount` | HP restored by heal mechanic rows (channeled heals spread it over the channel). |
| `burstBlastDamageScale` | Splash damage multiplier on instant_targeted rows that have blastRadiusWu: splash = burstDamage (or baseDamage when no burst) × this. |
| `requiresBurningTarget` | Optional boolean on instant_targeted rows. When true, the burst and its splash run only if the primary target is already burning before the hit lands; the hit's own burn never opens them. |
| `coneRangeWu` | WU cone length for cone and channeled_cone types. |
| `coneArcDeg` | Cone arc width in degrees. |
| `blinkDistanceWu` | Attempted blink travel distance in WU. Blink only needs a clear landing point, so it can pass over obstacles on the way. |
| `blinkResolveBinarySearchIterations` | Binary search steps for partial blink path resolution. |
| `blinkPartialMoveEpsilonWu` | Minimum WU travel to treat blink as having moved. |
| `blinkEdgeInsetWu` | WU the blink landing point is kept inside the field edges. |
| `dashDistanceWu` | Attempted dash travel distance in WU; the dash stops in front of the first solid blocker on its path. Dash uses the same blockers as running (obstacles, structures, ice walls, the wall face) and does not stop for enemies. |
| `dashDurationMs` | Time in ms the hero glides to the dash landing point. |
| `dashResolveBinarySearchIterations` | Binary search steps for partial dash path resolution. |
| `dashPartialMoveEpsilonWu` | Minimum WU travel to treat a partial dash as having moved. |
| `dashEdgeInsetWu` | WU the dash landing point is kept inside the field edges. |
| `castWhileMoving` | Optional boolean. When true, the windup keeps the hero moving: the stick does not cancel it, and a moving hero plays the walk clip at `castMoveSpeedPct` of normal speed. |
| `castMoveSpeedPct` | Move speed percent in (0, 100] while a `castWhileMoving` windup walks; required with `castWhileMoving: true`. |
| `iceWallDistanceWu` | WU offset where ice wall is placed ahead of caster. |
| `iceWallDurationMs` | Duration in ms before ice wall despawns. |
| `iceWallBlockGapWu` | WU spacing between the three ice wall blocks. |
| `iceWallBlockSizeWu` | WU display and collider size of each ice wall block. |
| `totemDurationMs` | Duration in ms a summoned totem keeps firing before it despawns. |
| `totemFireIntervalMs` | Milliseconds between the summoned totem's bolts. |
| `totemRangeWu` | WU radius a summoned totem looks for targets in. |
| `shadowformDurationMs` | Buff duration in ms for shadowform mechanic type. |
| `shadowformMoveSpeedMult` | Player speed multiplier while shadowform buff is active. |
| `shadowformDamageTakenMult` | Incoming damage multiplier in [0,1] while buffed. |
| `shadowformAggroRadiusMult` | Enemy aggro radius multiplier in [0,1] while buffed. |
| `shieldDurationMs` | ms | Buff duration for the shield mechanic type (Lightning Shield); after it ends the armour and the retaliation are gone. |
| `shieldArmour` | armour | Flat armour the shield buff adds while it holds, on the same curve as gear armour. |
| `shieldCharges` | count | Melee hits the shield answers; each spent charge shocks and stuns the attacker. |
| `shieldStunMs` | ms | Stun applied to the melee attacker per spent shield charge. |
| `shieldShockDamage` | damage | Optional lightning damage the shield deals back to the attacker when a charge is spent; 0 or omitted means the charge only stuns. |
| `drainHealPct` | % | Share of the HP a channeled cone actually removes that heals the caster, so a cast that hits nothing heals nothing; 0 or omitted means no heal. |
| `curseMs` | ms | Curse length an instant_targeted row applies on its hit; set it with `curseDamageTakenPct`. |
| `curseDamageTakenPct` | % | Extra damage the cursed enemy takes from every hit while the curse holds, as a percent (25 = 25% more); needs `curseMs`. |
| `frostArmorDurationMs` | Frost Armor (Flash Freeze Guard) shell duration in ms. |
| `frostArmorCharges` | Melee hits absorbed before Shatter (frost_armor row). |
| `frostArmorAbsorbMaxHpPct` | Per-charge absorb as percent of max HP at cast (frost_armor). |
| `knockback` | Direct hit knockback impulse where required by mechanic. |
| `blastKnockback` | Radial knockback on blast or AoE detonation. |
| `chainKnockback` | First target knockback on chain_lightning. |
| `chainHopKnockback` | Knockback applied on each chain lightning hop. |
| `chainLightningHops` | Maximum extra targets after the first chain hit. |
| `chainLightningHopRangeWu` | WU maximum distance between chain hops. |

### Runtime spell row fields (not in boot parity CI)

Runtime/UI fields (name, castMs, icons, assets, onHit effects, etc.) are authored per row but not listed in the boot parity set—see `SpellDefinition` in `src/content/spells.ts`. `castUninterruptible: true` marks a windup a stick/aim change cannot cancel (Swing's 0.15 s cast); such a spell is not treated as "requires stationary", so auto-cast may start it while the player moves. `castWhileMoving: true` (Shadow Bolt) does the same and also keeps the hero walking: movement continues at `castMoveSpeedPct` of normal speed with the walk clip, and the cast resolves when its windup ends.

For **channeled** and **channeled_area** ground zones, `baseDamage` is the **total damage budget over the channel** (before spell damage mult); tick damage splits that budget evenly across channel ticks (`channelMs` / `channelTickMs`, minimum one tick), with any remainder on the final tick. `burstDamage` remains a separate one-shot. Post-channel **linger** DoT uses `onHit.dotDps`, not `baseDamage`. **channeled_cone** strikes `channelMs / channelTickMs` times (minimum one).

#### `damageType` (string; required on damaging spells)

Hit-flash tint and DoT damage type when the spell deals damage. Allowed values: `impact`, `fire`, `frost`, `lightning`, `water`, `shadow`, `arcane`. There is no default type in gameplay — every damage path must pass an explicit type. Omit on pure heals; non-damaging buffs/movement (`shadowform`, `blink`, `dash`) may set `impact` for metadata only.

`poolSchool` (optional) is the town spell-pool filter family (`physical`, `fire`, `frost`, `lightning`, `shadow`, `arcane`, `heal`) when it should not follow `damageType`. Shadowform sets `shadow` and keeps `damageType: impact`. Water Totem sets `frost` and keeps `damageType: water`.

Allowed enum tokens (spell damage type): `impact` (melee, enemy projectiles, Rend), `fire` (bolts, novas, bombs, combustion), `frost` (ice, cold cone, blizzard, roots), `lightning` (lightning bolt, chain lightning), `water` (water totem), `shadow` (Deathless, Necrotic Bloom) and `arcane` (Stolen Frame).

Hit-flash timing and per-family `colorFade` / `alphaFade` live in `public/data/hit-flash.json` (`applyHitFlashConfig`); `damageType` maps to its presentation family (`impact` → `physical`) and selects that `families` entry.

### Mechanic-specific boot validation (reference only)

| mechanicType | Extra required numeric fields |
|----------------|------------------------------|
| swing, tracking_swing | baseDamage, swingRangeWu, swingArcDeg, swingFxSizePx, knockback |
| cone, channeled_cone | baseDamage, coneRangeWu, coneArcDeg, knockback |
| blink | blinkDistanceWu, blinkResolveBinarySearchIterations, blinkPartialMoveEpsilonWu, blinkEdgeInsetWu |
| dash | dashDistanceWu, dashDurationMs, dashResolveBinarySearchIterations, dashPartialMoveEpsilonWu, dashEdgeInsetWu (no knockback fields) |
| ice_wall | iceWallDistanceWu, iceWallDurationMs, iceWallBlockGapWu, iceWallBlockSizeWu |
| totem | baseDamage, projectileSpeedWu, projectileMaxTravelWu, totemDurationMs, totemFireIntervalMs, totemRangeWu, knockback |
| buff | shadowformDurationMs (generic buff duration); shadowform row also needs shadowform*Mult fields; frost_armor row needs frostArmor* fields plus baseDamage, blastRadiusWu, blastKnockbackWu for Shatter |
| projectile | baseDamage, knockback |
| projectile_aoe | baseDamage, knockback, blastKnockback |
| tracking_projectile | baseDamage, knockback; chain_lightning row also needs chain* fields |
| blast | baseDamage, blastKnockback |
| instant_targeted | baseDamage, knockback; blastKnockback when blastRadius or burstDamage; burstBlastDamageScale when blastRadiusWu |
| heal | healAmount (no knockback fields) |
| channeled | baseDamage (no knockback fields) |
| channeled_area | no knockback fields |

Shadowform multipliers are also applied globally via `shadowformMechanicsFromCatalog` (formerly `spell-mechanics.json`).

---

## defense-maps.json

**TypeScript:** [DefenseMapsFileInput](../src/core/data/normalizeDefenseMaps.ts), [DefenseMapInput](../src/core/data/normalizeDefenseMaps.ts), [DefenseMapsRegistry](../src/core/data/normalizeDefenseMaps.ts), [DefenseMapDef](../src/core/data/normalizeDefenseMaps.ts) — [normalizeDefenseMaps.ts](../src/core/data/normalizeDefenseMaps.ts).

| Field | Meaning |
|-------|---------|
| `defaultMapId` | Map id used when none is selected for Defense. |
| `maps` | Array of defense map definitions for night field layout. |

Each map:

| Field | Meaning |
|-------|---------|
| `id` | String identifier for a map or spell content row. |
| `field` | Nested object describing playable tile grid size. |
| `cols` | Tile column count for defense field (>= 1). |
| `rows` | Tile row count for defense field (>= 1). |
| `obstacles` | Array of static obstacle placements on the field. May be empty for an open field. |
| `art` | Optional ordered ground-art layers and wall gate for this map. Omitted maps use the shared ground and wall band. |
| `gameplay` | Optional per-map gameplay switches. Omitted keys keep the shared night rules: waves walk in from the south, the hero starts at the field centre, enemies walk to the wall at their own column, any wall hit costs wall HP, the wall stands on the north edge. |
| `enemySpawn` | Inside `gameplay`: where night bodies enter. `"south"` (shared road band), `"sides"` (past the left and right field edges, out of camera, so they walk in along the road), or `"roads"` (the same two side edges plus the top edge, down the vertical road). |
| `playerStart` | Inside `gameplay`: where the hero starts. `"center"` (field middle) or `"gate"` (beside the gate, on the field side of the wall). |
| `wallTarget` | Inside `gameplay`: where an enemy walks when it is not chasing the hero or a risen zombie. `"own-column"` heads for the wall above the enemy, `"gate"` heads for the nearest point of the gate span, so the crowd spreads across the gate. Target priority is unchanged. |
| `gateOnlyWallDamage` | Inside `gameplay`: when true, only hits that land inside the gate span take wall HP. An enemy beside the gate aims at the nearest point of the gate, so it keeps walking instead of swinging at stone. |
| `wallSide` | Inside `gameplay`: the field edge the wall band stands on. `"north"` (the shared edge) or `"south"`, which puts the band on the bottom edge, so the crowd walks down the field to reach it and the hero starts just north of the gate. |
| `noWall` | Inside `gameplay`: when true, the map draws no wall band, wall HP cannot end the run, and raiders hunt the hero instead of sieging a wall. |

Each obstacle:

| Field | Meaning |
|-------|---------|
| `tileX` | Obstacle tile column index on defense grid. |
| `tileY` | Obstacle tile row index on defense grid. |
| `textureKey` | Obstacle texture key validated against OBSTACLE_TEXTURE in assets. |

Each map `art` entry is an ordered tile program; a map can bend, fork or widen by adding layers, with no code change:

| Field | Meaning |
|-------|---------|
| `layers` | Ordered array of `scatter`, `strip` and `place` layers. Scatter draws under ground decor; strip and place draw over decor, in array order. |
| `overlays` | Optional array of stretched decals drawn over every layer, in array order: junction corners, gutters, rut arcs. |
| `gate` | Optional north-wall gate object `{ textureKey, tilesWide }`; omitted means no gate. |
| `textureKey` | Gate set key validated against WALL_GATE_SETS in assets (inside `gate`). |
| `tilesWide` | Gate width in wall tiles (inside `gate`); the `night-road` gate spans 4. |

Each `layers` entry has a `kind` and the fields for that kind:

| Kind | Fields |
|------|--------|
| Scatter | `area` `{ x, y, w, h }` in whole field tiles, `textureKeys` (1-8 ground keys validated against GROUND_TILE_ASSETS). Variants rotate in 90° steps when there is more than one key. Good for the floor or a dirt plaza; it hides the 64 px repeat with a deterministic per-tile hash. |
| Strip | `axis` (`"v"` or `"h"`), top-left `x`/`y`, `lengthTiles`, `widthTiles` (whole tiles; `x`/`y` may be fractional to centre an even-width lane), `textureKeys` (1-8 ground keys). Optional `edgeTextureKeys` (1-8 shoulder keys; drawn on both long sides, mirrored, and their outside grass fringe rotates with the axis). Each shoulder tile carries the grass fringe cut partway into the same 64 px tile, the fringe returns to the same depth at the tile's top and bottom rows, and the per-row key is hashed, so a lane's edge wanders inside the tile and joins the next row without a step or a square corner. Also `tracksTextureKey` (a transparent rut overlay stretched along the centre), `tracksSpanTiles` and `tracksGapTiles` (split the ruts into worn segments with bare gaps instead of one continuous pair). The optional edge and track fields need `widthTiles >= 3`; `tracksGapTiles` needs `tracksSpanTiles`. |
| Place | `tiles`: explicit `{ x, y, textureKey, angle, flipX, flipY }` rows. `angle` is 0, 90, 180 or 270; the flips are optional booleans. Good for junctions, decals and hand-painted shapes. |

A bend or fork is several overlapping strips: a shoulder tile is suppressed when the tile outside it is covered by another strip, and that cell falls back to a surface tile, so crossings and joins stay clean instead of showing grass through the lane. A plaza is a wide short strip or a scatter layer. A `place` layer's `x`/`y` may be fractional. Texture keys inside layers are validated against GROUND_TILE_ASSETS. With no scatter layer (including an empty `layers` array) the shared floor is drawn underneath the strips/places; with no `art` block the map uses the shared floor and wall band.

Layer fields, by kind:

| Field | Meaning |
|-------|---------|
| `kind` | Layer kind: `scatter` (under decor), `strip` or `place` (both over decor). |
| `area` | Scatter rectangle object with integer tile coordinates and a positive size. |
| `x` | Tile column of the layer's top-left corner; a strip or place tile may use a fraction. |
| `y` | Tile row of the layer's top-left corner; a strip or place tile may use a fraction. |
| `w` | Scatter area width in whole field tiles (positive integer). |
| `h` | Scatter area height in whole field tiles (positive integer). |
| `textureKeys` | Array of 1-8 ground tile keys for a scatter area or strip surface. |
| `axis` | Strip direction, `"v"` for vertical or `"h"` for horizontal. |
| `lengthTiles` | Strip length along its axis in whole tiles (positive integer). |
| `widthTiles` | Strip width across its axis in whole tiles; edges and tracks need at least 3. |
| `edgeTextureKeys` | Optional 1-8 shoulder tile keys drawn on both long sides of a strip; the outside fringe is mirrored. |
| `tracksTextureKey` | Optional transparent rut overlay stretched along a strip's centre. |
| `tracksSpanTiles` | Optional rut segment length in whole tiles; without it the ruts span the whole strip. |
| `tracksGapTiles` | Optional bare gap between rut segments in whole tiles (default 0); needs `tracksSpanTiles`. |
| `tiles` | Place layer array of explicit tile objects with `x`, `y` and `textureKey`. |
| `angle` | Place tile rotation in degrees: 0, 90, 180 or 270 (optional, default 0). |
| `flipX` | Place tile optional horizontal mirror boolean. |
| `flipY` | Place tile optional vertical mirror boolean. |
| `textureKey` | Ground tile key for one place tile, validated against GROUND_TILE_ASSETS. |
| `tilesWide` | Gate width in wall tiles (positive integer, inside `gate`). |

Each `overlays` entry is a decal stretched over the field, independent of the layer grid:

| Field | Meaning |
|-------|---------|
| `textureKey` | Ground tile key validated against GROUND_TILE_ASSETS; its alpha shows the dirt, stones or ruts. |
| `cx` | Decal centre column in field tiles (may be fractional). |
| `cy` | Decal centre row in field tiles (may be fractional). |
| `widthTiles` | Decal width in tiles (positive, may be fractional). |
| `heightTiles` | Decal height in tiles (positive, may be fractional). |
| `angle` | Optional rotation in degrees: 0, 90, 180 or 270 (default 0). |
| `flipX` | Optional horizontal mirror (a gutter reuses one texture on both shoulders with `flipX`). |
| `flipY` | Optional vertical mirror. |

---

## waves.json

**TypeScript:** [WaveDef](../src/core/data/DataStore.ts), [WaveGroup](../src/core/data/DataStore.ts) — [DataStore.ts](../src/core/data/DataStore.ts).

Top-level keys: **night number** (string) → wave def.

| Field | Meaning |
|-------|---------|
| `rewardGold` | Gold granted to save when the wave night is cleared. |
| `groups` | Spawn groups scheduled relative to night start time, listed in ascending `atMs` for readability (`scheduleWave` arms one timer per body, so order is not load-bearing). |

Each group:

| Field | Meaning |
|-------|---------|
| `atMs` | Ms from defense night start when this spawn group begins. |
| `enemyId` | Key referencing a row in enemies.json. |
| `count` | Number of enemies to spawn in this group. |
| `intervalMs` | Ms between consecutive spawns within the group. |
| `hpMul` | Optional HP multiplier for every enemy in the group (default 1). At `gameplay.json` `waves.eliteHpMul` or more the enemies spawn as "Elite" (nameplate prefix). Prefer a tier row (`grunt_t2`) over a multiplier when the group is meant to be a stronger kind of body. |
| `damageMul` | Optional damage multiplier for every enemy in the group (default 1): scales the enemy's hit (`damage`), wall hit and ranged / charge damage (`combat` keys named `damage` or ending in `Damage`). |

`DataStore.getWaveForNight` uses the exact night key, else the highest defined night ≤ requested, else night `1`. Nights 1–25 are authored; 25 is the current content limit, not a campaign end, so nights 26+ reuse the night-25 wave until more rows exist.

---

## gameplay.json

**TypeScript:** [GameplayTuning](../src/core/data/normalizeGameplay.ts) — [normalizeGameplay.ts](../src/core/data/normalizeGameplay.ts), [gameplay.ts](../src/config/gameplay.ts).

Global rules with no per-row home, loaded with the town data at Boot (`applyGameplay` → `tuning("gameplay")`) and by the economy sim from the bundled copy. Every field is a required number; sections are objects.

### `wall`

| Field | Unit | Meaning |
|-------|------|---------|
| `baseHp` | dimensionless | Town wall max HP on a new save and at wall level 0. |
| `hpPerLevel` | dimensionless | Extra wall max HP per `wall` building level. |

### `nightEnd`

| Field | Unit | Meaning |
|-------|------|---------|
| `winHealHp` | dimensionless | Player HP restored (up to max) after a won night. |

### `waves`

| Field | Unit | Meaning |
|-------|------|---------|
| `eliteHpMul` | dimensionless | Wave group `hpMul` at or above which enemies get the "Elite" name prefix. |

### `spawn`

| Field | Unit | Meaning |
|-------|------|---------|
| `marginXWu` | WU | Horizontal inset from the field edges for random wave spawn points. |
| `southInsetWu` | WU | Distance north of the south field edge where waves spawn. |
| `jitterYWu` | WU | Random vertical spread (±) around the spawn line. |

### `combat`

| Field | Unit | Meaning |
|-------|------|---------|
| `dotTickMs` | ms | Interval between damage-over-time ticks on enemies (`onHit.dotDps` is per second). Each source (spell id, talent, or one item's roll of a proc affix) keeps its own DoT instance and ticks beside the others; a recast of the same source refreshes that instance instead of adding another. A spell's `onHit` burn is scaled by the cast's spell-power multiplier and Kindling when it is applied. |
| `minSlowSpeedMul` | dimensionless | Floor on an enemy's speed multiplier while slowed, however large `slowPct` is. |
| `enemyKnockbackDecayMs` | ms | Exponential decay constant for an enemy's knockback slide. |
| `knockbackWeightBaseline` | dimensionless | Enemy `weight` at which knockback is unscaled; impulse is `strength × baseline / weight`. |
| `enemyProjectileHitSlackPx` | px | Extra radius added to the player hurtbox for enemy projectile hits. |
| `playerProjectileHitSlackPx` | px | Extra radius added to enemy hurtboxes for player projectile hits. |
| `lobOvershootPx` | px | Extra travel past the aim point for lobbed enemy projectiles. |
| `lobMinTravelPx` | px | Minimum travel distance for lobbed enemy projectiles. |

### `audio`

| Field | Unit | Meaning |
|-------|------|---------|
| `playerMeleeSlashVolume` | dimensionless | Volume (0–1) of the player melee swing sound. |
| `enemyMeleeSlashVolume` | dimensionless | Volume (0–1) of enemy melee swing sounds. |
| `fireWhooshVolume` | dimensionless | Volume (0–1) of the fire spell whoosh. |
| `wallSentryVolume` | dimensionless | Volume (0–1) of the Wall Sentry shot cue. |
| `pitchSpoutsVolume` | dimensionless | Volume (0–1) of the Pitch Spouts spray cue. |
| `wallScorpionVolume` | dimensionless | Volume (0–1) of the Wall Scorpion fire cue. |
| `wardStonesVolume` | dimensionless | Volume (0–1) of the Ward Stones proc cue. |
| `witchfireBraziersVolume` | dimensionless | Volume (0–1) of the Witchfire Braziers burst cue. |
| `rallyingCryVolume` | dimensionless | Volume (0–1) of the Rallying Cry trigger cue. |
| `beaconFlareVolume` | dimensionless | Volume (0–1) of the Beacon Flare trigger cue. |
| `coinSpendVolume` | dimensionless | Volume (0–1) of the coin sound when spending gold. |
| `coinGainVolume` | dimensionless | Volume (0–1) of the coin sound when earning gold. |
| `uiPanelVolume` | dimensionless | Volume (0–1) of the town menu open / close sounds (book open / shut). |
| `uiClickVolume` | dimensionless | Volume (0–1) of town menu button clicks and tab switches. |
| `uiSellVolume` | dimensionless | Volume (0–1) of the coin sound when selling an item. |
| `uiEquipVolume` | dimensionless | Volume (0–1) of the equip sound (shop, inventory, night-end panel). |
| `uiUpgradeVolume` | dimensionless | Volume (0–1) of the anvil strike when upgrading a shop. |
| `uiErrorVolume` | dimensionless | Volume (0–1) of the dull thud when an action is refused (not enough gold). |

### `feel`

| Field | Unit | Meaning |
|-------|------|---------|
| `novaFlashDurationMs` | ms | Blast flash duration when the caller gives none (bombs, splash hits). |
| `novaFlashStartAlpha` | dimensionless | Blast flash starting opacity when the caller gives none. |
| `novaFlashScaleEnd` | dimensionless | Blast flash end scale when the caller gives none. |
| `impactTelegraphMs` | ms | How long the ground-AoE impact ring stays after it lands. |
| `chainLightningHoldMs` | ms | Chain lightning bolt hold time; the fade lasts this minus 80 ms (at least 100 ms). |
| `consumableToastHoldMs` | ms | How long a potion/bomb message (e.g. "No enemy in range") stays before fading. |
| `consumableToastFadeMs` | ms | Fade-out duration of that message. |
| `consumableToastRisePx` | px | How far that message rises while fading. |
| `townStatusMs` | ms | How long a town status message shows before the normal status returns. |

---

## wall_defenses.json

**TypeScript:** [WallDefensesConfig](../src/wallDefenses/wallDefenseTypes.ts), [WallDefenseDef](../src/wallDefenses/wallDefenseTypes.ts), [WallDefenseTier](../src/wallDefenses/wallDefenseTypes.ts) — [wallDefenseTypes.ts](../src/wallDefenses/wallDefenseTypes.ts), [wallDefensesConfig.ts](../src/wallDefenses/wallDefensesConfig.ts), [normalizeWallDefenses.ts](../src/core/data/normalizeWallDefenses.ts), [wallDefenses.ts](../src/systems/wallDefenses.ts).

Top-level object: **defense id** → defense. Ids are `wall_sentry`, `pitch_spouts`, `wall_scorpion`, `ward_stones`, `witchfire_braziers`, `rallying_cry`, `scorched_ground` and `beacon_flare`. Every defense is granted automatically by `save.buildings.wall`; the only per-defense save data is the optional `save.wallDefenseChoices` map described at the end of this section.

### Defense entry

| Field | Unit | Meaning |
|-------|------|---------|
| `label` | string | Human-readable defense name shown on the wall upgrade sheet. |
| `count` | dimensionless | Optional emitter count (default 1); sentries and scorpions use 2, one on each side of the gate. |
| `tiers` | array | Ordered tiers; each tier's `level` is the wall level that grants it and levels must strictly increase. |

### Tier fields

Each tier stores its numbers flat on the tier object (normalized into `values` at Boot). Distances are authored WU and scale with `wu()`; cooldowns and durations are ms.

| Field | Unit | Meaning |
|-------|------|---------|
| `level` | dimensionless | Wall level (positive whole number) that grants this tier. |
| `name` | string | Tier name shown on the wall upgrade sheet. |
| `damage` | damage | Base damage of one sentry bolt, pitch pulse, scorpion bolt or brazier pulse. |
| `cooldownMs` | ms | Delay between shots or pulses of this defense. |
| `rangeWu` | WU | Sentry or scorpion targeting reach from its emitter. |
| `reachWu` | WU | Depth band in front of the wall that pitch spouts and braziers hit. |
| `slowPct` | percent | Speed slow applied by a sentry, pitch or Scorched Ground effect. |
| `slowMs` | ms | Duration of the slow and of the pitch damage mark. |
| `aoeRadiusWu` | WU | Blast radius of a scattered sentry bolt, scorpion burst or shatter burst; 0 disables it. |
| `burnTickDamage` | damage | Damage per tick of the pitch burn band; 0 disables the burn. |
| `burnMs` | ms | Duration of the pitch burn band or brazier burn on each enemy. |
| `burnIntervalMs` | ms | Interval between pitch burn band damage ticks. |
| `markBonusPct` | percent | Extra damage Sentry and Scorpion deal to targets marked by pitch. |
| `pierce` | dimensionless | Most enemies one scorpion bolt can hit along its line. |
| `knockbackWu` | WU | Knockback distance for normal enemies (scorpion, ward stones, beacon flare). |
| `bossKnockbackWu` | WU | Reduced knockback distance used against wave elites (the boss-like bodies). |
| `rootMs` | ms | Root duration on enemies hit by a scorpion bolt; 0 disables it. |
| `procChancePct` | percent | Chance on each wall hit for Ward Stones to answer (melee shove or ranged stun). |
| `stunMs` | ms | Stun duration applied to shooters by Ward Stones or to wall-face enemies by Beacon Flare. |
| `bossStunMs` | ms | Reduced stun duration used against wave elites (the boss-like bodies). |
| `burnDps` | damage/s | Damage per second of the brazier burn after its pulse. |
| `triggerEnemies` | dimensionless | Number of enemies at the wall face that triggers Rallying Cry. |
| `buffPct` | percent | Cooldown reduction Rallying Cry gives while its window holds. |
| `buffMs` | ms | Duration of the Rallying Cry cooldown window (once per night). |
| `rows` | dimensionless | Number of ground tile rows in front of the wall painted Scorched Ground. |
| `triggerPct` | percent | Wall HP percent below which Beacon Flare fires (once per night). |

### Upgrade choice (`save.wallDefenseChoices`)

Wall Sentry, Pitch Spouts and Wall Scorpion each have three tiers. By default the highest tier unlocked by `save.buildings.wall` is active. The optional top-level save field `save.wallDefenseChoices` pins an unlocked tier per defense: the key is the defense id and the value is that tier's `level` from this file (for example `{ "wall_sentry": 4 }` for Hamstring Bolts). Older saves omit the field.

`normalizeSave` keeps only known multi-tier defense ids with a whole-number value that matches a tier unlocked at the save's wall level. Unknown ids, single-tier defenses, locked tiers and malformed values are dropped; when nothing valid remains the field is absent. `wallDefenseTierAt` and `activeWallDefensesAtLevel` take the map as an optional last argument, and a choice for a tier that is not unlocked (or does not exist) falls back to the highest unlocked tier.

Switching between unlocked tiers is free: it costs no gold and only changes the stored choice (the gold paid for wall levels still unlocks every tier). A chosen lower tier stays active when the wall rises until the player picks another. `wallDefenseChoiceOptions(id, wallLevel, cfg, choices)` lists `Auto (newest)` first (`level: null`) and then every unlocked tier with a `selected` flag; the wall sheet draws them as tap chips (`PICK TIER`) with each tier's stat summary and an active-tier line. `withWallDefenseChoice(choices, id, level, wallLevel)` returns the updated map for a valid pick; `level: null` or the newest unlocked tier clears that defense's pin (returning `undefined` when no pins remain). Picking the already-active choice changes nothing.

---

## damage-numbers.json

**TypeScript:** [DamageNumbersTuning](../src/config/damageNumbers.ts) — [normalizeDamageNumbers.ts](../src/core/data/normalizeDamageNumbers.ts), [damageNumbers.ts](../src/config/damageNumbers.ts).

Floating combat numbers in Defense (`applyDamageNumbers` → `damageNumbersConfig()`), loaded with the defense data. The font family stays in code with its asset. UI sizes are design px and scale with the UI.

| Field | Unit | Meaning |
|-------|------|---------|
| `enabled` | boolean | Show floating damage and heal numbers at all. |
| `maxActive` | dimensionless | Most numbers on screen at once; the oldest is recycled past this. |
| `aggregateWindowMs` | ms | Hits on the same target and kind within this window merge into one number. |
| `offsetY` | px | Extra vertical offset (design px) for the number spawn point. |
| `anchorHeightFrac` | dimensionless | Numbers spawn this fraction of the sprite height above its centre. |
| `critFill` | string | CSS text colour for player crits, overriding the hit's kind `fill`. |
| `incomingFill` | string | CSS text colour for damage the player takes; those numbers also get a `-` prefix. |
| `styles` | object | One style per kind: physical, fire, frost, lightning, water, shadow, arcane, heal, blocked (all required). |

Each `styles.<kind>`:

| Field | Unit | Meaning |
|-------|------|---------|
| `fill` | string | CSS text colour, e.g. `#ff8a2a`. |
| `stroke` | string | CSS outline colour. |
| `strokeThickness` | px | Outline width in design px. |
| `fontSize` | px | Font size for normal hits, design px. |
| `critFontSize` | px | Font size for crits, design px. |
| `prefix` | string | Optional text before the number (heal uses `+`). |
| `motion` | object | Animation, below. |

Each `motion`:

| Field | Unit | Meaning |
|-------|------|---------|
| `durationMs` | ms | Total lifetime of the number. |
| `fadeStartT` | dimensionless | Fraction of the lifetime (0–1) where the fade-out starts. |
| `driftY` | px | Vertical drift over the lifetime (negative is up). |
| `driftX` | px | Horizontal drift over the lifetime. |
| `popScale` | dimensionless | Peak scale of the spawn pop on normal hits. |
| `popMs` | ms | Duration of the spawn pop. |
| `critPopScale` | dimensionless | Peak pop scale on crits. |
| `flickerHz` | Hz | Optional alpha flicker rate (fire). |
| `jitterPx` | px | Optional random position jitter (lightning). |
| `waveAmp` | px | Optional sideways wave amplitude (water). |
| `waveHz` | Hz | Optional sideways wave frequency. |

---

## buildings.json

**TypeScript:** [BuildingDef](../src/core/data/DataStore.ts) — [DataStore.ts](../src/core/data/DataStore.ts).

Town upgrade defs keyed by building id: `wall` (wall HP), `yard` (Gravewright's Yard, effect `fortifyLevel`: level 1 is bought on its plot in town, levels 2 and 3 from the Fortify screen; its level unlocks Fortify structure types, caps and tiers, see `structures.json`) and the shop levels `trader` / `blacksmith` (bought in the shop panel; per-level effects are `levels` in `shops.json`).

| Field | Meaning |
|-------|---------|
| `maxLevel` | Maximum purchasable upgrade level for this town building. |
| `costByLevel` | Gold cost per upgrade level index in town. |
| `effect` | Effect id applied on upgrade: wallHpMax via GameState (see `GameState` / town menu), shopLevel for trader / blacksmith upgrades (`upgradeShop` in townBuildingMenu.ts), or fortifyLevel for the Yard (`upgradeYard` in `townBuildingMenu.ts`). |

---

## day_activities.json

**TypeScript:** [DayActivitiesConfig](../src/core/data/normalizeDayActivities.ts), [DayActivityDef](../src/core/data/normalizeDayActivities.ts) — [normalizeDayActivities.ts](../src/core/data/normalizeDayActivities.ts).

Day planner activity catalog (`docs/ADVENTURE.md`). Each row is optional daytime content that costs segments of the current calendar day. Daytime fields live on the save as `day`; older saves are not migrated for daytime fields.

| Field | Meaning |
|-------|---------|
| `activities` | Array of activity rows; each row becomes one day planner card. |

Each activity row:

| Field | Meaning |
|-------|---------|
| `id` | Stable activity id; the planner card and commit button use it in their test ids. |
| `kind` | One of `adventure`, `defense`, `menu`, `town`, `shopSession`, `meta`; adventures and defense outings enter an `activeRun` on commit. |
| `label` | Card title shown on the day planner. |
| `segments` | Start segments allowed: subset of `morning`, `afternoon`, `evening`. |
| `exclusive` | When true, the row is hidden outside its listed segments and once the segment is spent. |
| `durationSegments` | Segments charged on commit: 0 instant, 1, 2, or 3 (whole day, morning start only, charges morning and afternoon). |
| `nightMin` | First campaign night the row is listed (inclusive). |
| `nightMax` | Optional last campaign night the row is listed (inclusive); omitted means no cap. |
| `mapSize` | Map size: `none` (town/menu) or `tiny` through `xlarge` (adventure maps). |
| `adventureMapId` | Optional adventure map id for adventure rows. |
| `defenseMapId` | Defense map id from `defense-maps.json` for a `defense` row. |
| `defenseEncounterId` | Encounter id from `day_defense_encounters.json` that supplies the raid wave. |
| `routeId` | Optional route id from the route catalog. |
| `shopId` | Optional `day_shops.json` vendor id for a `shopSession` row; the row needs the shop unlocked and open in the current segment. |
| `requiresAreaId` | Optional area id from `save.adventure.unlockedAreaIds`; the planner hides the row until that area is unlocked. |
| `rewardsProfile` | Optional `day_reward_profiles.json` id. On success, the matching night band replaces reward kinds the band authors. |
| `rewards` | Array of reward lines resolved on completion; each line has a `kind` (`gold`, `loot`, `nightBuff`, `townMaterial`, `unlockShop`, `allyContract`, `permanentUpgrade`, `talentPoint`, `flag`, `unlockArea`, `allySpawnLane`) plus kind-specific keys. A `loot` line rolls `tableId`, or grants `uniqueId` when that key is set. A line may carry `requiresPermanent` (a `permanents.json` id) or `chance` (0 to 1). The line is skipped when the save does not own the permanent or the chance roll misses. |
| `cooldownNights` | Optional cooldown in nights after a commit; the anchor night is stored on the save day. |
| `setsFlagOnComplete` | Optional save flag id set when a non-adventure, non-defense activity completes. |
| `flags` | Optional object of flag gates for the row. |
| `requiresAll` | Inside `flags`: every listed save flag must be set. |
| `requiresAny` | Inside `flags`: at least one listed save flag must be set. |

---

## day_defense_encounters.json

**TypeScript:** [DayDefenseEncountersConfig](../src/core/data/normalizeDayDefenseEncounters.ts), [DayDefenseEncounterDef](../src/core/data/normalizeDayDefenseEncounters.ts) — [normalizeDayDefenseEncounters.ts](../src/core/data/normalizeDayDefenseEncounters.ts).

Daytime defense waves (`reverse_siege` on Market street, `reverse_siege_press` on Lantern lane, and later defense rows). Each encounter is a campaign-style wave plan.

| Field | Meaning |
|-------|---------|
| `encounters` | Array of daytime defense encounter rows. |
| `id` | Stable encounter id referenced by `day_activities.json` `defenseEncounterId`. |
| `wave` | Nested wave plan scheduled by DefenseScene. |
| `rewardGold` | Gold on the nested wave; daytime defense pays activity rewards instead, so this is typically 0. |
| `groups` | Array of spawn groups on the nested wave. |
| `atMs` | Group start delay in milliseconds from raid start. |
| `enemyId` | Enemy id from `enemies.json`. |
| `count` | Bodies spawned in the group. |
| `intervalMs` | Delay between bodies in the group, in milliseconds. |

---

## town_buildings.json

**TypeScript:** [TownBuildingDef](../src/core/data/townBuildingTypes.ts) — [townBuildingTypes.ts](../src/core/data/townBuildingTypes.ts).

Town clickable building actions (`TownBuildingDef`). The isometric art for each building (three tiers) lives in `src/world/townIso/townIsoStageData.ts`; which tier shows is picked in `src/world/townIso/townGrowth.ts` (placeholder thresholds in `src/config/townGrowth.ts`). **Town level and the three growth stages are placeholders, not game numbers:** the level is derived from existing building levels (`wall` + `trader` + `blacksmith`) and nothing is saved for it.

| Field | Meaning |
|-------|---------|
| `label` | Name on the building's town name plate (and in town status messages). |
| `width` | Minimum tap box width in town screen px (the tier sprite usually sets a larger box). |
| `height` | Minimum tap box height in town screen px. |
| `upgradeId` | Optional buildings.json id used when this building opens upgrades. |
| `startsNight` | When true, tapping this building starts a Defense night (debug and legacy fixtures; Gallows Square now uses `opensDayPlanner`). |
| `opensDayPlanner` | When true, tapping opens the day planner on a calendar day; with no `save.day` yet (night 1) the same tap starts the night. |
| `opensSpellBar` | When true, opens the town spell bar sort panel. |
| `opensEndlessMode` | When true, opens the endless enemy training panel. |
| `opensWavePlanner` | When true, opens the custom wave planner panel. |
| `opensFortify` | When true, opens Fortify (the daytime build screen). With an `upgradeId` (the Yard) the first tap builds level 1 once `structures.json` `yardUnlockNight` is reached; until then the plate is locked. |
| `opensSaveMenu` | When true, opens the manual save-slot menu. |
| `opensTraitwright` | When true, opens the Traitwright's Hall (salvage an item to learn its trait, imprint a learned trait onto another bag item for gold). |
| `opensShop` | Opens a shop from `shops.json`: trader (random daily stock) or blacksmith (fixed catalogue). |

---

## town_layout.json

**TypeScript:** [TownLayoutInput](../src/core/data/normalizeTownLayout.ts) → [TownLayoutDef](../src/core/data/townBuildingTypes.ts) — [normalizeTownLayout.ts](../src/core/data/normalizeTownLayout.ts), [townBuildingTypes.ts](../src/core/data/townBuildingTypes.ts).

| Field | Meaning |
|-------|---------|
| `buildingDisplayScale` | Extra size multiplier for town building sprites on top of the isometric town scale (>= 1; normally 1). |
| `slots` | Array of town building placements on the town map. |

Each slot:

| Field | Meaning |
|-------|---------|
| `buildingId` | Key referencing town_buildings.json for this slot. |
| `x` | Horizontal position of the building's foot (the bottom corner of its isometric tile) in town screen px. |
| `y` | Vertical position of the building's foot in town screen px. Each art tier adds its own offset. |

---

## adventure-maps.json

**TypeScript:** [AdventureMapsConfig](../src/core/data/normalizeAdventureMaps.ts), [AdventureMapDef](../src/core/data/normalizeAdventureMaps.ts) — [normalizeAdventureMaps.ts](../src/core/data/normalizeAdventureMaps.ts).

Adventure map catalog (`docs/ADVENTURE.md`). Each row carries the map id, place name, named zones, stage layout and optional backdrop art.

| Field | Meaning |
|-------|---------|
| `maps` | Array of adventure map rows; each row is one explorable daytime map. |
| `id` | Stable map id (`adv-*`) referenced by activities, routes and encounters. |
| `locationLabel` | Fixed player-facing place name shown in quests and travel UI. |
| `spawnZones` | Array of named spawn zone id strings; encounter groups reference a zone by name. |
| `zonePositions` | Optional object mapping each spawn zone id to a normalized stage point `{ x, y }` (each 0..1); keys must exist in `spawnZones`. |
| `playerStart` | Optional hero start point `{ x, y }`, normalized 0..1 on the stage. |
| `props` | Optional array of solid stage props `{ x, y, w, h }`, normalized 0..1; each prop must stay inside the stage. |
| `ground` | Optional stage fill colour as `#rrggbb`. |
| `accent` | Optional outline, trail and prop stroke colour as `#rrggbb`. |
| `artImage` | Optional backdrop image path under `public/`; the stage draws the map ground colour when the texture has not loaded. |
| `tileset` | Optional 4×4 Wang tileset WebP (32×32 tiles) under `public/assets/adventure/tilesets/`. |
| `propSprites` | Optional list of map-object prop WebP paths under `public/assets/adventure/props/`. |
| `size` | Optional world size in tiles `{ cols, rows }`, each an integer 8..96. Omitted maps use the on-screen stage. |
| `trails` | Optional trail polylines; each has at least two normalized points. |
| `landmarks` | Optional set-piece landmarks `{ sprite, x, y, w, h, solid?, poi? }`: normalized position, pixel size 24..400, optional solid collision, and optional `poi: true` to highlight the landmark on the multi-screen minimap. |
| `entries` | Optional named entry points for arriving from a linked map, as normalized points. |
| `exits` | Optional walk-through exit zones `{ x, y, w, h, toMap, toEntry?, label? }` in normalized coordinates. |
| `actorScale` | Optional actor scale, 0.25..1 (default 1). Scales adventure actors, projectiles, combat FX and gameplay distances and speeds relative to the terrain; the terrain itself is unchanged. Name and HP plates never shrink below 0.6. Resets to 1 when the adventure ends. |
| `trailWidth` | Optional trail width multiplier, 0.4..1.5 (default 1). Scales the baked Wang road/lane width and node radius for tighter town alleys or wider avenues. |
| `buildingBlocks` | Optional array of tile-aligned `{ col, row, cols, rows }` solid building blocks. Paints as continuous upper Wang rooftop terrain on the baked ground, generates exact obstacle hitboxes, and draws block footprints on the minimap. |

---

## adventure_routes.json

**TypeScript:** [AdventureRoutesConfig](../src/core/data/normalizeAdventureRoutes.ts), [AdventureRouteDef](../src/core/data/normalizeAdventureRoutes.ts) — [normalizeAdventureRoutes.ts](../src/core/data/normalizeAdventureRoutes.ts).

Multi-map adventure routes (`docs/ADVENTURE.md`). Map legs and travel beats alternate in each route.

| Field | Meaning |
|-------|---------|
| `routes` | Array of route rows; each row describes one multi-map journey. |
| `id` | Stable route id (`route_*`) referenced by an activity `routeId`. |
| `legs` | Ordered array of legs; map legs and travel beats alternate. |
| `adventureMapId` | Map leg field: adventure map id from `adventure-maps.json`. |
| `locationLabel` | Map leg field: place name shown on the travel card. |
| `objective` | Optional map leg field: objective text shown to the player. |
| `travel` | Travel beat object placed between two map legs. |
| `label` | Travel beat field: caption text shown on the interstitial card. |
| `kind` | Travel beat field: `cutscene` (default), `menu`, or `townGate`. |

---

## adventure_encounters.json

**TypeScript:** [AdventureEncountersConfig](../src/core/data/normalizeAdventureEncounters.ts), [EncounterDef](../src/core/data/normalizeAdventureEncounters.ts) — [normalizeAdventureEncounters.ts](../src/core/data/normalizeAdventureEncounters.ts).

Per-map encounter rows (`docs/ADVENTURE.md`). Enemy ids are authored keys from `enemies.json`.

| Field | Meaning |
|-------|---------|
| `encounters` | Array of encounter rows; each row is one authored map fight. |
| `id` | Stable encounter id (`enc_*`) referenced by map and route content. |
| `adventureMapId` | Adventure map id from `adventure-maps.json` that this encounter loads. |
| `objective` | Objective object with `kind` and kind-specific parameters. |
| `kind` | Objective kind: `clearGroups`, `reachExit`, `interact`, `escortHp`, `surviveSec`, or `boss`. |
| `bossEnemyId` | Enemy id from `enemies.json` defeated to win a `boss` objective. |
| `exitZone` | Map zone id the player must reach for `reachExit` or `escortHp`; required for `reachExit`. |
| `interactables` | Array of interactable id strings that must be triggered for `interact`; chest ids fill in when omitted. |
| `durationSec` | Seconds the player or escort must survive; required for `surviveSec`, optional timer for `escortHp`. |
| `escortHp` | Escort max HP for `escortHp`; required for that objective kind. |
| `groups` | Array of spawn group rows for the encounter. |
| `atSec` | Seconds after encounter start when the group spawns. |
| `enemyId` | Authored enemy id from `enemies.json`; no runtime tier retargeting. |
| `count` | Number of enemies in the spawn group (omitted defaults to one). |
| `spawn` | Optional spawn placement object for the group. |
| `zone` | Spawn zone id from the map's `spawnZones` list. |
| `trigger` | Optional trigger id (loot or group), e.g. `interact` or `lanternPostsLit`. |
| `elite` | Optional per-group elite modifier object. |
| `hpMul` | Elite HP multiplier applied to the group. |
| `affix` | Elite affix id applied to the group. |
| `chests` | Array of interactable chest rows with id, loot and trigger. |
| `loot` | Loot bundle object with `tableId`, `rolls` and `level`. |
| `tableId` | Loot table key from `loot.json`; `check:data` checks it against `tables`. |
| `rolls` | Number of loot rolls from the table. |
| `level` | Fixed loot roll level for the bundle. |
| `lootOnComplete` | Loot bundle granted when the encounter objective completes. |
| `interactionPoints` | Optional map of trigger, chest, marking or exit-zone id to `{ x, y, label? }`, where `x`/`y` are 0..1 map fractions of the spot the hero must stand near to use it and `label` overrides the button text. |

---

## adventure_random_events.json

**TypeScript:** [AdventureRandomEventsConfig](../src/core/data/normalizeAdventureRandomEvents.ts), [AdventureRandomEventDef](../src/core/data/normalizeAdventureRandomEvents.ts) — [normalizeAdventureRandomEvents.ts](../src/core/data/normalizeAdventureRandomEvents.ts).

Optional random event pool for adventures (`docs/ADVENTURE.md`). Each adventure run rolls once at about 25%; a hit labels the Adventure HUD and applies the row's gameplay effect.

| Field | Meaning |
|-------|---------|
| `events` | Array of random event rows; each row is one possible event. |
| `id` | Stable event id such as `ambush` or `shrine_choice`. |
| `activityId` | Day activity id that gates the event pool. All 14 shipped adventures have at least one row. |
| `kind` | Effect kind: `ambush` (extra spawn), `shrine` (night buff), or `cache` (loot roll). Omitted kinds are inferred from the id. |
| `enemyId` | Enemy id spawned by an `ambush` row. |
| `count` | Number of ambush enemies to spawn. |
| `buffId` | Night buff id granted by a `shrine` row. |
| `tableId` | Loot table rolled by a `cache` row. |
| `rolls` | Number of cache loot rolls. |

---

## day_reward_profiles.json

**TypeScript:** [DayRewardProfilesConfig](../src/core/data/normalizeDayRewardProfiles.ts), [DayRewardProfileDef](../src/core/data/normalizeDayRewardProfiles.ts) — [normalizeDayRewardProfiles.ts](../src/core/data/normalizeDayRewardProfiles.ts).

Night-band reward bundles (`docs/ADVENTURE.md`) referenced by activity `rewardsProfile`. On success, a matching band replaces reward kinds the band authors; other activity reward kinds still apply.

| Field | Meaning |
|-------|---------|
| `profiles` | Array of reward profile rows; each row groups night bands. |
| `id` | Stable profile id referenced by an activity `rewardsProfile`. |
| `bands` | Array of night bands with their resolved reward lines. |
| `nightMin` | First campaign night where the band applies (inclusive). |
| `nightMax` | Last campaign night where the band applies (inclusive). |
| `rewards` | Array of reward lines granted by the band. |
| `kind` | Reward line kind, e.g. `gold`, `loot`, `nightBuff`, `permanentUpgrade`, `unlockShop`. |
| `amountNightScale` | Gold multiplier per campaign night (`save.night` times this value). |
| `tableId` | Loot table key from `loot.json`; `check:data` checks it against `tables`. |
| `uniqueId` | Named unique from `items.json` granted by a `loot` line instead of a table roll. |
| `rolls` | Number of loot rolls from the table. |
| `shopId` | Day shop id from `day_shops.json` unlocked by an `unlockShop` line. |
| `chance` | Optional probability in the 0 to 1 range for the reward line. |
| `buffId` | Night buff id from `night_buffs.json` granted by a `nightBuff` line. |
| `durationNights` | Nights the granted night buff lasts. |
| `requiresPermanent` | Optional `permanents.json` id; the reward line is skipped when the save does not own it. |

---

## quests.json

**TypeScript:** [QuestsConfig](../src/core/data/normalizeQuests.ts), [QuestDef](../src/core/data/normalizeQuests.ts) — [normalizeQuests.ts](../src/core/data/normalizeQuests.ts).

Quest chains and step rows (`docs/ADVENTURE.md`). `check:data` requires an expiry and an `activate` value on every quest.

| Field | Meaning |
|-------|---------|
| `quests` | Array of quest rows; each row is one quest chain. |
| `id` | Stable quest id (`quest_*`) used as the save progress key. |
| `label` | Player-facing quest title. |
| `giver` | Town building id from `town_buildings.json`, or `evening_board`. |
| `nightMin` | First campaign night the quest is offered (inclusive). |
| `nightMax` | Last campaign night the quest is offered (inclusive). |
| `expiresAfterNights` | Won-night days before expiry; use this or `expiresAtNight`. |
| `expiresAtNight` | Inclusive last campaign night before expiry; use this or `expiresAfterNights`. |
| `expiresOnAbandon` | Optional true flag: abandoning a linked activity expires the quest. |
| `prerequisiteQuestIds` | Quest ids that must be completed before this quest is available. |
| `requiresFlags` | Save flag ids that must be set before this quest is offered. |
| `chainId` | Optional chain grouping id such as `chain_trade` or `chain_delve`. |
| `chainRole` | Optional spine role: `short`, `long`, or `capstone`. |
| `activate` | `story` (auto-active on town enter) or `side` (needs Accept). |
| `setsFlagOnComplete` | Save flag id set on completion; must use the `quest_` prefix. |
| `steps` | Linear array of quest step rows. |
| `kind` | Step kind such as `completeActivity`, `eveningTurnIn` or `deliverItem`. |
| `activityId` | Day activity id required by a `completeActivity` step. |
| `itemId` | Gear base, unique or trait id required by a `deliverItem` step. |
| `materialId` | Town material id required by a `deliverMaterial` step. |
| `qty` | Material count required by a `deliverMaterial` step. |
| `flagId` | Save flag id required by a `collectFlag` step. |
| `objective` | Player-facing objective text for the step. |
| `segments` | Segments where the step can be turned in. |
| `rewards` | Array of reward lines granted when the step advances. |
| `amount` | Gold reward amount for the reward line. |
| `shopId` | Day shop id from `day_shops.json` unlocked by an `unlockShop` line. |

---

## night_buffs.json

**TypeScript:** [NightBuffsConfig](../src/core/data/normalizeNightBuffs.ts), [NightBuffDef](../src/core/data/normalizeNightBuffs.ts) — [normalizeNightBuffs.ts](../src/core/data/normalizeNightBuffs.ts).

Next-night buff definitions (`docs/ADVENTURE.md`). Each buff id maps to one handler function on defense night start.

| Field | Meaning |
|-------|---------|
| `buffs` | Array of night buff rows; each row defines one buff. |
| `id` | Stable buff id referenced by `save.nightBuffs` and reward lines. |
| `label` | Player-facing buff name shown in UI. |
| `scope` | Scope: `defense`, `adventure`, or `both`; the handler must support it. |
| `durationNights` | Nights the buff lasts before it is removed from the save. |
| `stackRule` | Stacking rule: `replace`, `max`, or `sum`. |
| `handler` | Registered handler id applied when a defense night starts. |

---

## town_materials.json

**TypeScript:** [TownMaterialsConfig](../src/core/data/normalizeTownMaterials.ts), [TownMaterialDef](../src/core/data/normalizeTownMaterials.ts) — [normalizeTownMaterials.ts](../src/core/data/normalizeTownMaterials.ts).

Cap-raise material ids, sources and spend targets (`docs/ADVENTURE.md`).

| Field | Meaning |
|-------|---------|
| `materials` | Array of material rows; each row defines one cap material. |
| `id` | Stable material id stored in `save.materials` stacks. |
| `sources` | Array of source names or activities that grant this material. |
| `spendAt` | Town panel where the material stack is spent. |
| `effect` | What spending one material changes for the save. |

---

## allies.json

**TypeScript:** [AlliesConfig](../src/core/data/normalizeAllies.ts), [AllyDef](../src/core/data/normalizeAllies.ts) — [normalizeAllies.ts](../src/core/data/normalizeAllies.ts).

Support ally combat and contract metadata (`docs/ADVENTURE.md`).

| Field | Meaning |
|-------|---------|
| `allies` | Array of ally rows; each row defines one recruitable ally. |
| `id` | Stable ally id referenced by `save.allies` and reward lines. |
| `displayName` | Player-facing ally name shown on cards and the roster. |
| `defenseSpawn` | Object with `lane` and `offsetWu` for the ally spawn point. |
| `lane` | Defense spawn lane: `north` or `south`. |
| `offsetWu` | Spawn offset in WU from the lane anchor position. |
| `enemyTemplateId` | Enemy id from `enemies.json` reused for ally shell stats. |
| `hpMul` | Ally max HP multiplier on the enemy template. |
| `damageMul` | Ally damage multiplier on the enemy template. |
| `role` | Companion role: `tank`, `healer`, or `trapper`. |
| `ai` | Ally AI routine id. Must match the role: `tankHold`, `fieldHeal`, or `snareLine`. |
| `kit` | Role kit object. Tank kits carry intercept range; healer kits carry heal pulse fields; trapper kits carry snare fields. |
| `interceptRangeWu` | Tank kit: how far from the hero the tank looks for an intercept target. |
| `healAmount` | Healer kit: HP restored to each wounded body in range on a pulse. |
| `healIntervalMs` | Healer kit: milliseconds between heal pulses. |
| `healRangeWu` | Healer kit: heal pulse radius around the healer. |
| `snareRadiusWu` | Trapper kit: snare trigger radius. |
| `snareSlowPct` | Trapper kit: snare slow as a fraction of movement removed (`0.45` = 45% slower). |
| `snareSlowMs` | Trapper kit: how long a snare slow lasts after an enemy steps in. |
| `snareCooldownMs` | Trapper kit: milliseconds between snare drops. |
| `snareLifeMs` | Trapper kit: how long a dropped snare stays on the field. |
| `maxSnares` | Trapper kit: maximum live snares; the oldest snare is retired first. |
| `contractNightsDefault` | Default contract length in nights. |

---

## day_shops.json

**TypeScript:** [DayShopsConfig](../src/core/data/normalizeDayShops.ts), [DayShopDef](../src/core/data/normalizeDayShops.ts) — [normalizeDayShops.ts](../src/core/data/normalizeDayShops.ts).

Segment vendor definitions (`docs/ADVENTURE.md`). Stock tables and roll rules arrive with content work.

| Field | Meaning |
|-------|---------|
| `shops` | Array of day shop rows; each row defines one special vendor. |
| `id` | Stable shop id (`shop-*`) referenced by reward lines and unlocks. |
| `unlock` | Quest id or flag id that can unlock the shop; `unlockShop` rewards also store the shop id in `save.shops.unlockedShopIds`. |
| `segments` | Array of segments where the vendor may appear: `morning`, `afternoon`, `evening`. |
| `title` | Optional player-facing shop title; falls back to the shop id when omitted. |
| `priceMulPct` | Optional price multiplier in percent (100 = base price). |
| `stock` | Array of fixed stock rows rolled once per session. |
| `kind` | Stock row kind: `item` (gear base) or `consumable` (consumable id). |
| `baseId` | Item base id from `items.json` for an `item` stock row. |
| `id` | Consumable id from `consumables.json` for a `consumable` stock row. |
| `qty` | Optional stock quantity per line; defaults to 1. |

---

## permanents.json

**TypeScript:** [PermanentsConfig](../src/core/data/normalizePermanents.ts), [PermanentDef](../src/core/data/normalizePermanents.ts) — [normalizePermanents.ts](../src/core/data/normalizePermanents.ts).

Permanent upgrade registry (`docs/ADVENTURE.md`) keyed by `permanentUpgrade` reward ids.

| Field | Meaning |
|-------|---------|
| `permanents` | Array of permanent upgrade rows; each row defines one unlock id. |
| `id` | Stable permanent id stored in `save.permanents` and reward lines. |
| `unlocks` | Player-facing behavior the permanent upgrade enables on the save. |
