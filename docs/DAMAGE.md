# Damage Model — Specification

**Status:** steps 1–5 of §7 are implemented (taxonomy, `impact` and the physical subtypes, arcane presentation, enemy types, class-routed sustain, the `DamageHit` object, origin-based attribution, the `damageType` field and the physical class stat).
**Scope:** every damage event in combat — player, allies, enemies, structures and world hazards — plus the data fields that author it, the sustain and crit rules built on it, and the presentation tables keyed by it.
**Non-goals:** rebalancing sustain rates, changing crit policy, or modelling non-damage statuses (slows, stuns, roots keep their own model).

## 0. Normative language

- **MUST / MUST NOT** — required for the model to count as implemented; violations are load or compile errors.
- **SHOULD** — the default; deviations need a documented reason.
- Examples describe the behaviour shipped at the time of writing, not targets.

## 1. Why this exists

Before this change one string (`flavor`, now `damageType`) and one free-form string (`source`) answered four different questions:

| Question | Today |
|---|---|
| What is the damage made of? | `flavor`/`damageFlavor` (`fire`, `frost`, `physical`, …) |
| Does it pay lifesteal or spell vamp? | inferred from `source` literals (`"melee"`, `"proc"`) |
| Is it a weapon hit, can it crit, does it retarget the wraith? | more `source` literal checks |
| Which spell, talent or structure produced it? | `source` also holds spell ids and `"deathless"` |

Consequences that were visible before this change: optional flavors with fallbacks (`det.flavor ?? MELEE_HIT_TYPE`, `def.damageFlavor ?? "fire"`), weapon-only mechanics keyed on `source === "melee" || "ranged"`, and presentation tables with no gate tying them to the taxonomy.

The model replaces this with four **required, orthogonal** fields and one derived value.

## 2. Definitions

### 2.1 Damage type (required)

A **type** is the substance of the hit. It is a closed set and decides which sustain pays. `impact` is the base physical type; the class it belongs to is `physical` (the two names do not collide).

| Type | Class | Sustain | Notes |
|---|---|---|---|
| `impact` | physical | lifesteal | Base physical damage. Presentation family `physical`. |
| `slashing` | physical | lifesteal | Physical subtype. Presentation family `physical`. |
| `piercing` | physical | lifesteal | Physical subtype. Presentation family `physical`. |
| `bludgeoning` | physical | lifesteal | Physical subtype. Presentation family `physical`. |
| `fire` | magic | spell vamp | |
| `frost` | magic | spell vamp | Drives the existing frost hooks (Necrotic Bloom rider, Cold Hands). |
| `lightning` | magic | spell vamp | |
| `water` | magic | spell vamp | |
| `shadow` | magic | spell vamp | Necrotic Bloom rider, Deathless shadow bolt. |
| `arcane` | magic | spell vamp | **New, rollable.** Arcane spells and gear, `elementDamagePct.arcane`; first used by Stolen Frame's reflect. |

Rules:

- A damage event **MUST** carry exactly one type from this set.
- The type **MUST NOT** be optional, defaulted, guessed, or inferred at the call. No `?? "fire"`, no hardcoded `impact` fallback.
- Content that cannot deal damage (heal, blink, buff, ice wall) does not need a type; content whose mechanic can deal damage **MUST** author one.
- Authored value `"physical"` becomes `"impact"`. The class and the presentation family keep the name `physical`; only the type is renamed.
- Adding a type is a multi-part change: the type table and its presentation entries (§6.3). A physical subtype is one table row, a presentation-family mapping (`physical`) and a weapon-subtype authoring (`items.json` `subtypes.damageType`); every player melee and ranged hit carries the equipped weapon subtype's type.

### 2.2 Damage class (derived)

A **class** is `"physical"` or `"magic"`. It is a pure function of the type and is never authored, passed, or stored:

```ts
export const DAMAGE_CLASS_BY_TYPE = {
  impact: "physical",
  slashing: "physical",
  piercing: "physical",
  bludgeoning: "physical",
  fire: "magic",
  frost: "magic",
  lightning: "magic",
  water: "magic",
  shadow: "magic",
  arcane: "magic",
} as const satisfies Record<string, "physical" | "magic">;

export type DamageType = keyof typeof DAMAGE_CLASS_BY_TYPE;
export type DamageClass = (typeof DAMAGE_CLASS_BY_TYPE)[DamageType];

export function damageClass(type: DamageType): DamageClass {
  return DAMAGE_CLASS_BY_TYPE[type];
}
```

Storing class next to type **MUST NOT** be allowed, because it permits `{ class: "magic", type: "impact" }`. A type without a class does not compile.

### 2.3 Cause (required)

**Cause** is what produced the hit. It is the axis that answers "is this a weapon attack, a spell, a proc, a talent, a reflection…", and it replaces every `source` literal check.

