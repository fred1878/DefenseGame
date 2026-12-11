# Daytime loop, adventures and the day planner (Milestone K)

**Town by day, wall by night.** This document is the design and implementation plan for the **daytime gameplay loop**: optional, high-reward activities on a **segmented calendar day**, separate **adventure maps** (larger than defense fields), and routing **Gallows Square** through a **day / adventure menu** instead of instant night start.

Status: **plan only** — not implemented. Execution order: [ROADMAP.md](../ROADMAP.md) step **8** (after remaining campaign polish and other milestones as listed there).

Cross-links: [docs/AGENTS.md](./AGENTS.md) (scene invariants), [ITEMS.md](./ITEMS.md) / `rollLoot` (adventure loot tables), [DATA_FIELDS.md](./DATA_FIELDS.md) (new save + JSON fields), [STRUCTURES.md](./STRUCTURES.md) (Fortify as a day activity).

---

## Owner-confirmed decisions

| Topic | Decision |
|-------|----------|
| **Optional content** | All daytime activities are **optional**. Nothing in the campaign **requires** an adventure or a segment-locked chore to progress nights. |
| **Reward shape** | Optional routes are **well rewarded** with **varied archetypes** (not only gold/gear): special shops, strong **temporary** buffs, support characters, **materials** that raise town/Fortify caps, **permanent** upgrades, plus classic loot — see [Reward archetypes](#reward-archetypes). Skipping day content stays viable but leaves distinct power on the table. |
| **Calendar day** | Each day before a defense night is split into **three segments: morning, afternoon, evening**. Some activities are **exclusive** to one segment. |
| **Duration** | Activities consume **time**: a short errand costs one segment; a **long adventure can consume the whole day** (all three segments) in one commitment. |
| **Failure** | For now, adventure **fail state = wasted time only** — no extra gold tax, no gear strip, no wall penalty. The player returns with whatever they still carry (typically no run haul). |
| **Maps** | Adventures use **new maps** in dedicated data (`adventure-maps.json` or equivalent), **not** the night defense field. Defense maps are **very small** (e.g. campaign `night-road` is **9×22** tiles at 64 px — see `public/data/defense-maps.json`); adventure maps range from **small arenas** (still larger than defense) to **much larger** explorable spaces. |
| **Gallows Square** | During the day, **Gallows Square opens the day / adventure menu** (planner UI). It does **not** immediately call `beginDefenseNight`. **Starting the night** is an explicit action from that menu (see below). |

---

## Player-facing day loop (target)

```text
Night end → Town (new day: morning)
    → optional activities (shops, Fortify, talents, gear — existing)
    → Gallows Square → Day / Adventure menu
         → pick segment activities OR commit a multi-segment adventure
         → when ready (any segment): "Start night" → Defense (existing pipeline)
Night end → …
```

**Town buildings** (trader, blacksmith, Yard/Fortify, talents, spell sort) stay as today unless an activity explicitly moves them into a segment gate. Segment exclusivity applies to **new or routed** day content (quests, adventures, special vendors), not necessarily to every existing panel.

**Skip-friendly path:** open Gallows menu → **Start night** with no segment spending. Player keeps trader stock and Fortify layout from normal town prep.

---

## Day segments and time budget

### Segment model

Persist on `SaveGame` for the current calendar day (reset when a defense night **begins**, alongside `prepareDefenseNight`):

- `daySegment`: `"morning" | "afternoon" | "evening"`
- Optionally `segmentsSpent`: bitmask or list of consumed segment ids for UI rewind.

**Advance segment** when an activity completes and its `durationSegments` is applied. If the next segment would pass `evening`, remaining segment-locked morning/afternoon-only offers **expire** (UI shows them greyed on the planner).

| Duration | Behaviour |
|----------|-----------|
| `1` | Consumes the current segment; advance to the next (morning → afternoon → evening). |
| `2` | Consumes current + next (e.g. morning + afternoon). |
| `3` | **Whole day** — only startable from morning (or with a clear warning if started later); after completion or fail, only evening remains for menu/night. |

**Exclusive activities** declare `segments: ["morning"]` (etc.). The planner only lists them when `daySegment` matches and the segment is not already spent.

### Failure = wasted time

When an adventure or timed activity **fails** (party wipe, flee without extract, objective failed):

- Apply **segment cost** already committed at **start** (time is spent).
- **No** run loot bundle, **no** quest completion, **no** fail tax (v1).
- Player returns to town / planner with narrative copy (“The day is lost; little to show for it.”).

Death inside defense at night is unchanged.

---

## Gallows Square and the day / adventure menu

### Building behaviour change

Replace direct `startsNight` on `town_special_gallows_square` with a flag such as `opensDayPlanner: true` (exact key documented in `DATA_FIELDS.md` when implemented).

`townBuildingMenu.ts` routes to **open day planner** instead of `result.kind === "startNight"`.

### Menu responsibilities

Single hub (panel or lazy scene over Town, same pause pattern as Fortify / endless setup):

1. **Segment strip** — morning / afternoon / evening; shows current segment and spent segments.
2. **Activity list** — filtered by segment, unlocks (`night`, `flags`, buildings), and remaining time.
3. **Adventures** — area list, size/duration hint (“Uses whole day”), **reward archetype chips**, fail = time only.
4. **Start night** — calls existing `beginDefenseNight` / `transitionToDefense` after confirming any in-progress day state is cleared.

**Copy:** Gallows plate label might read “Plan the day” or “Gallows Square” with subtext “Adventures & night watch” (polish later).

E2E: retarget `town-building-town_special_gallows_square` and golden-path flows to open planner, then start night from menu control (`data-e2e="start-night"` or similar).

---

## Activities (catalog)

Activities are data-driven rows (`public/data/day_activities.json` or split files). Common fields:

| Field | Meaning |
|-------|---------|
| `id` | Stable id |
| `segments` | Which segments may **start** this (`["evening"]` only, etc.) |
| `durationSegments` | 1, 2, or 3 |
| `exclusive` | If true, hidden outside listed segments |
| `unlockNight` / `flags` | Gates |
| `kind` | `adventure` \| `menu` \| `town` \| `shopSession` \| `meta` |
| `mapSize` | `none` \| `tiny` \| `small` \| `medium` \| `large` \| `xlarge` — see [Map size classes](#map-size-classes). Required when `kind === "adventure"`. |
| `adventureMapId` | Id in `adventure-maps.json` (or `graphId` for node-runner). Omit when `mapSize === "none"`. |
| `rewards` | Array of reward objects ([Reward archetypes](#reward-archetypes)); may reference `rewardsProfile` instead. |
| `rewardsProfile` | Named bundle in `public/data/day_reward_profiles.json` scaled by `night` (optional). |

Planner visibility: `canStart(save)` ⇔ current `day.segment` ∈ `segments` (or not `exclusive`), segment not in `day.spent`, `unlockNight` / `flags` satisfied, and if `durationSegments === 3` then `day.segment === "morning"` and enough unspent segments remain.

### Map size classes

| `mapSize` | Tile bounds (64 px) | Typical `durationSegments` | Encounter load |
|-----------|---------------------|----------------------------|----------------|
| `none` | — | 0–1 | Menu / town / shop only |
| `tiny` | 12×16 – 14×18 | 1 | 0–1 fight or gather nodes |
| `small` | 16×24 – 24×32 | 1 | 1–2 fights, one optional chest |
| `medium` | 32×40 – 32×48 | 1–2 | 3–5 fights or escort route |
| `large` | 48×64 – 48×80 | 3 | Multi-floor / boss |
| `xlarge` | 56×96+ | 3 | Siege rehearsal, pilgrimage legs |

Defense reference: **9×22** = `none` for adventures (defense-only).

### Mapping constraints (validation)

| Rule | Enforcement |
|------|-------------|
| `durationSegments === 3` | `segments` must include **only** `morning` as start; `mapSize` ≥ `large` unless `kind === "menu"` (pilgrimage cards). |
| `durationSegments === 2` | Start ∈ `morning`, `afternoon`; not `evening` unless spec says overnight (none in v1). |
| `exclusive: true` | `segments` lists exactly one segment name. |
| `kind: adventure` | `mapSize` not `none`; `adventureMapId` required. |
| `kind: menu` \| `town` \| `shopSession` | `mapSize: none`; rewards still allowed. |
| `unlockShop` in rewards | Often paired with `segments: ["evening"]` on the shop session, not only the unlock activity. |
| Fail v1 | Resolver skips entire `rewards` array; segment cost already applied at start. |

### Examples (fully mapped)

| `id` | `kind` | Start `segments` | `duration` | `exclusive` | `mapSize` | `adventureMapId` (illustrative) | Primary `rewards` |
|------|--------|------------------|------------|-------------|-----------|--------------------------------|-------------------|
| `short_hunt` | adventure | morning, afternoon | 1 | false | small | `adv-thicket-01` | `gold`, `loot` → `adventure-hunt-t1` |
| `caravan_escort` | adventure | afternoon | 2 | true | medium | `adv-road-escort-02` | `gold`, `unlockShop` → `shop-caravan` |
| `barrow_descent` | adventure | morning | 3 | false | large | `adv-barrow-deep` | `loot` → `adventure-delve-t3`, `permanentUpgrade` → `bag_row_5` |
| `shrine_offering` | menu | evening | 1 | true | none | — | `nightBuff` → `wardens-blessing` |
| `start_night` | meta | morning, afternoon, evening | 0 | false | none | — | — |

### JSON row (illustrative)

```json
{
  "id": "mist_hunt",
  "kind": "adventure",
  "label": "Mist hunt",
  "segments": ["morning"],
  "exclusive": true,
  "durationSegments": 1,
  "unlockNight": 4,
  "mapSize": "small",
  "adventureMapId": "adv-mist-grove",
  "rewardsProfile": "morning_hunt_standard",
  "rewards": [
    { "kind": "gold", "amountNightScale": 25 },
    { "kind": "loot", "tableId": "adventure-hunt-t1", "levelFromNight": true, "rolls": 1 }
  ]
}
```

**Existing town prep** (Fortify, shops, gear) remains available between segment commits unless a later milestone ties upgrades to segments.

---

## Reward archetypes

Day and adventure payouts should **vary by arc**, not only by numeric tier. Each activity or quest row declares one or more **reward bundles**; the planner and end-of-run summary show **icons by archetype** so players know what they are giving up when they skip a segment.

Design rules:

- **Optional but compelling:** archetypes unlock shortcuts (shop access, caps, permanents) that night gold alone cannot buy.
- **Failure (v1):** none of the bundle applies — time only.
- **Application:** same invariant as night end — scenes emit an `AdventureResult` / `DayActivityResult`; pure `adventureEndRules.ts` (or shared `dayRewardRules.ts`) applies grants to `SaveGame` once.

### Archetype catalog

| Archetype | `kind` (data) | Player value | Typical source | Save / systems touchpoints |
|-----------|---------------|--------------|----------------|----------------------------|
| **Currency & gear** | `gold`, `loot` | Immediate spend / equip | Any activity | `gold`, `rollLoot` → bag ([ITEMS.md](./ITEMS.md)) |
| **Special shop access** | `unlockShop` | Opens or upgrades a **vendor** not on the default town plate (segment-limited stock, better odds, unique catalogue) | Quest chain, evening exclusive, delve boss | `save.flags`, `save.shops` extension (`unlockedShopIds`, `activeVendorSessions`); town building or planner entry with `opensShop` + `requiresFlag` |
| **Temporary buffs** | `nightBuff` | Strong boost for **the next defense night only** (or “remaining day” where relevant) | Shrine, caravan, risky delve | `save.nightBuffs[]` with `{ id, stacks?, expiresAfterNight: true }`; consumed in `prepareDefenseNight` / Defense tick (damage, wall repair, spawn debuff, etc.) — data in `public/data/night_buffs.json` |
| **Support characters** | `allyUnlock` / `allyContract` | NPC **ally** for next night and/or next adventure (tank, healer, trapper, quartermaster) | Escort quests, rescue nodes | `save.allies` — roster id, contract nights remaining, loadout hooks; Defense spawns ally shell reusing enemy/player entity patterns |
| **Cap materials** | `townMaterial` | Stackable **materials** spent in town to raise **building level caps** or Yard/Fortify limits beyond vanilla `buildings.json` | Morning gather, mine delve | `save.materials: Record<materialId, number>`; spend at Witchlight / Yard / future town centre; raises per-building `maxLevel` or `maxStructuresByYardLevel` ceiling stored on save |
| **Permanent upgrades** | `permanentUpgrade` | One-time account-on-save unlock (new spell slot page, +bag row, trader request slot, structure type, talent point, damage vs elite) | Whole-day dungeon, storyline quest | `save.permanents: string[]` or typed map; checked by shop/talent/structure validators |
| **Access & routing** | `flag`, `unlockArea` | Gates new planner activities or map routes | Any | Existing `save.flags`, `adventure.unlockedAreaIds` |
| **Talent & meta** | `talentPoint` | +1 vigil (optional) | Boss quest, unbeaten bonus | `save.talents` ([TALENTS.md](./TALENTS.md)) |

Not every run rolls every archetype. **Activity design** should skew rewards (e.g. evening shrine → `nightBuff`; quarry morning → `townMaterial`; smuggler quest → `unlockShop`).

### Data shape (sketch)

Rewards are an array of discriminated objects on activities, quest steps, and adventure node clears:

```json
"rewards": [
  { "kind": "gold", "amount": 120 },
  { "kind": "loot", "tableId": "adventure-shrine-t2", "level": 8 },
  { "kind": "nightBuff", "buffId": "wardens-blessing", "durationNights": 1 },
  { "kind": "townMaterial", "materialId": "heartwood", "qty": 2 },
  { "kind": "unlockShop", "shopId": "twilight-peddler", "segments": ["evening"] },
  { "kind": "allyContract", "allyId": "gravedigger-mina", "nights": 2 },
  { "kind": "permanentUpgrade", "upgradeId": "bag_row_5" }
]
```

Resolver: `applyDayRewards(save, rewards, rng)` — idempotent per reward line where needed (permanents, unlockShop once).

### UI / planner

- Activity cards show **reward chips** (archetype icons + short label: “Night buff”, “Heartwood ×2”, “Unlock: Twilight peddler”).
- End screen groups haul by archetype (gear grid, buff banner, ally portrait, materials row).
- Special shops appear on town plates or **inside the day menu** while `save.shops.activeVendorSessions` matches current segment.

### Phasing (which archetypes when)

| Phase | Archetypes to ship |
|-------|-------------------|
| **P2** | `gold`, `loot`, `flag`, `unlockArea` |
| **P3** | `nightBuff`, first `townMaterial` + one cap spend site (e.g. Yard max structure count) |
| **P4** | `unlockShop` (evening vendor), whole-day permanents on large maps |
| **P5** | `allyContract`, quests mixing archetypes; `talentPoint` on select quests |
| **P6** | Balance pass across archetypes; sim hooks for material/permanent economy |

---

## Adventures and maps

### Scale vs defense

| Map class | Rough size (tiles @ 64 px) | Notes |
|-----------|----------------------------|--------|
| **Defense field** | 9×22 (campaign default) | Wall defense, Fortify band; **not** reused as adventure spaces |
| **Small adventure** | e.g. 16×24 – 24×32 | One or two encounters, quick segment filler |
| **Medium** | e.g. 32×48 | Multiple rooms / paths |
| **Large** | e.g. 48×80+ | Whole-day commitment, more loot tables / bosses |

Exact ids and dimensions live in **`public/data/adventure-maps.json`** (new file). Boot loads via `DataStore` like defense maps.

### Runtime

- **`AdventureScene`** (lazy-loaded): top-down real-time like Defense, but win condition is **node/area objectives**, not `townWallHp`.
- **Shared combat** gradually factored from `scenes/defense/*` (player, spells, consumables, damage, pooling).
- **Spawning** from adventure JSON (encounter groups), not campaign `waves.json`.
- **Loot** via `rollLoot(catalog, table, level, rng)` where tables appear in reward bundles; other archetypes use the same bundle resolver (not only item drops on the ground).

### End of adventure (invariant)

Mirror night end:

- Pure: `systems/adventureEndRules.ts` → `resolveAdventureEndSave` / `applyAdventureResultDetailed` in `GameState.ts`.
- Presentation only: `AdventureRunEnd` panel (haul, time spent).
- Adventure code does **not** patch gold/gear field-by-field in the scene.

On success, grants the activity’s **reward bundle** (all archetypes in [Reward archetypes](#reward-archetypes)); expected value per segment should beat passive town income — tune via sim later.

---

## Quests (phase after vertical slice)

- `public/data/quests.json` + `save.quests.progress`.
- Quest steps may require **segment-exclusive** turn-ins (evening board) or adventure clears.
- Step rewards use the same **archetype** vocabulary (e.g. rescue → `allyContract`; smuggle → `unlockShop`; quarry → `townMaterial`).

---

## Save shape (sketch)

Extend `SaveGame` with migration (`SAVE_VERSION` bump + fixture):

```ts
day?: {
  segment: "morning" | "afternoon" | "evening";
  /** Segments already consumed today (planner grey-out). */
  spent: ("morning" | "afternoon" | "evening")[];
  /** Active multi-segment run; cleared on return. */
  activeRun?: { activityId: string; adventureState: ... };
};
quests?: { progress: Record<string, QuestProgress> };
adventure?: { unlockedAreaIds: string[] };
/** Stacks for cap-raise spends (Milestone G/K). */
materials?: Record<string, number>;
/** Next-night (or tagged) buffs from day content. */
nightBuffs?: Array<{ buffId: string; nightsLeft: number }>;
/** Support roster contracts. */
allies?: Array<{ allyId: string; nightsLeft: number }>;
/** One-time unlock ids (bag rows, vendors, mechanics). */
permanents?: string[];
/** Extra shop sessions / unlocked vendor ids. */
shops?: /* extends SaveShops */ {
  unlockedShopIds?: string[];
  /** Vendor available only in listed segments today. */
  segmentShops?: Array<{ shopId: string; segments: ("morning"|"afternoon"|"evening")[] }>;
};
```

Reset `day` when `prepareDefenseNight` runs (new calendar day after night). Consume or decrement `nightBuffs` / ally `nightsLeft` according to `night_buffs.json` rules when night starts or ends.

---

## Implementation phases

One logical PR per phase when possible; each phase updates `DATA_FIELDS.md` / tests as needed.

| Phase | Deliverable |
|-------|-------------|
| **P0** | This doc + roadmap link; agree JSON filenames; planner wireframes / E2E ids |
| **P1** | Day planner shell from Gallows; segment state on save; **Start night** from menu; no adventures yet |
| **P2** | One **small** adventure map + `AdventureScene` + fail=wasted time + success loot; 1-segment activity |
| **P3** | Segment-exclusive activities (morning vs evening); medium map (2 segments) |
| **P4** | **Whole-day** large map + planner UX for 3-segment commit |
| **P5** | Quests + evening-exclusive board; `allyContract`, `unlockShop`, mixed archetype rewards |
| **P6** | More maps/content; reward balance across archetypes; optional `sim:economy` adventurer profile; art pass |

**P1 migration note:** `town_special_gallows_square` loses `startsNight`, gains `opensDayPlanner`; night start only via menu (and tests updated).

---

## Testing

| Layer | Expectation |
|-------|-------------|
| Pure rules | Segment advance, fail consumes time without loot, `resolveAdventureEndSave` |
| Scene | `DayPlanner` / `AdventureScene` `*.scene.test.ts` |
| E2E | Gallows → menu → start night; optional adventure haul in bag |
| Data | `check:data`, `docParity`, `docs:sync` rows for new JSON |

---

## Content ideas — things to do and things that can happen

Backlog for designers and implementers. Not a commitment to ship every row. Each row below is a **full mapping**: `id`, `kind`, when it may **start**, time cost, **map**, and **reward bundle**. Combat adventures should name a concrete `adventureMapId` stub for data work.

### Morning-only (dawn, markets waking, scouts out)

| `id` | `kind` | Start | Dur | Excl | `mapSize` | `adventureMapId` | `rewards` (success) | Notes |
|------|--------|-------|-----|------|-----------|------------------|---------------------|-------|
| `mist_hunt` | adventure | morning | 1 | yes | small | `adv-mist-grove` | `gold` (night×25); `loot`×1 `adventure-hunt-t1` | Lantern posts lift fog |
| `heartwood_cutting` | adventure | morning | 1 | yes | small | `adv-pine-edge` | `townMaterial` `heartwood`×2–4 | Deep nodes optional skirmish |
| `refugee_column` | adventure | morning | 1 | yes | medium | `adv-west-path` | `allyContract` `militia-escort` 1n; `flag` `refugees_admitted` | Escort wagon abstract HP |
| `dawn_auction` | menu | morning | 1 | yes | none | — | Win: `loot`×1 auction pool; Lose: `gold` −bid | No combat |
| `well_blessing` | menu | morning | 1 | yes | none | — | Choice `nightBuff`: `wall_repair_boost` **or** `adventure_regen` | Mutually exclusive pick |
| `scout_report` | meta | morning | 0 | yes | none | — | `flag` `scout_intel_n{N}` (UI wave hint) | Free if unlocked; optional 0-duration |
| `grave_plot_survey` | adventure | morning | 1 | yes | tiny | `adv-churchyard` | `townMaterial` `mortar`×1; 15% `permanentUpgrade` `fortify_cap_+1` | Tag 3 plots objective |

### Afternoon-only (heat, trade roads, workers in the yard)

| `id` | `kind` | Start | Dur | Excl | `mapSize` | `adventureMapId` | `rewards` (success) | Notes |
|------|--------|-------|-----|------|-----------|------------------|---------------------|-------|
| `caravan_escort` | adventure | afternoon | 2 | yes | medium | `adv-trade-road-02` | `gold` (night×40); `unlockShop` `shop-caravan` | Spans afternoon block |
| `quarry_run` | adventure | afternoon | 2 | yes | medium | `adv-quarry-pit` | `townMaterial` `stone`×4–6 | Wave breaks between nests |
| `bandit_toll` | menu | afternoon | 1 | yes | none | — | Pay: `gold` −80; Fight: `loot` `adventure-bandit`; Intimidate: `flag` `toll_intimidated` | Branch rewards |
| `plague_clinic_trial` | menu | afternoon | 1 | yes | none | — | `nightBuff` pick: `resist_curse` / `resist_slow` | Ties Plague Clinic building |
| `yard_rush` | town | afternoon | 1 | yes | none | — | `flag` `fortify_repair_discount_50` (tonight quote) | Requires `materials`≥1 to spend optional |
| `duelling_pit` | adventure | afternoon | 1 | yes | tiny | `adv-pit-circle` | `loot`×1 `adventure-weapons-bias` | Single elite |
| `smugglers_crawl` | adventure | afternoon | 2 | yes | medium | `adv-smuggler-tunnels` | `unlockShop` `shop-smuggler`; `loot`×1 quiet bonus table | Alarm swaps loot table id |

### Evening-only (lamps lit, councils, last doors open)

| `id` | `kind` | Start | Dur | Excl | `mapSize` | `adventureMapId` | `rewards` (success) | Notes |
|------|--------|-------|-----|------|-----------|------------------|---------------------|-------|
| `twilight_peddler` | shopSession | evening | 1 | yes | none | — | Opens `shop-twilight` this segment; buy `nightBuff` scroll consumables | `unlockShop` prerequisite flag |
| `town_council` | menu | evening | 1 | yes | none | — | Pick 1: `flag` trader_discount_10 / `townMaterial` quota +2 / `nightBuff` `wall_hp_tomorrow` | Civic boon |
| `memorial_rite` | menu | evening | 1 | yes | none | — | `nightBuff` `morale_break` OR cost `gold` 50 + stronger stack | Optional material cost variant |
| `witching_hour_delve` | adventure | evening | 1 | yes | small | `adv-witching-crypt` | `loot` `adventure-spell-risk`; `nightBuff` `spell_power` | High enemy spell dmg modifier on map |
| `buy_request_deadline` | meta | evening | 0 | no | none | — | `gold` +15% on fulfilled Wants turn-in | Hooks trader UI |
| `night_watch_briefing` | menu | evening | 0 | yes | none | — | Sets `allyContract` spawn lane `north` \| `south` | Requires active ally |
| `gallows_oath` | menu | evening | 0 | no | none | — | Accept: malus `nightBuff` `wall_hp_cap_-5pct`; bonus `loot` tier +1 tonight | From day planner / Gallows |

### Whole-day commitments (morning start only, `durationSegments: 3`)

| `id` | `kind` | Start | Dur | Excl | `mapSize` | `adventureMapId` | `rewards` (success) | Notes |
|------|--------|-------|-----|------|-----------|------------------|---------------------|-------|
| `barrow_descent` | adventure | morning | 3 | no | large | `adv-barrow-deep` | `loot`×2 `adventure-delve-t3`; `permanentUpgrade` one of pool | Miniboss node |
| `burn_the_hive` | adventure | morning | 3 | no | large | `adv-hive-hollow` | `townMaterial` `resin`×8; `flag` `hive_burned` | Torch / egg objectives |
| `lost_settlement` | adventure | morning | 3 | no | large | `adv-lost-hamlet` | `unlockShop` `shop-ruin-merchant`; `permanentUpgrade` `trader_request_slot` | Exploration flags on ruins |
| `siege_rehearsal` | adventure | morning | 3 | no | xlarge | `adv-rehearsal-field` | Score S/A/B → `townMaterial` 6/4/2; `nightBuff` `rehearsal_focus` | No wall lose condition |
| `pilgrimage_loop` | menu | morning | 3 | no | none | `graph-pilgrimage-01` | Camp AM: `gold`; PM: `townMaterial`; Eve: `nightBuff` + choice `loot` | Three in-menu card beats; optional skirmish `small` sub-maps per leg |

### Reward profiles (scale by `save.night`)

Profiles group repeated bundles; activities reference by id.

| Profile id | Night band | Resolved bundle (typical) |
|------------|------------|---------------------------|
| `morning_hunt_standard` | 1–8 | `gold` night×20; `loot`×1 `adventure-hunt-t1` |
| `morning_hunt_standard` | 9–16 | `gold` night×35; `loot`×1 `adventure-hunt-t2` |
| `afternoon_escort_standard` | 6+ | `gold` night×40; 50% `unlockShop` if not owned |
| `evening_witching` | 10+ | `loot` `adventure-spell-risk`; `nightBuff` `spell_power` 1n |
| `whole_day_delve` | 12+ | `loot`×2 `adventure-delve-t3`; roll `permanentUpgrade` pool once |

### Segment ↔ map size ↔ duration (quick reference)

| If player commits… | Start segment | Duration | Map |
|--------------------|-----------------|----------|-----|
| 1-segment hunt / duel / witching delve | morning, afternoon, or evening (per row) | 1 | tiny – small |
| 2-segment escort / quarry / smuggler | afternoon (usually) | 2 | medium |
| Whole day delve / hive / rehearsal | **morning only** | 3 | large – xlarge |
| Evening shop / council / rite | evening | 1 | none |
| 0-duration briefing / oath / scout | matching segment | 0 | none |

After a **3-segment** activity, **evening** may still be unspent (per open follow-up); only morning+afternoon are consumed by the activity start rules.

### Things that can happen **during** an adventure (events)

Placed on `adventureMapId` node graph or random tables. Events **modify** the parent activity’s reward resolve step (add lines or swap table id); they do not change segment/map sizing.

| Event `id` | Parent `mapSize` (typical) | Trigger | Reward mapping on success |
|------------|--------------------------|---------|---------------------------|
| `ambush` | small – medium | Choke tile | No extra archetype; clears path (fail = time only if wipe) |
| `merchant_distress` | medium | Random node | Add `unlockShop` `shop-itinerant` OR `gold` night×15 |
| `shrine_choice` | any | Interact | Pick one `nightBuff` from pair; no loot |
| `trap_cache` | small – large | Search | Add consumable ids now OR add `flag` `alarm_raised` → harder spawn, `loot` table +1 tier |
| `collapsing_tunnel` | medium – large | Timer | Missed optional chest only (`loot` roll skipped) |
| `rival_adventurer` | medium | Rare node | Win: full parent bundle; Lose: 50% `gold` portion only |
| `blood_moon_swell` | small (evening) | Map modifier | Enemy +20%; parent `loot` uses `tableId+1` tier |
| `ally_introduction` | medium | Quest flag on map | Append `allyContract` 2n at run end |
| `map_fork` | large | Node | Left: +`townMaterial`; Right: +`loot`; Straight: boss +`permanentUpgrade` chance |
| `extraction_flare` | any | Player action | `applyDayRewards` at 50% numeric/`rolls` on all `gold`/`loot` lines |

### Town-side moments (no combat map)

| `id` | `kind` | Start | Dur | `mapSize` | `rewards` | Notes |
|------|--------|-------|-----|-----------|-----------|-------|
| `fortify_inspector` | meta | any | 0 | none | — (UI hint only) | Free |
| `talent_lecture` | town | afternoon | 1 | none | One free single-node respec | Consumes segment |
| `blacksmith_rush_order` | town | morning | 1 | none | `flag` `blacksmith_masterwork_reroll` | Gold sink in blacksmith UI |
| `rumour_at_stall` | meta | evening | 1 | none | `flag` `hidden_activity_{id}` tomorrow | Reveals one row in planner |
| `wall_mourning` | menu | evening | 1 | none | `nightBuff` `comeback_morale` | Requires lost previous night |

### Pairing segments with tone

- **Morning:** preparation, gathering, information, contracts that start pipelines.
- **Afternoon:** travel, escort, economy, physical work (quarry, yard).
- **Evening:** shops that vanish at night, councils, oaths, buffs that apply to **imminent** defense.

### Anti-repetition knobs (later)

- Weight activities by `night` band and `flags` so whole-day delves do not appear three days in a row.
- “Rumour” flags rotate which evening vendor is available.
- Seasonal pools (post-v1): harvest week = more `townMaterial`, plague week = more clinic events.

---

## Open follow-ups (not blocking P0)

- Whether **evening-only** activities can run after a whole-day adventure (recommend: yes — evening remains unless spent).
- Music / title for planner vs town.
- Eventually: fail state beyond wasted time (durability, injury) — explicitly out of v1.

## Related docs

[ROADMAP.md](../ROADMAP.md) · [AGENTS.md](./AGENTS.md) · [ITEMS.md](./ITEMS.md) · [DATA_FIELDS.md](./DATA_FIELDS.md) · [STRUCTURES.md](./STRUCTURES.md)