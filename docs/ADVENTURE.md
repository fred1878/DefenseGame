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
| `kind` | `adventure` \| `quest` \| `town` \| … |

### Examples (illustrative)

| Activity | Segment | Duration | Exclusive? |
|----------|---------|----------|------------|
| Short hunt (small map) | morning or afternoon | 1 | — |
| Caravan escort (medium) | afternoon | 2 | afternoon-only board |
| Deep delve (large map) | morning only | 3 | whole day |
| Shrine offering | evening | 1 | evening-only |
| **Start night** | any | 0 | always on menu |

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

Backlog for designers and implementers. Not a commitment to ship every row. Each idea should map to an **activity id**, **segment gate**, **duration**, primary **reward archetype(s)**, and **map size** where relevant. Combat-heavy ideas reuse existing enemy families where possible; others are menu-, town-, or node-choice-driven (no new scene required beyond planner + optional light adventure).

### Morning-only (dawn, markets waking, scouts out)

| Idea | Duration | What happens | Reward skew |
|------|----------|--------------|-------------|
| **Mist hunt** | 1 | Small map; limited visibility, elites shy until you clear lantern posts | `loot`, `gold` |
| **Heartwood cutting** | 1 | Timed gather nodes; optional skirmish if you push deep | `townMaterial` |
| **Refugee column** | 1 | Escort AI along a path; fail = time only, no casualties penalty | `allyContract` (1 night), `flag` |
| **Dawn auction** | 1 | Menu minigame: bid gold for one rolled item or lose bids to NPCs | `loot` or `gold` (inverse) |
| **Well blessing** | 1 | Choice: buff wall repair tonight vs buff player regen in next adventure | `nightBuff` |
| **Scout report** | 0–1 | Reveal tonight’s wave modifiers (extra ranged group, north wind slow) — information only | None (prep) |
| **Grave plot survey** | 1 | Unlock one extra Fortify tile cap material quest if you tag graves on a tiny map | `townMaterial`, `permanentUpgrade` (rare) |

### Afternoon-only (heat, trade roads, workers in the yard)

| Idea | Duration | What happens | Reward skew |
|------|----------|--------------|-------------|
| **Caravan escort** | 2 | Medium map; waves from the road flanks, protect wagon HP | `gold`, `unlockShop` (caravan trader) |
| **Quarry run** | 2 | Destroy choke-point nests to unlock stone haul; defence pauses between waves | `townMaterial` (bulk) |
| **Bandit toll** | 1 | Pay gold, fight, or intimidate (stat check from gear score) — three outcomes | `gold` / `loot` / `flag` |
| **Plague clinic field trial** | 1 | Choose one debuff to inoculate against for **next night** (less curse DOT, less slow) | `nightBuff` |
| **Yard rush** | 1 | Abstract: spend segment to “workshop” — convert materials → half-price Fortify repair quote tonight | `flag` (economy) |
| **Duelling pit** | 1 | Single champion enemy; no trash mobs | `loot` (weapon bias) |
| **Smuggler’s crawl** | 2 | Stealth optional: triggering alarms spawns extra group but better chest | `unlockShop`, `loot` |

### Evening-only (lamps lit, councils, last doors open)

| Idea | Duration | What happens | Reward skew |
|------|----------|--------------|-------------|
| **Twilight peddler** | 1 | Segment shop: weird consumables, one-night buff scrolls, request flip | `unlockShop`, `nightBuff` |
| **Town council** | 1 | Pick one of three civic boons (trader −10% today, +1 structure cap material quota, +wall HP tomorrow) | mixed |
| **Memorial rite** | 1 | Spend gold or material; morale buff = less enemy morale break resistance next night | `nightBuff` |
| **Witching hour delve** | 1 | Small map; enemy spell damage up, player spell power up — high risk spell loot | `loot`, `nightBuff` |
| **Buy request deadline** | 0 | Trader Wants tab bonus if you fulfill before night (extends existing shop loop) | `gold` |
| **Night watch briefing** | 0 | Choose deployment: ally spawns north vs south next defense | `allyContract` positioning |
| **Oath at the Gallows** | 0 | Pick a voluntary **wager** (wall −5% HP cap tonight for +loot table tier) | `nightBuff` / malus + `loot` |

### Whole-day commitments (morning start, 3 segments)

| Idea | Duration | What happens | Reward skew |
|------|----------|--------------|-------------|
| **Barrow descent** | 3 | Large map; floors, miniboss, exit seal — classic delve | `permanentUpgrade`, `loot` |
| **Burn the hive** | 3 | Multi-objective on large map: torches, eggs, boss | `townMaterial`, `flag` |
| **Lost settlement** | 3 | Exploration + town ruin nodes that add **flavour flags** and a permanent shop unlock | `unlockShop`, `permanentUpgrade` |
| **Siege rehearsal** | 3 | Mock defense on oversized map with **no wall lose**; score tiers materials | `townMaterial`, `nightBuff` |
| **Pilgrimage loop** | 3 | Overland route with morning/afternoon/evening camp events (choice cards) | mixed archetypes |

### Things that can happen **during** an adventure (events)

Roll or place at nodes; keep JSON-driven.

| Event | Trigger | Effect |
|-------|---------|--------|
| **Ambush** | Enter choke tile | Extra spawn group behind |
| **Merchant in distress** | Random node | Save → discount `unlockShop`; ignore → nothing |
| **Shrine choice** | Interact | Pick one of two `nightBuff`s or curse-cleanse a debuff |
| **Trap cache** | Search | Consumables now vs louder alarm later |
| **Collapsing tunnel** | Timer | Rush to exit; slow = extra segment cost already paid, no loot penalty beyond missed chest |
| **Rival adventurer** | Rare | Race to chest; lose = some gold loot, win = full bundle |
| **Blood moon swell** | Night-themed delve only | Enemy count +20%, table tier +1 |
| **Friendly fire hazard** | Tar / fire tiles | teaches positioning; no extra fail state |
| **Ally introduction** | Quest flag | Mid-run NPC joins until map end → becomes `allyContract` |
| **Map fork** | Node graph | Left: materials / right: gear / straight: boss |
| **Extraction flare** | Any time after objective | End early with partial bundle (50%) — player agency |

### Town-side moments (no combat map)

| Idea | Segment | What happens |
|------|---------|--------------|
| **Fortify inspector** | any | Free critique: highlights weakest palisade segment for tonight (UI hint) |
| **Talent lecture** | afternoon | One free respec on a single node (consumes segment) |
| **Blacksmith rush order** | morning | Pay premium for masterwork **tonight’s** stock refresh |
| **Rumour at the stall** | evening | Unlocks one hidden planner activity tomorrow |
| **Wall mourning** | evening | After a lost night, optional segment for small `nightBuff` (comeback mechanic) |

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