| Cause | Meaning | Examples |
|---|---|---|
| `weapon` | A weapon attack, melee or ranged | Player sword arc, bow shot, ally swing, enemy melee |
| `spell` | A spell cast, including the DoTs, zones and ticks it applies | Fireball, Blizzard ticks, Rend's DoT |
| `proc` | A gear on-hit proc | Fire DoT proc, impact DoT proc |
| `talent` | Damage emitted by a talent behaviour | Deathless bolts, powder keg blast, Necrotic Bloom's shadow rider |
| `reflect` | Damage returned to its attacker | Stolen Frame |
| `thorns` | Defensive retaliation from gear | Thorns |
| `structure` | A trap, turret or keg | Turret bolt, trap burst |
| `hazard` | A world effect with no owner | Map fire, falling rocks (future) |

Rules:

- A damage event **MUST** carry exactly one cause.
- Cause **MUST NOT** be inferred from `sourceId`, type or delivery. It is chosen by the emitter at the damage call.
- Cause is **not** authored in JSON. Gear procs are `proc` because they are gear procs; a spell's tick is `spell` because the spell applied it; a talent payload is `talent`.
- Cause is independent of origin (an ally's swing is `weapon`; an enemy's swing is `weapon`) and independent of delivery (a reflected hit is `reflect` + `instant`; a thorns hit is `thorns` + `instant`).
- `reflect` and `thorns` are **causes, not deliveries**. They describe why the hit exists, not its shape.
- Weapon-only rules read `cause === "weapon"`. A class-physical spell (`Rend`, `Swing`) is `cause: "spell"` and therefore does not trigger weapon procs, Sharp Edge, or ally weapon lifesteal.

### 2.4 Delivery (required)

**Delivery** is the shape and cadence of one damage instance. It is purely geometric: it carries no provenance and no element.

| Delivery | Meaning | Examples today |
|---|---|---|
| `melee` | Melee arc / swing | Player and ally melee arcs |
| `instant` | Instant, non-projectile hit (single target or hitscan) | `instant_targeted` bite, reflected hit, thorns |
| `projectile` | Anything that travels to its target | Spell bolts, arrows, thrown weapons |
| `blast` | Instant area burst | Fire Blast, projectile impact, keg |
| `cone` | Instant arc/cone sweep | Cone of Cold, spell `swing` |
| `dot` | Single-target damage over time | Spell `onHit` DoT, fire proc |
| `lingerTick` | Tick of a lingering ground AoE | Flamestrike flames, ground zones |
| `channelTick` | Tick of a single-target channel | Reserved: no shipped spell yet |
| `channelAoeTick` | Tick of a channeled area | Blizzard, channeled cone |

Rules:

- A damage event **MUST** carry exactly one delivery. It is never authored in JSON.
- Delivery describes **one damage instance**, not a cast. A fireball can be a `projectile` hit, a `blast` on impact and a `dot` afterwards; each call names its own.
- `projectile` vs `instant` is about travel, not weapon versus spell or who fired: a bow arrow and a spell bolt are both `projectile`; a hit that lands without travelling is `instant`.
- The four ticking deliveries are separate on purpose:

| Delivery | Target shape | Lifetime owner |
|---|---|---|
| `dot` | Single target | A timed status on that target |
| `lingerTick` | Area | A persistent ground zone |
| `channelTick` | Single target | The caster's live channel (reserved) |
| `channelAoeTick` | Area | The caster's live channel |

A `dot` outlives its caster's channel; a `channelTick` stops when the channel breaks; a `lingerTick` is a place; a `channelAoeTick` is an action. A future single-target channel is a mechanic change, not a taxonomy change.

### 2.5 Origin (required)

**Origin** is who or what owns the hit.

| Origin | Meaning |
|---|---|
| `player` | The hero, including hero gear, talents and procs |
| `ally` | A risen ally's own hit (its own crit roll, its own lifesteal) |
| `enemy` | An enemy kit |
| `structure` | A trap, turret or keg |
| `world` | A hazard or map effect with no owner |

Origin is independent of cause and delivery. `world` and `structure` hits pay no sustain and bank no kill credit for the player.

### 2.6 The hit object

```ts
export type DamageHit = {
  amount: number;
  type: DamageType;            // required, authored
  cause: DamageCause;          // required, chosen by the emitter
  delivery: DamageDelivery;    // required, shape/cadence
  origin: DamageOrigin;        // required
  sourceId?: string;           // spell/talent/structure id; never a rule input
  attackerId?: string;         // enemy to retaliate against
  attackerCrit?: EnemyCritStats; // enemy hits only
};

applyDamage(target: Damageable, hit: DamageHit): void;
```

