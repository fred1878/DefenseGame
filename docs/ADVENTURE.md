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
| `nightMin` | First campaign **night** (`save.night`) this row appears in the planner (inclusive). Shorthand in tables: `6+` = `nightMin: 6`, no max. |
| `nightMax` | Last night the row is offered (inclusive). **Omit** = no upper bound (stays available for nights 26+ with fallback wave content). |
| `flags` | Extra gates (`requiresAll` / `requiresAny`); night range is separate. |
| `kind` | `adventure` \| `menu` \| `town` \| `shopSession` \| `meta` |
| `mapSize` | `none` \| `tiny` \| `small` \| `medium` \| `large` \| `xlarge` — see [Map size classes](#map-size-classes). Required when `kind === "adventure"`. |
| `adventureMapId` | Single map in `adventure-maps.json`. Omit when `routeId` is set or `mapSize === "none"`. |
| `routeId` | Multi-map journey in `adventure_routes.json` ([Multi-map adventures](#multi-map-adventures-travel-between-maps)). |
| `rewards` | Array of reward objects ([Reward archetypes](#reward-archetypes)); may reference `rewardsProfile` instead. |
| `rewardsProfile` | Named bundle in `public/data/day_reward_profiles.json` scaled by `night` (optional). |

Planner visibility:

```text
canStart(save) :=
  nightMin ≤ save.night ≤ (nightMax ?? ∞)
  ∧ flags satisfied
  ∧ current day.segment ∈ segments (and exclusive rules)
  ∧ segment not in day.spent
  ∧ (durationSegments < 3 ∨ day.segment === "morning")
  ∧ enough unspent segments for durationSegments
```

**UI:** grey out with “Opens night N” or “Ended after night N”; rumour flags can surface a row one night before `nightMin` as “coming tomorrow” (optional).

**Legacy:** single-threshold `unlockNight` in old drafts = `nightMin`; migrate rows when `day_activities.json` lands.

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
| `nightMin` / `nightMax` | `nightMin` ≥ 1; if `nightMax` set, `nightMax` ≥ `nightMin`. Reward profiles still scale inside the window. |

### Night pacing (campaign bands)

Use **narrow windows** for tutorial or tuned rewards; use **open max** for staples (well blessing, start night).

| Band | `save.night` (typical) | Planner intent |
|------|------------------------|----------------|
| Early | 1–7 | Few adventures; menus (`well_blessing`); no whole-day |
| Mid | 8–16 | Most escorts, materials, first evening shops |
| Late | 17–25 | Whole-day delves, duels, high-risk spell delves |
| Post-authoring | 26+ | Rows without `nightMax`; profiles use clamped tier |

### Examples (fully mapped)

| `id` | Nights | `kind` | Start `segments` | `duration` | `exclusive` | `mapSize` | `adventureMapId` | Primary `rewards` |
|------|--------|--------|------------------|------------|-------------|-----------|------------------|-------------------|
| `short_hunt` | 3–12 | adventure | morning, afternoon | 1 | false | small | `adv-thicket-01` | `gold`, `loot` → `adventure-hunt-t1` |
| `caravan_escort` | 6–16 | adventure | afternoon | 2 | true | medium | `adv-road-escort-02` | `gold`, `unlockShop` → `shop-caravan` |
| `barrow_descent` | 12–20 | adventure | morning | 3 | false | large | `adv-barrow-deep` | `loot` → `adventure-delve-t3`, `permanentUpgrade` |
| `shrine_offering` | 5–18 | menu | evening | 1 | true | none | — | `nightBuff` → `wardens-blessing` |
| `start_night` | 1+ | meta | morning, afternoon, evening | 0 | false | none | — | — |

### JSON row (illustrative)

```json
{
  "id": "mist_hunt",
  "kind": "adventure",
  "label": "Mist hunt",
  "segments": ["morning"],
  "exclusive": true,
  "durationSegments": 1,
  "nightMin": 4,
  "nightMax": 10,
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

**Defense anchor:** campaign wall night uses `night-road` — the **North Road approach** directly south of the palisade (9×22). Day content radiates **west, east, and north** from the settlement; copy should never confuse Fortify grid with adventure locales.

### World geography (concrete locations)

Each `adventureMapId` has a fixed place name for quests, travel UI, and rumour text.

| `adventureMapId` | Location (player-facing) | Bearing from town | Notes |
|------------------|---------------------------|-------------------|--------|
| `adv-mist-grove` | **Morrow Copse** | West | Mist hunt; lantern posts along brook |
| `adv-pine-edge` | **Lantern Pine Ridge** | Northwest | Heartwood; overlooks wall in distance |
| `adv-churchyard` | **Saint Vey’s Outer Yard** | Adjacent (Gravewright) | Tiny; shares church trail with Yard |
| `adv-west-path` | **West Debt Road** | West | Refugee leg 1 |
| `adv-shanty-culvert` | **Shanty Culvert** | West | Refugee leg 2; wagons shelter under road |
| `adv-trade-road-02` | **Salt Ell Road** (west bend) | Southwest | Caravan leg 1 |
| `adv-copper-ford` | **Copper Ford** | South | Caravan leg 2; shallow crossing |
| `adv-quarry-pit` | **Broken Tooth Quarry** | East bluffs | Stone nests; cranes abandoned |
| `adv-pit-circle` | **Back Pit** (behind Gallows) | Town edge | Duels; not on public square |
| `adv-smuggler-cellars` | **Market Undercellars** | Under market hill | Smuggler leg 1 |
| `adv-smuggler-tunnels` | **Undercroft Slip** | Under town / river lip | Smuggler leg 2 |
| `adv-smuggler-jetty` | **Blackwater Jetty** | South river | Smuggler leg 3 (quiet exit) |
| `adv-witching-crypt` | **Widow’s Walk Crypt** | Northeast church crawl | Evening spell delve |
| `adv-barrow-approach` | **Kings’ Sleeve** (barrow crown) | Far north | Barrow leg 1; grassy mounds |
| `adv-barrow-deep` | **Barrow Deep** (ossuary hall) | Far north | Barrow leg 2; whole-day core |
| `adv-hive-rim` | **Resin Hive Rim** | Northeast | Hive leg 1; burnt trees |
| `adv-hive-hollow` | **Brood Hollow** | Northeast sink | Hive leg 2–3 interior |
| `adv-hamlet-gate` | **Cinderford Gate** | Far east | Lost hamlet leg 1 |
| `adv-lost-hamlet` | **Cinderford Forum** | Far east | Hamlet leg 2; ruined square |
| `adv-hamlet-reliquary` | **Cinderford Reliquary** | Far east | Hamlet leg 3; deed vault |
| `adv-rehearsal-field` | **Mustermead** | North of wall | Siege rehearsal; wide field |
| `adv-waystone-heath` | **Waystone Heath** | Southeast pilgrimage | Standing stones |
| `adv-sunken-chapel` | **Sunken Chapel of Kairos** | Southeast | Pilgrimage eve leg |

Town hubs (no combat map): **Gallows Square**, **Night Market**, **Gravewright’s Yard**, **Witchlight Beacon**, **Evening Quest Board** (planner).

### Multi-map adventures (travel between maps)

Some activities use **more than one** `adventureMapId` in sequence. Player clears a leg → **travel beat** (loading interstitial or short menu card) → next leg. Segment cost is on the **activity**, not per leg (unless a leg specifies extra `travel.segments`).

**Data:** `public/data/adventure_routes.json` (routes) referenced by activities:

```json
{
  "routes": [
    {
      "id": "route_caravan_escort",
      "legs": [
        {
          "adventureMapId": "adv-trade-road-02",
          "locationLabel": "Salt Ell Road (west bend)",
          "objective": "Clear the overlook ambush"
        },
        {
          "travel": { "label": "Wagon descent to the ford", "kind": "cutscene" }
        },
        {
          "adventureMapId": "adv-copper-ford",
          "locationLabel": "Copper Ford",
          "objective": "Hold the crossing until the wagon passes"
        }
      ]
    }
  ]
}
```

| Field | Meaning |
|-------|---------|
| `routeId` on activity | Replaces lone `adventureMapId` when present |
| `legs[]` | Alternating **map legs** and `travel` objects |
| `travel.kind` | `cutscene` (default), `menu` (pilgrimage card), `townGate` (brief return to staging — rare) |
| Fail v1 | Wipe on **current leg** only → retry leg; segment already spent for the day |

**Activities using routes (target):**

| Activity `id` | `routeId` | Locations (in order) | Maps | Seg |
|---------------|-----------|----------------------|------|-----|
| `caravan_escort` | `route_caravan_escort` | Salt Ell Road → Copper Ford | 2× medium | 2 |
| `refugee_column` | `route_refugee_column` | West Debt Road → **Shanty Culvert** (`adv-shanty-culvert`) | medium + small | 1 |
| `smugglers_crawl` | `route_smuggler_crawl` | Undercellars → Undercroft Slip → Blackwater Jetty | small + medium + small | 2 |
| `barrow_descent` | `route_barrow_descent` | Kings’ Sleeve → Barrow Deep | medium + large | 3 |
| `burn_the_hive` | `route_hive_burn` | Resin Hive Rim → Brood Hollow | medium + large | 3 |
| `lost_settlement` | `route_cinderford` | Cinderford Gate → Forum → Reliquary | 3× large-ish legs | 3 |
| `pilgrimage_loop` | `route_pilgrimage` | Town gate → Waystone Heath → Sunken Chapel (+ return card) | 2× small + menu | 3 |
| `siege_rehearsal` | — (single) | Mustermead only | xlarge | 3 |

Single-map activities (`mist_hunt`, `quarry_run`, …) keep one `adventureMapId` and one location.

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

## Quests

Quests are **optional** story and economy threads that stitch together **day segments**, **adventures**, and existing town loops (trader Wants, Fortify, nights). They pay with the same [reward archetypes](#reward-archetypes) as activities, often mixing several in one chain. Target implementation: **P5** after planner + adventures exist; data can land earlier as stubs.

### Principles

- **Well rewarded:** a finished chain should beat ad-hoc grinding the same segments (permanents, shops, allies, talent point on capstones).
- **Never hard-block nights:** incomplete quests do not prevent **Start night**; at most they leave rewards unclaimed.
- **Fail v1:** failing an adventure step loses **time** only; quest state stays on the current step (retry tomorrow). No quest “fail” state unless a step explicitly sets a timed deadline (none in v1).
- **One active step** per quest; board shows available + active count.
- **Segment flavour:** many turn-ins and petitions are **evening-only**; scouting and gathers skew **morning**.

### Data (`public/data/quests.json`)

```json
{
  "quests": [
    {
      "id": "quest_courier_lost",
      "label": "The lost courier",
      "giver": "town_special_market_stall_night",
      "nightMin": 4,
      "nightMax": 12,
      "prerequisiteQuestIds": [],
      "requiresFlags": [],
      "setsFlagOnComplete": "courier_rescued",
      "steps": [
        {
          "id": "search",
          "kind": "completeActivity",
          "activityId": "mist_hunt",
          "objective": "Search the mist grove",
          "segments": ["morning", "afternoon"],
          "rewards": []
        },
        {
          "id": "report",
          "kind": "eveningTurnIn",
          "segments": ["evening"],
          "rewards": [
            { "kind": "gold", "amount": 90 },
            { "kind": "unlockShop", "shopId": "shop-itinerant" }
          ]
        }
      ]
    }
  ]
}
```

| Field | Meaning |
|-------|---------|
| `nightMin` / `nightMax` | Quest appears on board / auto-offers only in this campaign night window (same semantics as activities). |
| `prerequisiteQuestIds` | All must be `completed` before this quest is **available**. |
| `requiresFlags` / `setsFlagOnComplete` | Routing and activity unlocks. |
| `giver` | Town building id or `evening_board` for planner-only pickup. |
| `chainId` | Optional.group for UI (`chain_trade`, `chain_delve`). Short/long rules below. |
| `chainRole` | `short` \| `long` \| `capstone` (within a spine) — documentation + planner badge. |
| `steps[]` | Linear order; `save.quests.progress[questId].stepIndex` points at current step. |

### Step kinds (`steps[].kind`)

| `kind` | Player action | Typical segment | Advances when |
|--------|---------------|-----------------|---------------|
| `completeActivity` | Run a `day_activities.json` id (adventure or menu) | per activity | Activity succeeds (fail = time only, no advance) |
| `eveningTurnIn` | Open evening quest board / giver | evening | Player confirms turn-in |
| `deliverItem` | Hand in gear from bag (tag or id) | evening | Item removed + validate |
| `deliverMaterial` | Spend `save.materials` stacks | afternoon, evening | Qty satisfied |
| `traderWant` | Complete existing buy-request line | any (Wants tab) | Request fulfilled |
| `winNight` | Finish defense | — | Next day after won night (optional `minWallHpPct`) |
| `buildInFortify` | Place / upgrade structure type | any (Fortify) | Layout validates |
| `collectFlag` | Automatic | — | `save.flags` contains id |
| `chooseMenu` | Branch narrative | per step | Menu choice id recorded |

Rewards on a step may be **empty** (milestone only) or grant on advance via `applyDayRewards`. Capstone steps usually carry the **`permanentUpgrade`**, `talentPoint`, or `unlockShop`.

### Save progress

```ts
type QuestProgress = {
  status: "available" | "active" | "completed";
  stepIndex: number;
  /** Branch choices, partial counts, etc. */
  counters?: Record<string, number>;
  /** Night when activated; for UI “day 2 of quest” copy. */
  startedNight?: number;
};
```

`save.quests.progress` keyed by `questId`. **Available** quests show on the **Quest board** (evening segment tab in day planner, or giver building). Accepting sets **active**. Completing last step sets **completed** and applies `setsFlagOnComplete`.

### UI surfaces

| Surface | Role |
|---------|------|
| **Day planner → Quests tab** | Lists available/active; links to required activity with segment + night grey-out |
| **Evening board** | Exclusive turn-ins (`eveningTurnIn`, `deliverItem`, council petitions) |
| **Giver building plate** | Badge when a quest step targets that building |
| **Adventure HUD** | Optional pin: “Quest: destroy ward nests (2/3)” |

### Quest ↔ activity mapping

| Relationship | Example |
|--------------|---------|
| Quest **requires** activity | Step `completeActivity` → `quarry_run` |
| Activity **requires** quest flag | `smugglers_crawl` needs `quest_smuggler_intro` step 1 done |
| Quest **unlocks** activity tomorrow | `rumour_at_stall` sets `hidden_activity_*` |
| Parallel steps | v2; v1 stays linear chains |

---

### Chain length classes

| Class | Steps (quest) | Calendar days (typical) | Segment budget (player) | Maps |
|-------|---------------|-------------------------|-------------------------|------|
| **Short chain** | 2–3 | **1–2** (one `winNight` gap at most) | **≤3** segment spends | `none`, `tiny`, or **one** `small` |
| **Long chain** | 4+ **or** any whole-day activity **or** 3+ calendar days | **3–6+** | **4+** segments (includes ×3 whole-day) | **medium+**; often **large** / `xlarge` |
| **Meta spine** | 3+ quests via `prerequisiteQuestIds` | Spread across campaign nights | Sum of linked quests | Escalating per quest |

**Segment budget** = sum of `durationSegments` on activities mandated by steps, plus one evening turn-in per step that needs E (0-cost menus don’t add map time). `winNight` steps cost a night, not a day segment.

---

### Short chains — full mapping

Each row is one **quest** (`chainRole: short`). **Seg** = segments spent that day on the step. **Where** lists player-facing locations in order; **Maps** = single `adventureMapId` or `routeId` legs.

| `chainId` | `id` | Nights | Steps | Days | Seg | Segments | Where (locations) | Maps / route | Rewards (→ final) |
|-----------|------|--------|-------|------|-----|----------|-------------------|--------------|-------------------|
| `chain_courier` | `quest_courier_lost` | 4–12 | 2 | 1–2 | 2 | M/A → E | **Morrow Copse** → Night Market stall | `adv-mist-grove` (small) | — → `gold` 90, `shop-itinerant` |
| `chain_trade` | `quest_trader_intro_want` | 6+ | 2 | 1–2 | 0–1 | Wants → E | Night Market → Evening board | — | `gold` tip → `trader_favour` |
| `chain_oath` | `quest_first_oath` | 5–14 | 3 | 2 | 1 | E → night → E | Gallows Square → (wall night) → Gallows | — | `loot` oath → `oath_keeper` |
| `chain_memorial` | `quest_memorial_name` | 3+ | 2 | 1 | 2 | E → E | Evening board → **Saint Vey’s** memorial | `memorial_rite` (none) | → `comeback_morale` |
| `chain_duel` | `quest_duel_champion` | 10–20 | 2 | 2 | 1 | A → night | **Back Pit** → North Road night | `adv-pit-circle` (tiny) | → unique polearm |
| `chain_kindling` | `quest_beacon_kindling` | 3–10 | 2 | 1–2 | 2 | M×2 → E | **Lantern Pine Ridge** (×2 runs) → Witchlight Beacon | `adv-pine-edge` (small) | material → `wall_repair_boost` |
| `chain_caravan` | `quest_caravan_rights` | 6–16 | 2 | 2 | 3 | A → E | **Salt Ell Road** → travel → **Copper Ford** → Evening board | `route_caravan_escort` | → `gold`, `shop-caravan` |
| `chain_churchyard` | `quest_churchyard_tags` | 8–16 | 2 | 1–2 | 2 | M → Fortify | **Saint Vey’s Outer Yard** → Gravewright’s Yard | `adv-churchyard` (tiny) | → `fortify_cap_+1` |

**Short chain design target:** 1–2 calendar days; **one map or one two-leg route**; payout 1–2 archetypes.

---

### Long chains — full mapping

| `chainId` | `id` | Nights | Steps | Days | Seg | Flow | Where (locations in order) | Maps / route | Rewards (→ capstone) |
|-----------|------|--------|-------|------|-----|------|----------------------------|--------------|----------------------|
| `chain_refugee` | `quest_refugee_escort` | 5–15 | 3 | 2–3 | 3 | M → A → E | **West Debt Road** → **Shanty Culvert** → Town council | `route_refugee_column` | → `militia-captain` 3n |
| `chain_smuggle` | `quest_smuggler_debt` | 12–22 | 3 | 2–3 | 3 | E / A → E | Evening board OR **Undercellars** → **Undercroft** → **Blackwater Jetty** | `route_smuggler_crawl` | → `shop-smuggler`, `loot` |
| `chain_quarry` | `quest_quarry_charter` | 5–14 | 3 | 2–3 | 3 | A → deliver → Yard | **Broken Tooth Quarry** → Gravewright’s Yard | `adv-quarry-pit` (medium, 2 seg) | → `yard_discount` |
| `chain_clinic` | `quest_clinic_sample` | 7–20 | 3 | 3 | 1 | A → night → E | **Plague Clinic** (menu) → North Road night → Clinic | — | → `resist_plague`, `talentPoint` |
| `chain_barrow` | `quest_barrow_witness` | 12–20 | 3 | 2–3 | 4 | E → M → E | Evening board → **Kings’ Sleeve** → travel → **Barrow Deep** → Evening relic | `route_barrow_descent` | → `permanentUpgrade` relic pool |
| `chain_hive` | `quest_hive_fumigation` | 14–22 | 3 | 2–3 | 4 | M → flag → E | **Resin Hive Rim** → **Brood Hollow** → Plague Clinic pay | `route_hive_burn` | → `swarm_weak` 2n |
| `chain_hamlet` | `quest_lost_hamlet_deed` | 16–25 | 3 | 4+ | 4 | day → E → E | **Cinderford Gate** → **Forum** → **Reliquary** → council ×2 | `route_cinderford` | → ruin shop + `trader_request_slot` |
| `chain_siege` | `quest_siege_drill` | 10–18 | 2 | 2 | 4 | M → night | **Mustermead** → North Road night (wall check) | `adv-rehearsal-field` (xlarge) | → `squire` 2n |
| `chain_pilgrim` | `quest_pilgrimage_relic` | 8–16 | 2 | 2 | 4 | M → E | Town gate → **Waystone Heath** → travel → **Sunken Chapel** → Evening board | `route_pilgrimage` | → `nightBuff` + `talentPoint` |
| `chain_elite` | `quest_elite_hunter` | 18–25 | 2 | 3+ | 2+ | 2× hunt → Wants | Player picks: e.g. **Brood Hollow** boss fork + **Barrow Deep** fork | 2× `large` legs | → epic `loot` |
| `chain_well` | `quest_well_patron` | 2+ | 3 | 3+ | 3 | M×3 | **Haunted Well** (blessing menu) ×3 mornings | — | → `well_blessing_both` |
| `chain_scout` | `quest_scout_network` | 6+ | 5 | 5+ | 0 | M×5 | Gallows scout reports (intel only) | — | → permanent wave intel |

**Long chain design target:** memorable set-piece map or multi-day obligation; **3+ archetypes** on capstone; justifies narrow `nightMax` where permanents appear.

---

### Meta spines (long chains linked)

Spines sequence **short → short → long/capstone** quests. **Total** columns are approximate if player runs minimal segment path.

| Spine `chainId` | Quest order | Nights | Est. seg | Places touched (campaign arc) | Spine capstone rewards |
|-----------------|-------------|--------|----------|--------------------------------|------------------------|
| **`chain_trade`** | intro → caravan → smuggler debt | 6–22 | 6–8 | Night Market → Salt Ell / Copper Ford → Undercellars / Jetty | `shop-caravan` + `shop-smuggler` |
| **`chain_fortify`** | kindling → churchyard → quarry | 3–14 | 7–8 | Lantern Pine → Saint Vey’s Yard → Broken Tooth → Gravewright | wall `nightBuff` + fortify cap + Yard flag |
| **`chain_companion`** | refugee → siege drill → elite | 5–25 | 9–11 | West Debt / Culvert → Mustermead → far boss locales | militia → squire → epic trophy |
| **`chain_delve`** | barrow → hive → hamlet | 12–25 | 12+ | Kings’ Sleeve / Deep → Resin Rim / Brood → Cinderford trilogy | relic permanent → swarm buff → ruin shop + request slot |

Players may enter a spine mid-way if `nightMin` allows and prerequisites are waived by flags (v2); v1 requires full order.

---

### Master map: idea → segment → location(s) → map → reward

| Activity `id` | Quests | Start | Dur | Where | `mapId` / `routeId` | Rewards (activity) | Quest capstone extra |
|---------------|--------|-------|-----|-------|---------------------|--------------------|-------------------------|
| `mist_hunt` | courier | M | 1 | Morrow Copse | `adv-mist-grove` | `gold`, `loot` | `shop-itinerant` |
| `heartwood_cutting` | kindling | M | 1 | Lantern Pine Ridge | `adv-pine-edge` | `townMaterial` | `wall_repair_boost` |
| `grave_plot_survey` | churchyard | M | 1 | Saint Vey’s Outer Yard | `adv-churchyard` | `mortar`, chance cap | `fortify_cap_+1` |
| `refugee_column` | refugee | M | 1 | West Debt Road → Shanty Culvert | `route_refugee_column` | `allyContract` 1n | militia captain |
| `caravan_escort` | caravan | A | 2 | Salt Ell Road → Copper Ford | `route_caravan_escort` | `gold`, caravan shop | charter `gold` |
| `quarry_run` | quarry | A | 2 | Broken Tooth Quarry | `adv-quarry-pit` | `stone` | Yard flag |
| `duelling_pit` | duel | A | 1 | Back Pit | `adv-pit-circle` | weapon `loot` | unique polearm |
| `smugglers_crawl` | smuggler | A | 2 | Undercellars → Undercroft → Jetty | `route_smuggler_crawl` | shop, `loot` | — |
| `barrow_descent` | barrow | M | 3 | Kings’ Sleeve → Barrow Deep | `route_barrow_descent` | `loot`×2, permanent pool | relic `gold` |
| `burn_the_hive` | hive | M | 3 | Hive Rim → Brood Hollow | `route_hive_burn` | `resin`, `flag` | `swarm_weak` |
| `lost_settlement` | hamlet | M | 3 | Cinderford Gate → Forum → Reliquary | `route_cinderford` | ruin shop, request slot | deed gate |
| `siege_rehearsal` | siege | M | 3 | Mustermead | `adv-rehearsal-field` | materials by score | `squire` |
| `pilgrimage_loop` | pilgrim | M | 3 | Waystone Heath → Sunken Chapel | `route_pilgrimage` | camp bundles | `talentPoint` |
| `witching_hour_delve` | (future) | E | 1 | Widow’s Walk Crypt | `adv-witching-crypt` | spell `loot` | — |
| `memorial_rite` | memorial | E | 1 | Saint Vey’s (rite) | — | `nightBuff` | — |
| `well_blessing` | well patron | M | 1 | Haunted Well | — | `nightBuff` pick | permanent both |
| `scout_report` | scout net | M | 0 | Gallows (intel) | — | `flag` | permanent intel |

---

### Sample fully mapped quest (reference)

`quest_barrow_witness` — **`route_barrow_descent`** (travel between barrow maps).

| Step | Nights | Seg | Kind | Where / target | On advance |
|------|--------|-----|------|----------------|------------|
| 0 `hear_rumor` | 12+ | E | `eveningTurnIn` | Evening board, **Gallows** annexe | `flag` `barrow_rumor` |
| 1a `approach` | 12–20 | M | *(route leg 1)* | **Kings’ Sleeve** barrow crown | clear overlook |
| 1b `travel` | — | — | `travel` | Cutscene: descent stair | — |
| 1c `descent` | 12–20 | M | *(route leg 2)* | **Barrow Deep** ossuary | activity `barrow_descent` complete |
| 2 `relic` | 12–20 | E | `deliverItem` | Evening board · `unique_barrow_relic` | `permanentUpgrade` `relic_slot`; `gold` 200 |

---

### Implementation notes (P5)

- Pure: `systems/questRules.ts` — `acceptQuest`, `advanceQuestStep`, `listAvailableQuests(save, segment, night)`.
- Hook `resolveAdventureEndSave` and night end to call `onQuestHook(save, event)`.
- Tests: step transitions, night window, prerequisite chain, deliverItem validation.
- `check:data`: quest `activityId` refs exist in `day_activities.json`; each `routeId` leg references `adventure-maps.json`; quest night windows ⊆ activity windows or document exceptions.

---

## Save shape (sketch)

Extend `SaveGame` with migration (`SAVE_VERSION` bump + fixture):

```ts
day?: {
  segment: "morning" | "afternoon" | "evening";
  /** Segments already consumed today (planner grey-out). */
  spent: ("morning" | "afternoon" | "evening")[];
  /** Active multi-segment run; cleared on return. */
  activeRun?: {
    activityId: string;
    /** When `routeId` set: 0-based leg index and per-leg state. */
    routeLeg?: number;
    adventureState: ...;
  };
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
| **P0** | This doc + roadmap link; stub `day_activities.json`, `adventure-maps.json`, `adventure_routes.json`, `day_reward_profiles.json`, `quests.json` (locations + routes from tables); planner wireframes / E2E ids |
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

Backlog for designers and implementers. Not a commitment to ship every row. Each row is a **full mapping**: `id`, **night window**, `kind`, start **segment**, duration, **map**, **rewards**. **`Nights`** column = inclusive `nightMin`–`nightMax` (`+` = no max).

### Morning-only (dawn, markets waking, scouts out)

| `id` | Nights | `kind` | Start | Dur | Excl | `mapSize` | `adventureMapId` | `rewards` (success) | Notes |
|------|--------|--------|-------|-----|------|-----------|------------------|---------------------|-------|
| `mist_hunt` | 4–10 | adventure | morning | 1 | yes | small | `adv-mist-grove` | `gold` (night×25); `loot`×1 `adventure-hunt-t1` | Intro combat roam |
| `heartwood_cutting` | 3–14 | adventure | morning | 1 | yes | small | `adv-pine-edge` | `townMaterial` `heartwood`×2–4 | Tapers when quarry opens |
| `refugee_column` | 5–15 | adventure | morning | 1 | yes | medium | `adv-west-path` | `allyContract` `militia-escort` 1n; `flag` `refugees_admitted` | Escort wagon abstract HP |
| `dawn_auction` | 8–18 | menu | morning | 1 | yes | none | — | Win: `loot`×1 auction pool; Lose: `gold` −bid | No combat |
| `well_blessing` | 2+ | menu | morning | 1 | yes | none | — | Choice `nightBuff`: `wall_repair_boost` **or** `adventure_regen` | Staple; no `nightMax` |
| `scout_report` | 6+ | meta | morning | 0 | yes | none | — | `flag` `scout_intel_n{N}` (UI wave hint) | Requires prior win streak optional |
| `grave_plot_survey` | 8–18 | adventure | morning | 1 | yes | tiny | `adv-churchyard` | `townMaterial` `mortar`×1; 15% `permanentUpgrade` `fortify_cap_+1` | After Yard online (~3+) |

### Afternoon-only (heat, trade roads, workers in the yard)

| `id` | Nights | `kind` | Start | Dur | Excl | `mapSize` | `adventureMapId` | `rewards` (success) | Notes |
|------|--------|--------|-------|-----|------|-----------|------------------|---------------------|-------|
| `caravan_escort` | 6–16 | adventure | afternoon | 2 | yes | medium | `adv-trade-road-02` | `gold` (night×40); `unlockShop` `shop-caravan` | Spans afternoon block |
| `quarry_run` | 5–14 | adventure | afternoon | 2 | yes | medium | `adv-quarry-pit` | `townMaterial` `stone`×4–6 | Overlaps heartwood band |
| `bandit_toll` | 4–12 | menu | afternoon | 1 | yes | none | — | Pay: `gold` −80; Fight: `loot` `adventure-bandit`; Intimidate: `flag` `toll_intimidated` | Branch rewards |
| `plague_clinic_trial` | 7–20 | menu | afternoon | 1 | yes | none | — | `nightBuff` pick: `resist_curse` / `resist_slow` | `flags` Plague Clinic built |
| `yard_rush` | 4–16 | town | afternoon | 1 | yes | none | — | `flag` `fortify_repair_discount_50` (tonight quote) | `nightMin` aligns Yard unlock |
| `duelling_pit` | 10–22 | adventure | afternoon | 1 | yes | tiny | `adv-pit-circle` | `loot`×1 `adventure-weapons-bias` | Late mid / late band |
| `smugglers_crawl` | 12–22 | adventure | afternoon | 2 | yes | medium | `adv-smuggler-tunnels` | `unlockShop` `shop-smuggler`; `loot`×1 quiet bonus table | Alarm swaps loot table id |

### Evening-only (lamps lit, councils, last doors open)

| `id` | Nights | `kind` | Start | Dur | Excl | `mapSize` | `adventureMapId` | `rewards` (success) | Notes |
|------|--------|--------|-------|-----|------|-----------|------------------|---------------------|-------|
| `twilight_peddler` | 9+ | shopSession | evening | 1 | yes | none | — | Opens `shop-twilight` this segment; buy `nightBuff` scroll consumables | `unlockShop` prerequisite flag |
| `town_council` | 8–18 | menu | evening | 1 | yes | none | — | Pick 1: `flag` trader_discount_10 / `townMaterial` quota +2 / `nightBuff` `wall_hp_tomorrow` | Civic boon |
| `memorial_rite` | 3+ | menu | evening | 1 | yes | none | — | `nightBuff` `morale_break` OR cost `gold` 50 + stronger stack | Staple buff source |
| `witching_hour_delve` | 10–18 | adventure | evening | 1 | yes | small | `adv-witching-crypt` | `loot` `adventure-spell-risk`; `nightBuff` `spell_power` | Spell-build window |
| `buy_request_deadline` | 6+ | meta | evening | 0 | no | none | — | `gold` +15% on fulfilled Wants turn-in | Hooks trader UI |
| `night_watch_briefing` | 8–20 | menu | evening | 0 | yes | none | — | Sets `allyContract` spawn lane `north` \| `south` | Requires active ally |
| `gallows_oath` | 5+ | menu | evening | 0 | no | none | — | Accept: malus `nightBuff` `wall_hp_cap_-5pct`; bonus `loot` tier +1 tonight | From day planner / Gallows |

### Whole-day commitments (morning start only, `durationSegments: 3`)

| `id` | Nights | `kind` | Start | Dur | Excl | `mapSize` | `adventureMapId` | `rewards` (success) | Notes |
|------|--------|--------|-------|-----|------|-----------|------------------|---------------------|-------|
| `barrow_descent` | 12–20 | adventure | morning | 3 | no | large | `adv-barrow-deep` | `loot`×2 `adventure-delve-t3`; `permanentUpgrade` one of pool | Miniboss node |
| `burn_the_hive` | 14–22 | adventure | morning | 3 | no | large | `adv-hive-hollow` | `townMaterial` `resin`×8; `flag` `hive_burned` | Torch / egg objectives |
| `lost_settlement` | 16–25 | adventure | morning | 3 | no | large | `adv-lost-hamlet` | `unlockShop` `shop-ruin-merchant`; `permanentUpgrade` `trader_request_slot` | Late-campaign permanent |
| `siege_rehearsal` | 10–18 | adventure | morning | 3 | no | xlarge | `adv-rehearsal-field` | Score S/A/B → `townMaterial` 6/4/2; `nightBuff` `rehearsal_focus` | No wall lose condition |
| `pilgrimage_loop` | 8–16 | menu | morning | 3 | no | none | `graph-pilgrimage-01` | Camp AM: `gold`; PM: `townMaterial`; Eve: `nightBuff` + choice `loot` | Card beats; optional `small` skirmish legs |

### Reward profiles (scale by `save.night`)

Profiles group repeated bundles; activities reference by id.

| Profile id | Night band (loot scaling) | Resolved bundle (typical) | Used by activities (night window) |
|------------|----------------------------|---------------------------|----------------------------------|
| `morning_hunt_standard` | 1–8 | `gold` night×20; `loot`×1 `adventure-hunt-t1` | `mist_hunt` 4–10 |
| `morning_hunt_standard` | 9–16 | `gold` night×35; `loot`×1 `adventure-hunt-t2` | `mist_hunt` ends 10 → uses lower tier at 9–10 only if still listed |
| `afternoon_escort_standard` | 6–16 | `gold` night×40; 50% `unlockShop` if not owned | `caravan_escort` |
| `evening_witching` | 10–18 | `loot` `adventure-spell-risk`; `nightBuff` `spell_power` 1n | `witching_hour_delve` |
| `whole_day_delve` | 12–20 | `loot`×2 `adventure-delve-t3`; roll `permanentUpgrade` pool once | `barrow_descent` |

Profile bands apply only when `save.night` is inside both the **activity window** and the profile row.

### Night ↔ segment ↔ map (quick reference)

| If player commits… | Typical `Nights` | Start segment | Duration | Map |
|--------------------|------------------|---------------|----------|-----|
| Intro hunt | 4–10 | morning | 1 | small |
| Material / escort afternoon | 5–16 | afternoon | 1–2 | small–medium |
| Evening risky delve | 10–18 | evening | 1 | small |
| Whole-day permanent chase | 12–25 | morning | 3 | large–xlarge |
| Staples (`well_blessing`, `start_night`) | 2+ / 1+ | per row | 0–1 | none |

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

| `id` | Nights | `kind` | Start | Dur | `mapSize` | `rewards` | Notes |
|------|--------|--------|-------|-----|-----------|-----------|-------|
| `fortify_inspector` | 4+ | meta | any | 0 | none | — (UI hint only) | Yard era |
| `talent_lecture` | 6–22 | town | afternoon | 1 | none | One free single-node respec | Consumes segment |
| `blacksmith_rush_order` | 8+ | town | morning | 1 | none | `flag` `blacksmith_masterwork_reroll` | Gold sink in blacksmith UI |
| `rumour_at_stall` | 5+ | meta | evening | 1 | none | `flag` `hidden_activity_{id}` tomorrow | Reveals one row in planner |
| `wall_mourning` | 2+ | menu | evening | 1 | none | `nightBuff` `comeback_morale` | `flags` lost previous night |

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