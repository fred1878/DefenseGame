# Wall defenses

**Status: implemented and wired.** Every wall level grants fixed defenses from
`public/data/wall_defenses.json`: Wall Sentry, Pitch Spouts, Wall Scorpion,
Ward Stones, Witchfire Braziers, Rallying Cry, Scorched Ground and Beacon
Flare. Active tiers come from `save.buildings.wall`, so old saves work without
new fields.

All eight defenses are wired with sprites under `public/assets/sprites/`,
queued by `GameAssetLoader`: Wall Sentry (8 directions, 3 tiers), Pitch
Spouts, Wall Scorpion, Ward Stones, Witchfire Braziers, Rallying Cry, Scorched
Ground and Beacon Flare. There are no drawn wall-band markers and no marker
fallback: every defense creates its sprites whenever it is unlocked, even if a
texture is missing. Each defense also plays a sound cue when its clip starts.
The text-only art scripts and manifests are committed in
`tools/wall-defense-art/`. See
[WALL_DEFENSE_ART_SPEC.md](WALL_DEFENSE_ART_SPEC.md).

## Rules

- **Fixed upgrades per level.** The player does not choose between defenses.
  Each wall level grants the tier listed in the data file.
- **Eight built-in defenses.** They sit in the settlement wall, not on field
  tiles. Fortify structures ([STRUCTURES.md](STRUCTURES.md)) stay separate.
- **Tracks:** Wall Sentry, Pitch Spouts and Wall Scorpion each have a base
  tier and two upgrades at set levels. The other five are one-tier unlocks.
  Each tier stores a full set of values, not deltas.
- **One track per defense** in `public/data/wall_defenses.json`. The active
  tier is the highest tier whose `level` is at most the wall level. The level
  ladder is derived from tier levels.
- **No new save fields.** The wall level alone decides which defenses and
  tiers are active.
- **No hero gear scaling.** Wall-defense hits have no crits, lifesteal or gear
  procs. They call `structureHit(...)` with the defense id as `sourceId`
  (`wall_sentry`, `pitch_spouts`, `wall_scorpion`, `witchfire_braziers`), so
  they do not count as hero weapon hits and never set off powder kegs.
- **No aiming or placement step.** Defenses fire on their own at enemies at
  the wall face, so the hero's fight stays the focus.
- **Breach AI and pathfinding do not change.** Wall defenses are not
  obstacles; they punish enemies that already reach the wall.
- **Endless nights skip them.** `DefenseSceneSetup` creates
  `DefenseWallDefenses` only when `setup.endless` is false.
- **Hits are instant.** No pooled projectiles are used. Wall Sentry and Wall
  Scorpion draw a short 90 ms line FX from the emitter to the target. Wall
  Sentry also plays its fire sprite clip when it shoots.

## Wall HP rule

- Wall wear on night win is gone: `gameplay.wall.campaignWinWear` and its
  normalizer/config-editor copies were removed. `campaignNightFinalWallHp` in
  `nightLootSummary.ts` now only clamps and floors the remaining HP.
- Every night starts with the wall at full max HP. `prepareNight` in
  `DefenseSceneSetup.ts` sets `run.wallHp` and `run.save.townWallHp` to
  `save.townWallHpMax`; `GameState.ts` keeps the town wall at max between
  nights and on a new save.
- Damage during the night still matters: wall HP at 0 is the lose condition,
  and the night summary still reports wall HP left and damage taken that
  night. Old saves with a lower `townWallHp` are filled to max at the next
  night start.
- Each wall level still adds `gameplay.wall.hpPerLevel` (50) on top of
  `baseHp` (100). At default tuning: 100 / 150 / 200 / 250 / 300 / 350 / 400 /
  450 / 500 / 550 / 600 HP for wall levels 0-10.

## Wall level ladder