Builders keep call sites honest and remove repeated origin/cause arguments:

```ts
playerWeaponHit(amount, type, delivery, opts?);
playerSpellHit(amount, type, delivery, opts?);
playerProcHit(amount, type, delivery, opts?);
playerTalentHit(amount, type, delivery, opts?);
playerReflectHit(amount, type, opts?);   // delivery: instant
playerThornsHit(amount, type, opts?);    // delivery: instant
allyWeaponHit(amount, type, delivery, opts?);
enemyHit(amount, type, cause, delivery, opts);
structureHit(amount, type, delivery, opts?);
worldHit(amount, type, delivery, opts?);
```

Positional parameters are retired. The current signature has two optional slots between `source` and `attackerCrit`, and callers fill them with `undefined`, which is how a flavour/source mix-up goes unnoticed.

### 2.7 Legal combinations

The four required fields are orthogonal but not every combination is meaningful. The implementation **MUST** define a legal-combination table (or a canonical triple per emitter) covering at least:

```ts
export type DamageCause =
  | "weapon" | "spell" | "proc" | "talent"
  | "reflect" | "thorns" | "structure" | "hazard";

export type DamageDelivery =
  | "melee" | "instant" | "projectile" | "blast" | "cone"
  | "dot" | "lingerTick" | "channelTick" | "channelAoeTick";

export type DamageOrigin =
  | "player" | "ally" | "enemy" | "structure" | "world";
```

| Canonical example | Origin | Cause | Delivery |
|---|---|---|---|
| Player sword arc | `player` | `weapon` | `melee` |
| Player bow shot | `player` | `weapon` | `projectile` |
| Fireball | `player` | `spell` | `projectile` (+ `blast`) |
| Fire DoT proc | `player` | `proc` | `dot` |
| Deathless bolt | `player` | `talent` | `instant` |
| Stolen Frame return | `player` | `reflect` | `instant` |
| Thorns | `player` | `thorns` | `instant` |
| Trap burst | `structure` | `structure` | `blast` |
| Map fire (future) | `world` | `hazard` | `lingerTick` |

Invalid states — `origin: world` + `cause: weapon`, `origin: ally` + `cause: structure`, `cause: reflect` + `delivery: projectile` — are rejected by a dev-only assertion plus a mapping test. The JSON loader validates authored data only; it does not police combinations the code constructs.

## 3. Rules

### 3.1 Sustain (lifesteal vs spell vamp)

Sustain is decided by **origin × derived class**. Cause and delivery do not enter it.

| Origin | Physical class | Magic class |
|---|---|---|
| `player` | Lifesteal | Spell vamp |
| `ally` | The ally's own lifesteal stat (paid by the ally) | None (allies have no spell vamp) |
| `enemy` | None | None |
| `structure` | None | None |
| `world` | None | None |

Rules:

- A player-origin hit **MUST** pay exactly one sustain: lifesteal for physical, spell vamp for magic. It cannot pay both and cannot pay neither.
- Rates, fractional carry and low-health scaling stay where they are today; this model only decides which sink a hit feeds.
- No exemptions: thorns is `impact` (physical class) and pays lifesteal; reflect is `arcane` and pays spell vamp; an `impact` proc DoT pays lifesteal; a fire proc DoT pays spell vamp.
- Reflect does **not** inherit the incoming type: Stolen Frame's return is always arcane, whatever hit it.
- Non-player origins never feed the player's sustain. Ally lifesteal is paid by the ally on its own physical hits.
- Any loop this creates (thorns + lifesteal, reflect + spell vamp) is fixed by balance, not by adding a taxonomy exception.

### 3.2 Crit

Crit is decided by **origin + cause**; all deliveries can crit except where the origin or cause excludes it.

| Origin / cause | Crit |
|---|---|
| `player` + `weapon`, `spell`, `proc`, `talent`, `reflect` | Yes (player crit roll) |
| `player` + `thorns` | No |
| `ally` + `weapon` | Ally rolls its own inherited crit chance/damage |
| `enemy` + `weapon`, `spell` | The kit's crit stats, never the player's roll |
| `structure` + `structure` | No |
| `world` + `hazard` | No |

Issued DoT, linger and channel ticks (`dot`, `lingerTick`, `channelTick`, `channelAoeTick`) **can** crit, as today. This is confirmed behaviour, not an open question; changing it is a balance change. This section replaces `sourceCansCrit(source)` with `origin`/`cause` checks and changes no numbers.

### 3.3 Weapon-only mechanics

These read `cause === "weapon"` and nothing else:

- gear on-hit proc rolls (`applyWeaponHitEffects`);
- Sharp Edge's flat weapon damage;
- weapon-hit talent reactions;
- ally weapon lifesteal.

A class-physical spell (`Rend`, `Swing`, a future physical blast) is `cause: "spell"` and gets none of them, even though it pays lifesteal through its physical class. This is the rule that keeps the spell and weapon pipelines separate.

### 3.4 Attribution

| Consumer | New test |
|---|---|
| Wraith holds the enemy the player damaged | `origin === "player"` |
| Ally killing blow banks revive credit | `origin === "ally"` |
| Player kills bank revive credit | `origin === "player"` |
| Talent/gear on-kill credit | `origin === "player"` |

`sourceId` may be logged or used to pick FX; no branch above may read it. Structures and world hazards bank no player credit.

### 3.5 Presentation

Presentation is keyed by type, through a presentation family, so the physical subtypes need no new art. `slashing`, `piercing` and `bludgeoning` map to `physical` until one gets its own.

| Type | Presentation family |
|---|---|
| `impact` | `physical` |
| `slashing` | `physical` |
| `piercing` | `physical` |
| `bludgeoning` | `physical` |
| `fire` | `fire` |
| `frost` | `frost` |
| `lightning` | `lightning` |
| `water` | `water` |
| `shadow` | `shadow` |
| `arcane` | `arcane` |

**Art is a ship gate.** A type does not ship until its presentation family has entries in both `hit-flash.json` and `damage-numbers.json`. There is no fallback family: a fallback hides a missing asset and lets arcane read as shadow forever. If art is not ready, the type does not ship.