| Wall level | New defense | Upgrade | What this level adds |
|---|---|---|---|
| L1 | Wall Sentry | — | Two sentries at the gate fire at enemies at the wall |
| L2 | Pitch Spouts | — | Wide, strong slow pulse with light damage |
| L3 | Wall Scorpion | — | Two gate scorpions fire heavy knockback bolts |
| L4 | — | Sentry II (Hamstring Bolts) | Sentry bolts slow their target |
| L5 | Ward Stones | Pitch Spouts II (Burning Spray) | Wall-hit proc control; longer burn spray |
| L6 | Witchfire Braziers | Wall Scorpion II (Stake Bolt) | Fire band; scorpion roots all enemies hit |
| L7 | Rallying Cry | — | A crowd at the wall speeds up all wall defense cooldowns once per night |
| L8 | Scorched Ground | Sentry III (Scatter Bolts) | Scorched tiles slow enemies; sentry bolts become AoE |
| L9 | — | Pitch Spouts III (Boiling Pitch) | Bigger spray, burn and +15% wall-shot damage on slowed enemies |
| L10 | Beacon Flare | Wall Scorpion III (Shatter Bolt) | Once-per-night flash save; scorpion bolts become AoE |

Values below are the current tuning in `public/data/wall_defenses.json`, not
final balance commitments.

## Defense tracks

### Wall Sentry (L1, L4, L8)

Two wall-top crossbows, one in slot 0 on each side of the gate. The emitters
sit just outside the gate edges at the wall face. On each cooldown window both
try to fire at the enemy nearest the wall face within range (ties go to the
closer enemy). Both can target the same enemy.

| Tier | Level | Name | Damage | Cooldown | Range | Behavior |
|---|---|---|---|---|---|---|
| 1 | L1 | Twin Sentries | 5 | 900 ms | 180 wu | Single target, piercing projectile hit. |
| 2 | L4 | Hamstring Bolts | 7 | 800 ms | 200 wu | Each bolt slows its target by 25% for 1 s. Single target. |
| 3 | L8 | Scatter Bolts | 9 | 700 ms | 220 wu | Each bolt bursts on impact in a 36 wu radius: all enemies in the radius take damage and are slowed by 25% for 1 s. |

Visuals: the two sentry sprites are drawn at the slot 0 high-row anchors from
`WallSentrySprites.ts`. They pick the 8-way facing nearest the target, idle
loop for 1.0 s, and play the 10-frame, 12 fps fire clip (about 0.83 s) when
the defense fires. A shot that arrives before the clip ends waits for frame 9
and then starts the next clip toward the latest shot, so the faster L4/L8 and
Rallying Cry cadence never cuts the recoil. Tier 1 (hooded art) is used at wall
levels 1-3; tier 2 (horned art with a cold blue glint) at wall levels 4-7
(Hamstring Bolts); tier 3 (horned art with an amber glint) at wall level 8
and up (Scatter Bolts). The fire animation does not change the damage or
timing. There is no marker fallback: the sprites are created even when the
textures are missing.

### Pitch Spouts (L2, L5, L9)

Murder holes above the wall face. One shared cooldown. Each pulse hits every
enemy in the contact band in front of the wall. No charges.

| Tier | Level | Name | Damage | Cooldown | Reach | Slow | Behavior |
|---|---|---|---|---|---|---|---|
| 1 | L2 | Pitch Spouts | 4 | 4000 ms | 64 wu | 40% for 1.5 s | One pulse. |
| 2 | L5 | Burning Spray | 8 | 3000 ms | 76 wu | 45% for 1.8 s | The band stays burning for 1 s after a pulse: 2 damage every 500 ms to enemies in the band. Burn refreshes, it does not stack. |
| 3 | L9 | Boiling Pitch | 12 | 2400 ms | 88 wu | 50% for 2 s | Band burns 3 damage every 500 ms for 1.5 s. Enemies hit by the pulse are marked for 2 s; while marked they take 15% more damage from Wall Sentry and Wall Scorpion hits. |

The band is the depth range from the wall face to `reachWu` on the field
side. The burn window is global to the defense; each burn tick damages every
enemy in the band at that moment. The pulse slow is applied as a raw enemy
slow and does not stack with itself above the tier's percentage.

Visuals: two sprites sit at the slot 1 middle-row anchors, one on each wing.
They loop a 4-frame idle clip at 4 fps and play a 6-frame spray clip at 12 fps
on each pulse. The south strips are used on a north wall and the north strips
on a south wall. There is no marker fallback.

### Wall Scorpion (L3, L6, L10)

Two heavy bolt launchers, one in slot 0 low row on each side of the gate,
using the same gate-edge emitters as Wall Sentry. Each fires at the nearest
enemy to its wall within range. The shot is a line from the emitter toward
the target and hits up to `pierce` enemies whose centers lie within 30 wu of
that line, nearest first. Every enemy hit is knocked back from the wall.