Arcane uses the *Arcane Blurple* palette ([color-hex palette 1031263](https://www.color-hex.com/color-palette/1031263): `#6c00ff`, `#8831ff`, `#9e56ff`, `#ae73ff`, `#bd8cff`) with a near-black violet stroke. It is high-chroma violet-blue, distinct from shadow's muted mauve (`#a77d7d`) and frost's pale blue (`#99bef7`).

```json
"arcane": {
  "tint": 10376959,
  "mode": "fill",
  "peakAlpha": 0.9,
  "colorFade": false,
  "alphaFade": true
}
```

```json
"arcane": {
  "fill": "#bd8cff",
  "stroke": "#1c0039",
  "strokeThickness": 4,
  "fontSize": 18,
  "critFontSize": 26,
  "motion": {
    "durationMs": 840,
    "fadeStartT": 0.45,
    "driftY": -34,
    "driftX": 0,
    "popScale": 1.3,
    "popMs": 120,
    "critPopScale": 1.9,
    "waveAmp": 3,
    "waveHz": 3.2
  }
}
```

The first block is the `hit-flash.json` entry (`tint` is `0x9e56ff`); the second is the `damage-numbers.json` style. The wave (3 px at 3.2 Hz) is a fast shimmer, distinct from shadow's slow 4 px at 1.6 Hz.

- `hit-flash.json` has one entry per family.
- `damage-numbers.json` has one style per family, and `DAMAGE_NUMBER_KINDS` **MUST** contain every family plus `heal`/`blocked` and no orphan styles. This fixes the current defect where shadow hits render as physical numbers.
- The unused `poison`/`plague` styles are removed; they come back with a real type.
- If a type's art is not ready, it waits. `arcane` therefore needs its two entries above before Stolen Frame's retype ships.

### Enemy HP bars

Shared by night defense and adventure combat (`src/ui/hud/enemyNameplate.ts`, `src/ui/hud/enemyStatusHpBar.ts`). `src/config/enemyStatusHpColors.ts` lists the status colours and their priority, and maps each damage-over-time type to a status. The highest-priority active status colours the fill and its lit top row; an enemy with none keeps the normal enemy red.

| Priority | Status | Colour |
|---|---|---|
| 1 | Stunned (including Deep Freeze) | Icy cyan `#16c5d6` |
| 2 | Rooted | Icy cyan `#16c5d6` |
| 3 | Slowed, by a spell, structure, ally or terrain | Pale blue `#93c5fd` |
| 4 | Cursed | Purple `#9333ea` |
| 5 | Burn (fire damage over time) | Orange `#f97316` |
| 6 | Shadow damage over time | Purple `#9333ea` |
| 7 | Frost damage over time | Pale blue `#93c5fd` |
| 8 | Bleed and physical damage over time (for example Rend) | Dark red `#4f0716` |
| 9 | Brittle | Pale blue `#93c5fd` |

When the shown status ends, the next active one takes over, or the normal red returns. The bar is repainted only when HP or the displayed colour changes. The colour is drawn inside the existing plate container, so the plate keeps its map scale (never below 0.6). Pooled plates repaint on respawn. There is no poison status.

### Hit feel in the Defense scene

Crit numbers are golden orange with a dark blue outline and are larger (26, against 18 for a normal hit), with a 1.9× pop that settles over at least 180 ms. Direct hits amplified by a curse or Brittle are lime and size 22; a crit keeps its crit styling, and incoming damage to the player keeps its red number.

Damage numbers spread apart to avoid overlapping one another, and they may overlap HP bars, nameplates and sprites. Each label reserves the area covered by its remaining rise, waves, jitter and pop. The label is measured again whenever its text or size changes. Before camera clamping, a label moves at most one unscaled label width sideways, one label height up or half a label height down from its natural spawn spot. Labels of visible targets are then clamped to the camera. Within that range the label takes the nearest free spot; if none is free, it takes the spot with the least total overlap area, breaking ties by nearest and then upward. Layout never removes, hides or merges a live damage number. The usual aggregation of recent hits on the same target with the same kind and crit status still applies.

The Defense scene adds hit feedback in `src/scenes/defense/DefenseHitFeel.ts`. Direct hits make a surviving enemy's sprite flinch away from the hero and ease back over 150 ms. The hero's own melee weapon crits freeze Defense gameplay for 60 ms: the scene update, physics, the scene clock, sprite animations and gameplay tweens. The frozen time is removed from the gameplay clock, so nothing catches up or jumps when play resumes. Damage numbers and hit flashes keep animating, and UI tweens and input stay live. There is no cooldown between freezes. Crits that land during a freeze share it and do not extend it. Pausing, sleeping or shutting down the scene clears the effect. Spells, ranged attacks, procs and damage over time do not freeze the battlefield, and burn, lingering and channel ticks also cause no flinch. Under ?e2e=1, and in Vitest, the full freeze stays off unless the page also sets hitStop=1. Hit-stop can be turned off in Settings → Combat; the device's reduced-motion preference disables these motion effects.

## 4. Data model

### 4.1 One authoring field: `damageType`

Every file that authors damage uses the single key `damageType`; it was renamed in step 4 from `damageFlavor` in spells and `flavor` in item procs and bombs.

| File | Field | Notes |
|---|---|---|
| `spells.json` | `damageType` | Required on every damaging spell |
| `items.json` (proc effect, mechanic effect) | `damageType` | Type of a dot proc |
| `items.json` (weapon subtypes) | `damageType` | Type of every weapon hit: swords and axes `slashing`, spears, daggers, bows and javelins `piercing`, hammers and slings `bludgeoning`. Bases author a subtype, so the type follows the weapon. |
| `consumables.json` | `damageType` | Type of a bomb |
| `enemies.json` | `damageType: "impact"` per enemy | Every kit authors one |
| `hit-flash.json` | `families` | Keyed by presentation family (renamed in step 1) |
| `damage-numbers.json` | `styles` | Keys are families |
| gear/talents `elementDamagePct` | `element` key | Keys are types |

Rules:

- `damageType` **MUST** be present on every entry whose mechanic can deal damage, including every enemy kit. Missing or unknown values fail the load; there is no default.
- Every enemy authors `"impact"` for now. Per-kit elements (a fire lobber, a frost caster) are later content, not a conditional default.
- The type is authored; class, cause and delivery are **not**. Data **MUST NOT** contain `damageClass`, `damageCause` or `damageDelivery`.
- The rename is data-only; no save schema stores the old field name. Save-held element keys keep their strings, so existing types need no migration.

### 4.2 Cause and delivery are code-derived

Cause is chosen by the emitter; delivery is derived from the mechanic. One cast may emit several rows.

| Emitter | Cause | Delivery |
|---|---|---|
| Weapon melee arc | `weapon` | `melee` |
| Weapon ranged shot (bow) | `weapon` | `projectile` |
| Enemy melee / enemy projectile | `weapon` | `melee` / `projectile` |
| Spell projectile / tracking projectile | `spell` | `projectile` |
| `projectile_aoe` impact | `spell` | `blast` |
| Spell blast | `spell` | `blast` |
| Spell `instant_targeted` | `spell` | `instant`; a burst radius on the same spell is a second `blast` |
| Spell cone / `swing` / `tracking_swing` | `spell` | `cone` |
| Spell `onHit` DoT, burn | `spell` | `dot` |
| Gear proc DoT | `proc` | `dot` |
| Ground-zone burst | `spell` | `blast` |
| Ground-zone ticks | `spell` | `lingerTick` |
| `channeled_cone` / channeled area ticks | `spell` | `channelAoeTick` |
| Future single-target channel | `spell` | `channelTick` |
| Deathless twin bolts | `talent` | `instant` |
| Powder keg blast | `talent` | `blast` |
| Necrotic Bloom shadow rider | `talent` | inherits the parent hit's delivery |
| Stolen Frame return | `reflect` | `instant` |
| Gear thorns | `thorns` | `instant` |
| Turret bolt / trap burst / trap pulse | `structure` | `projectile` / `blast` / `lingerTick` |
| World hazard (future) | `hazard` | per shape |

If a new mechanic does not fit, that is a taxonomy change (§6.5), not a one-off in the scene. Each emitted instance names its own delivery; assigning one delivery per cast is how a multi-instance spell gets mistagged (§9.2).

### 4.3 Element and class multipliers

`elementDamagePct` remains keyed by **type** (`impact`, `fire`, … `arcane`). A class-level stat covers the physical subtypes:

```json
"classDamagePct": { "physical": 12 }
```

- `elementDamagePct` is keyed by **type** and lifts every hit of that type.
- `damagePct` is **general physical damage**: it applies to every player-dealt hit whose class is physical — weapons, thorns, physical procs, physical spells and their ticks. A talent grants this stat.
- `classDamagePct` is **weapon damage**, keyed by class: it applies to `cause: weapon` hits, so a weapon buffs its own damage with it. Physical-class spells also take `classDamagePct.physical` (next bullet). `classDamagePct.magic` is legal but no magic weapon exists yet.
- Physical-class spells (`Rend`, `Swing`) are melee damage: they take `classDamagePct.physical` instead of `spellPowerPct`. They still take `damagePct` and their element at the sink. The flat `meleeDamage` stat is a weapon's hit damage, not a percent, so a spell that took it would gain the weapon's whole damage per hit; the class percent is the melee equivalent of spell power.
- The three percents add into one bonus per hit, `1 + (element + damagePct-if-physical + classDamagePct-if-weapon)/100`, applied once at the player-dealt damage choke point (`gearDamageTypeMult`). They are never multiplied together and never applied twice, so no bonus is pre-baked into a cast's damage or a tick's stored amount.
- **Multiplication order.** Within the bonus the percents add; across categories the factors multiply: cast-time multipliers (spell power, named-spell, blast, talent spell damage) × the hit bonus above × conditional gear rows (execute, wallbond, condition damage) × crit (chance and damage). `classDamagePct.magic` therefore stacks multiplicatively with `spellPowerPct`, `spellDamagePct` and `elementDamagePct` on a magic weapon hit instead of folding into one of them; that is intended, and why the magic class stat is discouraged until a magic weapon exists.
- Because the bonus lands at the sink, it covers every player-dealt instance: casts and their blasts, procs, talent payloads, DoT ticks, linger/channel ticks, thorns and reflect. Ticking damage bakes the cast-time multipliers (spell power, named-spell, blast, talent) and Kindling into its stored amount; the element and class bonus still lands at the sink, so a tick takes it once, never once at application and again at the tick.
- Thorns rides the same gear damage multipliers as any other player-dealt hit (`damageDealtMult`, so execute/wallbond/condition rows apply); only structures keep their own numbers.

## 5. API and call-site migration

`DamageHit` (§2.6) replaces the positional signature. Deleted by this model:

- The transitional `DAMAGE_FLAVORS` / `DamageFlavor` aliases and stale `MELEE_HIT_FLAVOR` / `swingSpellDamageFlavor` names (removed in step 1).
- Every hardcoded hit-type fallback at a call site.
- `isSpellSource`, `isWeaponSource`, `sourceCansCrit`, `STRUCTURE_DAMAGE_SOURCE`, and the `"proc"` literal branch in `noteEnemyHit`.
- The two optional positional slots between `source` and `attackerCrit`.

About 40 production call sites and the damage tests move mechanically. Intended behaviour deltas: `physical` data becomes `impact`, Stolen Frame becomes arcane reflect (pays spell vamp), thorns pays lifesteal, `impact` proc DoTs pay lifesteal, shadow/arcane numbers stop rendering as physical, and every enemy hit authors `impact`.

## 6. Documentation and tests

### 6.1 The document

`docs/DAMAGE.md` is the canonical page: the four axes, type → class table, sustain and crit matrices, delivery table, presentation map with the arcane values, data authoring, mechanic → cause/delivery table, and checklists. `DATA_FIELDS.md` keeps field-level rows and links here.

### 6.2 Parity gates

Reuse the `dataFieldsDoc.test.ts` pattern:

- Parse the type → class table from `DAMAGE.md`; it **MUST** equal `DAMAGE_CLASS_BY_TYPE`.
- Parse the delivery and cause tables; they **MUST** equal their code enums.
- `hit-flash.json` family keys and `damage-numbers.json` style keys **MUST** equal the presentation-family set, and every family **MUST** exist in both (the art gate).
- `DAMAGE_NUMBER_KINDS` **MUST** equal families + `heal` + `blocked`.
- Unit tests for the sustain matrix (origins × classes), crit matrix, weapon-only rules, and mechanic → cause/delivery mapping.
- The existing Stolen Frame scene test asserts `type: "arcane"`, `cause: "reflect"`, `delivery: "instant"`.
- An enemy-load test asserts every kit authors a valid `damageType`.

If the doc tables become a maintenance burden, generate them from `damageTypes.ts` and test the generated output instead of parsing Markdown.

### 6.3 Adding a type (checklist)

1. Add `type → class` to `DAMAGE_CLASS_BY_TYPE`.
2. Add a presentation entry (new family or reuse).
3. Add the hit-flash and damage-number entries; a new family needs real art, not a fallback.
4. Add the doc row.
5. Decide `elementDamagePct` availability.
6. Run the parity gates.

### 6.4 Adding a physical subtype (checklist)

1. Add `slashing: "physical"` (etc.).
2. Map it to the `physical` presentation family until it has art.
3. Add the doc row and the content that authors it.
4. No new hit-flash or damage-number entries required.
5. Confirm `classDamagePct.physical` is applied once.

### 6.5 Adding a delivery or cause (checklist)

1. Add the enum value and the doc row.
2. Wire exactly one emitter/mechanic to it.
3. Decide crit eligibility; sustain normally falls out of origin × class.
4. Add the mapping test and a legal-combination check.
5. No data or art changes unless a new type is also added.

## 7. Migration plan

Each step is independently shippable and leaves `npm run verify` green.

1. **Taxonomy + Arcane + Cause.** _Implemented._ `damageTypes.ts` has types/classes/deliveries/causes; the authored value `"physical"` → `"impact"`; arcane has both presentation entries; the orphan `poison`/`plague` styles are gone; every enemy kit authors `damageType: "impact"` and its melee/ranged hits carry that type. Hit-flash now stores `families`, and the transitional aliases are gone. Sustain is routed by derived class; Stolen Frame is `arcane`/`reflect` and thorns is `thorns`. Crit and weapon-only rules still read source strings until `DamageHit` carries origin/cause (step 2).
2. **`DamageHit` object.** _Implemented._ `applyDamage(target, hit)` takes a required `type`/`cause`/`delivery`/`origin`; builders cover player weapon/spell/proc/talent/reflect/thorns, ally, enemy, structure and world hits. All production and test call sites use the builders. The crit, weapon-only, sustain and attribution rules now read cause/origin; legacy source labels remain only on `onDamaged`/`onDeath` and the gear damage modifier. No behaviour change.
3. **Split attribution.** _Implemented._ `onDamaged(amount, hit, crit?)`, `onDeath(hit)` and the gear damage modifier receive the `DamageHit`; `legacySource` and `STRUCTURE_DAMAGE_SOURCE` are gone, and the spell-crit burn reads `cause === "spell"`. That last change is a behaviour delta: the old `isSpellSource` string check treated every source other than `melee`/`ranged`/`proc`/`thorns` as a spell, so a talent- or reflect-caused crit that carried a spell id also ignited. Burn now follows the cause alone, as `spellCritBurn` always specified ("applied on a spell crit"); a `sourceId` is never a rule input (§8.9). Kill credit in `Enemy.ts` needs `origin: player`, so a structure's, an ally's or the world's kill banks no momentum, kill-heal or kill-refund; both spawn paths share one death binding, so a freshly spawned enemy now credits a player kill too.
4. **Field rename and docs.** _Implemented._ `damageFlavor` (spells) and `flavor` (item procs, bombs) became `damageType` across data, normalizers, runtime and docs; no save schema stored the old name. The parity gates now parse this page's type/class, cause, delivery, origin and presentation tables and compare them to the enums, and `DAMAGE_NUMBER_KINDS` must equal the presentation families plus `heal`/`blocked`. No behaviour change.
5. **Physical subtypes + class stat.** _Implemented._ `slashing`, `piercing` and `bludgeoning` are class-physical types mapped to the `physical` presentation family, so they need no new art. `classDamagePct` is a gear/talent stat keyed by class; it adds to `elementDamagePct` in `gearDamageTypeMult`, which is applied once at the player-dealt damage choke point.

## 8. Settled decisions

1. **Names.** `DamageType`, `DamageClass`, `DamageCause`, `DamageDelivery`, `DamageOrigin`. Base physical type is `impact`; class and presentation family stay `physical`. `instant` replaces `direct`.
2. **Enemy types.** All enemies author `impact` for now; per-kit elements are later content.
3. **Presentation.** Art is a ship gate. No fallback family; arcane ships with the exact entries in §3.5.
4. **Physical class stat.** `classDamagePct` keyed by class, added with step 5.
5. **Tick crits.** DoTs, linger and channel ticks keep critting.
6. **Reflect type.** Always arcane, never inherited.
7. **Necrotic Bloom rider cause.** `talent`; it inherits the parent hit's delivery.
8. **Legal combinations.** Dev-only assertion plus a mapping test; the loader validates authored data only.
9. **`sourceId`.** Optional, for FX and logs, never a rule input.

Step 4's audit found no save schema, trait, unique or loot draft that stores the field name: saved gear is re-resolved from its base, rarity and affixes, so the rename needed no save migration.

## 9. Model review — remaining risks

### 9.1 What holds up

Class derived from type; cause separated from delivery; four tick deliveries; no `ranged`; optional `sourceId` that no rule reads; one required type per damaging row. The cause axis and the `impact`/`instant` names close the structural flaws found in the first review: provenance leaking into delivery, and the lost weapon/spell distinction.

### 9.2 A cast is not a hit

The mapping table is per emitter, but one cast emits several instances (fireball: projectile + blast; Combustion: instant + blast; Rend: cone + dot; channel + linger; Necrotic Bloom rider). If delivery is assigned per cast, at least one instance is mistagged. Enforce per-instance delivery at the sink and test multi-instance spells.

### 9.3 Enemy damage is uniform for now

Every enemy authors `impact`, so no enemy hit violates the required-type rule, but nothing distinguishes a fire lobber from a grunt yet. That is a deliberate content gap: when a kit needs an element, it authors one and gets the matching presentation. Until then, enemy damage cannot exercise frost/lightning/water/shadow/arcane hooks.

### 9.4 Art gate costs schedule

Making art a gate means arcane's retype waits for its two entries, and every future type waits for a family. That is the accepted cost of not shipping a type that renders as something else. The values in §3.5 make this one PR, not an art brief. Five places to update per type (code, doc, hit-flash, damage numbers, DATA_FIELDS) remains real overhead; generating the doc from code is the cheaper long-term shape.

### 9.5 No sustain valve

Thorns heals through lifesteal and reflect heals through spell vamp; De-sync + Stolen Frame can convert incoming hits into healing. Fixes are balance changes (rates, caps), not new taxonomy exceptions.

### 9.6 Legal combinations and complexity

Four required enums (~33 values) across ~40 production and ~70 total call sites. The legal-triple table is mandatory, not optional, or invalid states multiply and rules disagree about which axis to check. Mitigate the tagging burden by assigning cause and delivery only in the emitter/sink that builds the hit; gameplay code passes the builder, not raw enums.

### 9.7 Migration hazards

- The persisted-field audit found no saved `flavor`; `damageType` is data-only.
- E2E/debug damage needs a defensible origin/cause; arbitrary test values weaken the rule tests.
- Arcane/shadow number changes can move visual baselines (damage numbers are off under e2e, so only capture runs).
- Retagging is silent until the first rule that reads cause/delivery (crit, weapon procs) makes a mistag live. Derive at one place per mechanic.

### 9.8 What not to change

Derived class, cause separate from delivery, four tick deliveries, `world` origin, optional `sourceId`, one required type per damaging row.

## Appendix A — source strings today → hit

| Today | New |
|---|---|
| `"physical"` flavour | `type: impact` |
| `"melee"` | `cause: weapon`, `delivery: melee`, origin by body |
| `"ranged"` (bow shot) | `cause: weapon`, `delivery: projectile` |
| `"proc"` (gear DoT) | `cause: proc`, `delivery: dot`, type from proc data |
| `"thorns"` | `cause: thorns`, `delivery: instant`, `origin: player` |
| `"ally"` | `origin: ally`, `cause: weapon`, `delivery: melee` |
| `STRUCTURE_DAMAGE_SOURCE` | `origin: structure`, `cause: structure`, delivery per mechanic |
| Spell id (`"fire_bolt"`, `"blizzard"`, …) | `origin: player`, `cause: spell`, `delivery` from mechanic, `sourceId: id` |
| `"deathless"` | `origin: player`, `cause: talent`, `delivery: instant`, `sourceId: "deathless"` |

## Appendix B — glossary

- **Type** — what the damage is made of (`impact`, `fire`, `arcane`, …). Authored. Required.
- **Class** — `physical` or `magic`, derived from type. Decides sustain. Never authored.
- **Cause** — what produced the hit (`weapon`, `spell`, `proc`, `talent`, `reflect`, `thorns`, `structure`, `hazard`). Chosen by the emitter. Required.
- **Delivery** — the shape and cadence of the instance (`melee`, `projectile`, `blast`, `dot`, `lingerTick`, …). Derived from the mechanic. Required.
- **Origin** — who or what owns it (`player`, `ally`, `enemy`, `structure`, `world`). Required.
- **SourceId** — which spell/talent/structure produced it. Optional, never a rule input.
- **Sustain** — the heal paid on a player-origin hit: lifesteal for physical, spell vamp for magic.