| Tier | Level | Name | Damage | Cooldown | Range | Pierce | Behavior |
|---|---|---|---|---|---|---|---|
| 1 | L3 | Gate Scorpions | 14 | 2800 ms | 240 wu | 2 | Knockback 48 wu from the wall (elites 16 wu). |
| 2 | L6 | Stake Bolt | 20 | 2500 ms | 260 wu | 3 | Knockback stays. All enemies hit are also rooted for 2 s. |
| 3 | L10 | Shatter Bolt | 28 | 2200 ms | 280 wu | 4 | Knockback and 2 s root stay. The shot also bursts at the last enemy hit for 50% damage in a 48 wu radius, knocking back and rooting all enemies in the radius for 2 s. |

Visuals: the south and north idle (6 frames at 6 fps) and fire (5 frames at 12 fps) strips are in `public/assets/sprites/wall_scorpion/`. They show a wall-mounted ballista: a wooden crossbow bow with bronze spring drums, a timber bed, an iron winch wheel and a loaded bolt on a squat stone pedestal. `WallScorpionSprites` draws one sprite per wing at the slot 0 low-row anchors, loops the idle clip at 6 fps, plays the fire clip on both wings at 12 fps when the defense shoots, and has no marker fallback.

### One-tier defenses

| Defense | Level | Effect |
|---|---|---|
| **Ward Stones** | L5 | Each hit that lands on the wall can trigger one of two procs. Melee hit: 25% chance to knock the attacker back 48 wu from the wall (elites 16 wu). Ranged hit: 25% chance to stun the shooter for 1.5 s (elites 0.75 s). The roll happens on every wall hit; there are no charges. Ranged wall-hit behaviors are `arrowRainArcher`, `javelineer`, `stationaryRanged`, `lobber`, `caster`, `artillery`, and a `rangedHybrid` that is not in melee mode. |
| **Witchfire Braziers** | L6 | Every 6 s, if any enemy is in a 44 wu band in front of the wall face: 12 damage to every enemy in the band, plus a burn of 4 damage/s for 2 s (ticked every 250 ms). Burn refreshes, it does not stack. |
| **Rallying Cry** | L7 | Once per night, when at least 3 enemies are at the wall face, wall defense cooldown timers run 25% faster for 15 s. This affects Wall Sentry, Pitch Spouts, Wall Scorpion and Witchfire Braziers. Ward Stones has no cooldown, Scorched Ground is passive and Beacon Flare is once per night, so they do not change. The trigger does not fire a second time that night. |
| **Scorched Ground** | L8 | The 4 tile rows in front of the wall foot, across the full field width, are scorched. Enemies standing on those rows get a 20% terrain slow. This slow stacks with movement slows from other sources by adding the percentages (`statusSpeedMul` slow + 20%), then clamping at `gameplay.combat.minSlowSpeedMul`; the result is multiplied by herald aura speed. It ignores hero slow-strength talents and gear. At night start the rows draw scorched tiles matching the ground under them (floor tiles on grass, road tiles on road) plus a 4 fps ember loop (`ScorchedGroundSprites`). The overlay is visual only: placement and pathfinding do not change. |
| **Beacon Flare** | L10 | Once per night, when wall HP is above 0 and below 25% of max: stun every enemy at the wall face for 2 s (elites 0.8 s) and knock non-elites back 40 wu. Elites take no knockback. |

Visuals: Ward Stones' south and north idle (4 frames at 3 fps) and proc (5 frames at 14 fps) strips are in `public/assets/sprites/ward_stones/`. They show a carved slate standing stone with a glowing cyan rune on a squat base. `WardStoneSprites` draws one sprite per wing at the slot 2 middle-row anchors, with no marker fallback.

Visuals: Witchfire Braziers' south and north idle (6 frames at 8 fps) and burst (6 frames at 12 fps) strips are in `public/assets/sprites/witchfire_braziers/`. They show a squat dark iron fire bowl on a tripod stand with a green witchfire flame. `WitchfireBrazierSprites` draws one sprite per wing at the slot 3 middle-row anchors, plays the burst clip on both wings on each defense pulse, and has no marker fallback.

Visuals: Rallying Cry's south and north idle (6 frames at 6 fps) and rally (8 frames at 10 fps) strips are in `public/assets/sprites/rallying_cry/`. They show a tall red rally banner with gold edge trim and a gold emblem on a dark pole. `RallyingCrySprites` draws one sprite at the gate center upper-row anchor, loops the idle clip at 6 fps, plays the rally clip at 10 fps when the defense triggers, and has no marker fallback.

Visuals: Beacon Flare's south and north idle (6 frames at 5 fps), flare (8 frames at 12 fps) and cooldown (4 frames at 6 fps) strips are in `public/assets/sprites/beacon_flare/`. They show a gold lantern on a stone base; the flare clip sends rays toward the field, and the cooldown clip dims the glass. `BeaconFlareSprites` draws one sprite at the gate center lower-row anchor, loops the idle clip at 5 fps, plays the flare clip at 12 fps when the defense triggers, then the cooldown clip once before idle returns, and has no marker fallback.

### Sound cues

`src/audio/wallDefenseSfx.ts` plays one WAV cue from
`public/assets/audio/sfx/` when each wall-defense clip starts: Wall Sentry
shot, Pitch Spouts spray, Wall Scorpion fire, Ward Stones proc, Witchfire
Braziers burst, Rallying Cry trigger and Beacon Flare trigger. Volumes are in
`public/data/gameplay.json` `audio` (`wallSentryVolume`, `pitchSpoutsVolume`,
`wallScorpionVolume`, `wardStonesVolume`, `witchfireBraziersVolume`,
`rallyingCryVolume`, `beaconFlareVolume`). The cues are synthesized locally
by `tools/wall-defense-art/audio-sfx/generate_sfx.py` (CC0).

### Wall face and boss-like bodies

- **At the wall face** means an enemy is on the field side within its own
  `wallMeleeApproachStandoffWu` plus 8 wu of the wall face. This is what
  Rallying Cry counts and what Beacon Flare affects.
- **Boss-like bodies** are wave elites (`enemy.elite`). There is no separate
  boss enemy yet. Heavy normal units such as artillery, slow siege, ward and
  bruisers are not bosses; they take the normal values.

## Upgrade sheet

`src/ui/panels/wallUpgradeView.ts` builds the wall sheet (`WallUpgradePanel`)
from the same data the night uses.

- **Below max level:** a `Wall HP` row (`now` → `next`) and one row for every
  change at the next wall level. An unlock has label `New: <label>`, `now`
  `—`, and `next` as a compact summary such as `5dmg/0.9s`. An upgrade has
  the new tier name as its label and the old and new summary in `now` / `next`.
  For example, at L4: `Hamstring Bolts` with `5dmg/0.9s` → `7dmg/0.8s
  slow25%/1s`. At L5: `Burning Spray` with `4dmg/4s slow40%/1.5s` →
  `8dmg/3s slow45%/1.8s burn2/1s`, plus `New: Ward Stones` with `25% ·
  kb48/stun1.5s`. At L8: `Scatter Bolts` with `7dmg/0.8s slow25%/1s` →
  `9dmg/0.7s slow25%/1s AoE36`, plus `New: Scorched Ground` with `4 rows ·
  slow 20%`.
- **Max level:** no next-level row. The sheet keeps the `Wall HP` row (with an
  empty `next`) and lists every active defense with its tier name and final
  summary (for example `Twin Sentries` → `5dmg/0.9s`).
- **Bought report:** after a purchase the confirmation reports the same
  `Wall HP` row and defense rows for that level, plus the mason's line.
- The sheet's price, affordability and roast lines are unchanged. Summaries
  are compact value strings from `wallDefenseTierSummary`, not full sentences.
- The town beacon name plate does not show the next unlock; the wall sheet is
  where next changes are listed.

## Data shape

`public/data/wall_defenses.json` holds combat tuning, separate from
`buildings.json` (which keeps wall prices). It is validated by
`normalizeWallDefenses.ts` and documented in [DATA_FIELDS.md](DATA_FIELDS.md).
Each defense is one track: a list of tiers, each with the wall level that
grants it and a full set of values.

```json
{
  "wall_sentry": {
    "label": "Wall Sentry",
    "count": 2,
    "tiers": [
      {
        "level": 1,
        "name": "Twin Sentries",
        "damage": 5,
        "cooldownMs": 900,
        "rangeWu": 180,
        "slowPct": 0,
        "slowMs": 0,
        "aoeRadiusWu": 0
      },
      {
        "level": 4,
        "name": "Hamstring Bolts",
        "damage": 7,
        "cooldownMs": 800,
        "rangeWu": 200,
        "slowPct": 25,
        "slowMs": 1000,
        "aoeRadiusWu": 0
      },
      {
        "level": 8,
        "name": "Scatter Bolts",
        "damage": 9,
        "cooldownMs": 700,
        "rangeWu": 220,
        "slowPct": 25,
        "slowMs": 1000,
        "aoeRadiusWu": 36
      }
    ]
  }
}
```

Track rules:

- `tiers[0].level` is the unlock level. Later tiers are upgrade levels.
- Each tier lists full values, not deltas. The runtime reads the active tier
  directly and the sheet compares two tiers to write old → new.
- The active tier is the highest tier whose `level` is at most the wall level.
  One-tier defenses have only `tiers[0]` and never upgrade.
- `count: 2` marks the two-emitter defenses (Wall Sentry and Wall Scorpion);
  other defenses have `count: 1`.
- There is no separate per-wall-level grants table. The ladder is derived from
  the tier levels, so it cannot drift from the tracks.
- One-tier values (Rallying Cry trigger count/cut/duration, Scorched Ground
  rows/slow, Beacon Flare threshold/stun/knockback, and so on) live on their
  own tiers in this file.
- Validation rejects missing defense ids, empty tiers, non-integer counts,
  out-of-range percentages, unknown keys and tiers that are not strictly
  ascending by level.

## Code map

- **Types, config and validation:** `src/wallDefenses/wallDefenseTypes.ts`,
  `src/wallDefenses/wallDefensesConfig.ts`,
  `src/core/data/normalizeWallDefenses.ts`.
- **Pure rules:** `src/systems/wallDefenses.ts`: active tier lookup, active
  list, changes at a level and `combinedSlowSpeedMultiplier` (status slow +
  terrain slow, clamped at the floor).
- **Night runtime:** `src/scenes/defense/DefenseWallDefenses.ts`:
  - `tick(deltaMs)` is called from `tickDefenseWorld` in
    `DefenseFrameTick.ts`, before allies and enemies.
  - Owns cooldown timers, targeting, burns, Rallying Cry window, Beacon Flare
    trigger, the scorched row set and `ScorchedGroundSprites` tiles + ember
    loop.
  - `onWallHit(enemy, impactAt)` is wired from the enemy wall-hit path in
    `DefenseFrameTick.ts` for Ward Stones.
  - `DefenseSceneSetup.ts` constructs it with the save's wall level, wall HP
    getters and world draw registration.
- **Slow movement:** `src/ai/behaviors/movement.ts` reads
  `enemy.terrainSlowPct` beside the enemy's slow status through
  `combinedSlowSpeedMultiplier`, then applies herald aura speed. Hero talents
  never enter this path.
- **Upgrade sheet:** `src/ui/panels/wallUpgradeView.ts` and
  `WallUpgradePanel.ts`.
- **Wall Sentry art:**
  - `src/content/wallSentryAssets.ts` holds tier lists, directions, clips,
    texture keys, the 72 spritesheet entries, tier-by-wall-level mapping
    (L1-3 `tier1`, L4-7 `tier2`, L8+ `tier3`) and the direction helper. Frame
    counts live in `WALL_SENTRY_IDLE_FRAMES`, `WALL_SENTRY_FIRE_FRAMES` and
    `WALL_SENTRY_BROKEN_FRAMES`.
  - `src/scenes/defense/WallSentrySprites.ts` creates one sprite per sentry
    anchor, sets scale `tileSize / 32`, depth `wallDefenseSlotDepth(south)`
    and `flipY` on south walls, loops idle per 1.0 s with a gentle vertical
    bob, plays fire at 12 fps when `playFire` is called, and swaps to the
    static broken clip while wall HP is 0 (`setBroken`; sentries do not fire
    while the wall is down). It has no `active` check and no marker fallback.
  - `src/scenes/loading/GameAssetLoader.ts` queues all 72 strips as 32×32
    spritesheets.
  - `src/scenes/defense/WallDefenseSlots.ts` computes the wall-band sprite
    anchors and depth; it draws nothing.
  - Runtime strips are `public/assets/sprites/wall_sentry/<tier>/<direction>_{idle,fire,broken}.png`
    for `tier1`, `tier2` and `tier3`. The `tier2plus` folder is the unloaded
    source set for the tier 2 and tier 3 glints (cold blue `#9fe0ff`, amber
    `#ffd36b`), derived by
    `tools/wall-defense-art/wall-sentry-fix/derive-sentry-tiers.mjs`. The art
    scripts, manifests and previews are in `tools/wall-defense-art/`.
- **Pitch Spouts art:**
  - `src/content/pitchSpoutsAssets.ts` holds the south/north directions,
    idle/spray frame counts, texture keys, sheet entries and
    `pitchSpoutsDirectionForWall` (south strips on north walls, north strips on
    south walls).
  - `src/scenes/defense/PitchSpoutSprites.ts` creates one sprite per wing at
    the slot 1 anchors, loops idle at 4 fps, and plays the 12 fps spray clip on
    both wings when `playSpray` is called. `DefenseWallDefenses` creates it
    whenever the defense is unlocked and plays the spray cue on each pulse.
  - Runtime strips are `public/assets/sprites/pitch_spouts/{south,north}_{idle,spray}.png`.
    The art scripts, manifests and previews are in `tools/wall-defense-art/`.
- **Wall Scorpion art:**
  - `src/content/wallScorpionAssets.ts` holds the south/north directions,
    idle/fire frame counts, texture keys, sheet entries and
    `wallScorpionDirectionForWall` (south strips on north walls, north strips
    on south walls).
  - `src/scenes/defense/WallScorpionSprites.ts` creates one sprite per wing at
    the slot 0 anchors, loops idle at 6 fps, and plays the 12 fps fire clip on
    both wings when `playFire` is called. `DefenseWallDefenses` creates it
    whenever the defense is unlocked, calls `playFire` when the defense
    shoots, and plays the fire cue.
  - Runtime strips are
    `public/assets/sprites/wall_scorpion/{south,north}_{idle,fire}.png`.
    The art scripts, manifests and previews are in `tools/wall-defense-art/`.
- **Ward Stones art:**
  - `src/content/wardStonesAssets.ts` holds the south/north directions,
    idle/proc frame counts, texture keys, sheet entries and
    `wardStonesDirectionForWall` (south strips on north walls, north strips on
    south walls).
  - `src/scenes/defense/WardStoneSprites.ts` creates one sprite per wing at
    the slot 2 anchors, loops idle at 3 fps, and plays the 14 fps proc clip on
    both wings when `playProc` is called. `DefenseWallDefenses` creates it
    whenever the defense is unlocked, calls `playProc` when a wall hit procs
    the defense, and plays the proc cue.
  - Runtime strips are `public/assets/sprites/ward_stones/{south,north}_{idle,proc}.png`.
    The art scripts, manifests and previews are in `tools/wall-defense-art/`.
- **Witchfire Braziers art:**
  - `src/content/witchfireBraziersAssets.ts` holds the south/north directions,
    idle/burst frame counts, texture keys, sheet entries and
    `witchfireBraziersDirectionForWall` (south strips on north walls, north
    strips on south walls).
  - `src/scenes/defense/WitchfireBrazierSprites.ts` creates one sprite per
    wing at the slot 3 anchors, loops idle at 8 fps, and plays the 12 fps burst
    clip on both wings when `playBurst` is called. `DefenseWallDefenses`
    creates it whenever the defense is unlocked, calls `playBurst` on each
    defense pulse, and plays the burst cue.
  - Runtime strips are
    `public/assets/sprites/witchfire_braziers/{south,north}_{idle,burst}.png`.
    The art scripts, manifests and previews are in `tools/wall-defense-art/`.
- **Rallying Cry art:**
  - `src/content/rallyingCryAssets.ts` holds the south/north directions,
    idle/rally frame counts, texture keys, sheet entries and
    `rallyingCryDirectionForWall` (south strips on north walls, north strips
    on south walls).
  - `src/scenes/defense/RallyingCrySprites.ts` creates one sprite at the gate
    center upper-row anchor, loops idle at 6 fps, and plays the 10 fps rally
    clip when `playRally` is called. `DefenseWallDefenses` creates it whenever
    the defense is unlocked, calls `playRally` when Rallying Cry triggers, and
    plays the rally cue.
  - Runtime strips are
    `public/assets/sprites/rallying_cry/{south,north}_{idle,rally}.png`.
    The art scripts, manifests and previews are in `tools/wall-defense-art/`.
- **Beacon Flare art:**
  - `src/content/beaconFlareAssets.ts` holds the south/north directions,
    idle/flare/cooldown frame counts, texture keys, sheet entries and
    `beaconFlareDirectionForWall` (south strips on north walls, north strips on
    south walls).
  - `src/scenes/defense/BeaconFlareSprites.ts` creates one sprite at the gate
    center lower-row anchor, loops idle at 5 fps, plays the 12 fps flare clip
    when `playFlare` is called, then the one-shot 6 fps cooldown clip before
    idle returns. `DefenseWallDefenses` creates it whenever the defense is
    unlocked, calls `playFlare` when Beacon Flare triggers, and plays the
    flare cue.
  - Runtime strips are
    `public/assets/sprites/beacon_flare/{south,north}_{idle,flare,cooldown}.png`.
    `tools/wall-defense-art/beacon-flare/build.mjs` generates them.
- **Tests:** `src/systems/wallDefenses.test.ts`,
  `src/core/data/normalizeWallDefenses.test.ts`,
  `src/scenes/defense/DefenseWallDefenses.test.ts`,
  `src/scenes/defense/WallDefenseSlots.test.ts`,
  `src/scenes/defense/DefenseWallSlots.scene.test.ts`,
  `src/scenes/defense/WallSentrySprites.test.ts`,
  `src/content/wallSentryAssets.test.ts` (checks every runtime strip's frame
  count against `WALL_SENTRY_IDLE_FRAMES` / `WALL_SENTRY_FIRE_FRAMES` /
  `WALL_SENTRY_BROKEN_FRAMES` and `WALL_SENTRY_FRAME_SIZE`),
  `src/scenes/defense/WardStoneSprites.test.ts`,
  `src/content/wardStonesAssets.test.ts`,
  `src/scenes/defense/WitchfireBrazierSprites.test.ts`,
  `src/content/witchfireBraziersAssets.test.ts`,
  `src/scenes/defense/WallScorpionSprites.test.ts`,
  `src/content/wallScorpionAssets.test.ts`,
  `src/scenes/defense/RallyingCrySprites.test.ts`,
  `src/content/rallyingCryAssets.test.ts`,
  `src/scenes/defense/BeaconFlareSprites.test.ts`,
  `src/content/beaconFlareAssets.test.ts`,
  `src/audio/wallDefenseSfx.test.ts`,
  `src/scenes/defense/ScorchedGroundSprites.test.ts`,
  `src/content/scorchedGroundAssets.test.ts`,
  `src/ui/panels/wallUpgradeView.test.ts` and
  `src/ui/panels/WallUpgradePanel.test.ts`.

## Current limits

- **All eight defenses are wired with final art and sound cues.** Strips are
  in `public/assets/sprites/{wall_sentry,pitch_spouts,wall_scorpion,ward_stones,witchfire_braziers,rallying_cry,beacon_flare}/`
  and Scorched Ground tiles and ember overlay are in
  `public/assets/sprites/scorched_ground/`. The text-only art scripts and
  manifests are in `tools/wall-defense-art/`; raw sources and previews stay
  in the ignored `outputs/` workspace. There is no separate beacon-flash FX
  beyond the Beacon Flare sprite clip; the other visuals are the
  sentry/scorpion line FX and the defense sprite clips.
- **Wall Sentry fire art repair:** all four diagonals and east/west clips,
  for the source tiers (`tier1` and `tier2plus`), are repaired from PixelLab
  rounds and marked `pixellab-repaired` in the offline animation manifest.
  South and north keep the first-generation processed PixelLab frames. Tier 2
  and tier 3 runtime strips are recoloured copies of `tier2plus`. The runtime
  strips are checked against the frame-count table by the asset test.
- **Scorched Ground tiles are wired.** `ScorchedGroundSprites` draws the four
  rows with the 64×64 tiles at depth -7: floor tiles on grass, road tiles on
  road, plus the 4 fps ember overlay. Outer rows use fringed edge tiles to
  blend into the map, inner tiles rotate and mirror, and embers vary per cell.
  No Graphics overlay remains.
- **Sim and power model:** wall defenses do not enter `src/sim/economy` or
  the power model yet; that decision is still open for the balance phase.
- **No individual upgrade choice:** the track data shape leaves room for it,
  but there is no save field, choice UI or respec rule.
- **Balance:** the values in `wall_defenses.json` are the first tuning pass.
