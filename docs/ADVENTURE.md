# Daytime loop, adventures and the day planner (Milestone K)

**Town by day, wall by night.** This document is the design and implementation plan for the **daytime gameplay loop**: optional, high-reward activities on a **segmented calendar day**, separate **adventure maps** (larger than defense fields), and routing **Gallows Square** through a **day / adventure menu** instead of instant night start.

Status: **core loop, follow-ups FU1–FU8, and the quest spines are implemented on this branch**; see [ADVENTURE_WORK_STATUS.md](./ADVENTURE_WORK_STATUS.md). Players open the Day Planner from Gallows Square and can run the shipped activity catalog, including 14 adventures across 23 maps and 7 routes, quest chains, town activities, and four companion contracts. See [ROADMAP.md](../ROADMAP.md) step **8**.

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
| **Segment cost** | Time is charged on **Commit** in the day planner (not on success). Fail still keeps the spend; voluntary **quit** on a route rolls back to the pre-commit snapshot (see [Day & activeRun state machine](#day--activerun-state-machine)). |
| **Mid-route quit** | Player abandons a committed route → restore `day` from **commit snapshot**, clear `activeRun`, **unspend** segments for that activity. |
| **Start night during adventure** | Allowed after a **warning** modal. **`activeRun` persists** across the defense night and into the **next** town day so the player can resume. |
| **Defense loss** | **No** changes to `save.day`, `activeRun`, quest progress, or segment state — same town day as before the failed night. |
| **Campaign start** | **Night 1** begins in **Defense**; there is **no day 1** in town. First calendar day (`save.day`) appears after the **first won** night. |
| **Free town actions** | Anything **not** started from the day / adventure planner (shops, Fortify, gear, talents, trader Wants, etc.) is a **free action** — does not consume segments (v1). |
| **Adventure difficulty** | **Authored per map/route**, not scaled from `save.night`. `nightMin` / `nightMax` on activities gate **availability** only. Encounters use fixed enemy sets, spawn points, timings, objectives, elite modifiers in data. |
| **Loot** | Items grant when each loot line’s **trigger** fires (`lootOnComplete`, chest, group clear, etc.). **Auto-sell** uses the same rules as night defense when the bag is full. |
| **Quests** | **Any number** of quests may be **active** at once. Every quest row has an **expiration**; expired quests fail or archive per quest rules. |
| **Saves** | **Do not migrate** old campaign saves for daytime fields. Bump `SAVE_VERSION` and define the **new** `SaveGame` shape; existing saves outside QA are out of scope. |
| **Adventure art** | **New** map assets and atlases for adventure maps — do **not** reuse defense field tile layers or wall kits as adventure spaces (shared code is fine; shared visuals are not). |
| **MVP objectives** | **Full v1 set** on first shipped maps (`mist_hunt`, refugee route): `clearGroups`, `reachExit`, `interact`, `escortHp`, `surviveSec`, `boss` — see [Objective kinds (v1)](#objective-kinds-v1). |
| **Menu / meta activities** | Same planner **Commit** as adventures; segment cost from `durationSegments` in data (`0` = no spend/advance). |
| **`durationSegments: 0`** | **No** segment spend and **no** segment advance; flags/rewards may apply immediately after Commit (menus, zero-cost turn-ins). |
| **Special shops** | **Commit** opens the shop session, **spends** the activity’s segments, rolls stock **once**; session ends when the segment window passes or the player dismisses. |
| **Night buffs** | **Per-buff handlers** in code (no generic `mods` map in MVP); JSON lists `handler` id registered in a dispatch table. |
| **Materials** | `townMaterial` rewards stack on `save.materials` from P3 content; **`save.caps` + spend UI required for G3** (WP21). |
| **Start night** | Always available from the planner; **zero commits** every town day is valid (no forced activities). |
| **Gates G0–G4** | **Strict:** mark a gate `done` only when **every** WP listed for that gate is merged and Proof is green — no partial gate sign-off. |
| **Flags** | String ids with **domain prefix**: `quest_*`, `activity_*`, `scout_*`, `shop_*`, `rumour_*` — enforced in `check:data`. |
| **E2E night start** | Campaign E2E reaches Defense only via **Gallows → planner → `day-start-night`** — no `installE2E` night skip in those specs. |
| **Menu choices** | Quests: `progress[questId].choices[stepId]`; activities: `day.lastMenuChoices[activityId]` until day reset. |
| **Activity cooldown** | Optional `cooldownNights` per activity; planner greys “Available in N nights”. |
| **Abandon** | **Any** committed adventure or route (single-map included) rolls back via `beforeCommit`. |
| **Consumables** | Adventures use **shared** `save.consumables` with Defense — spends in adventure deplete night stock. |
| **Quest activation** | **Catalog rule:** `chainRole: capstone` or membership in a documented **meta-spine** `chainId` → `activate: "story"`; all other quests → `activate: "side"` (Accept). Story quests auto-**active** on **Town enter** after a won night when available. |
| **Cooldown clock** | `cooldownNights` anchor set on **Commit**; **fail/wipe** keeps anchor; **Abandon** rollback clears anchor + segment snapshot. |
| **Adventure HP** | **Full heal** at adventure start (Commit → `AdventureScene` bootstrap). |
| **Rumour teaser** | “Coming tomorrow” row only when data sets a `rumour_*` or `activity_*` teaser flag — not global for all `nightMin`. |
| **`deliverMaterial` in G4** | Allowed in G4 quest data **only after WP21** merges; courier chain stays item/gold until caps exist. |
| **Abandon UI** | Adventure HUD **Pause** → pause menu → **“Abandon outing”** (two-step confirm) for any committed run. |
| **WP21 proof** | **Vitest** scene/unit test for cap spend + `save.caps` (no new Playwright for G3). |
| **`relic_slot`** | **In MVP:** `permanents.json` + validator hook in WP6; grant can be barrow capstone (WP17) or test grant — type must work before post-MVP content. |
| **Random events** | At most **one** optional roll (~25%) per adventure run from `adventure_random_events.json` entries matching its `activityId`; activities without entries get none. |
| **`kind: town` planner** | **G3:** ship **one** row (default `talent_lecture` afternoon); other `town` rows stay backlog. |
| **Evening turn-in** | **Free** (no segment); must be current **evening** segment; quest step or board UI only. |
| **Quest expiry** | Always `status: "expired"` (never `failed`). |
| **`unlockArea`** | Wire in **G3** (WP11 refugee unlock + planner filter on `save.adventure.unlockedAreaIds`). |
| **Flee vs Abandon** | **Flee** button → **wipe** (time spent, cooldown anchor kept, no rollback). **Abandon** → rollback snapshot. |
| **Combat code** | **Incremental extract** to `src/combat/` during WP7–WP8; `AdventureScene` imports shared modules (no big-bang pre-scene). |
| **`relic_slot` UX** | New **Relic** row on gear panel (separate from rings/amulet). |
| **Adventure random** | **~25%** per run — one roll from the activity's event pool, else no event. |
| **`talent_lecture`** | Planner **Commit** (`durationSegments: 1`) → opens the talent panel. |
| **`unlockArea` UX** | Rows with `requiresAreaId` appear only after `save.adventure.unlockedAreaIds` contains that id; no cutscene/toast required in MVP. |
| **Evening turn-in UI** | **Quests** tab: pin active step + **Turn in** (`evening-board-turn-in`). |
| **Adventure spells** | Same spell bar, loadout, and **cooldown rules** as Defense. |
| **Resume `activeRun`** | **Planner banner** + **Resume** on activity card after deferred night (no auto-enter scene). |
| **`mist_hunt` E2E** | WP19 asserts **win + Flee wipe** (time spent, no activity bundle). |

---

## Player-facing day loop (target)

```text
New game → Defense (night 1) — no town day yet
Won night → Town (first calendar day: morning)
    → free town prep (shops, Fortify, talents, gear — no segment cost)
    → Gallows Square → Day / Adventure menu
         → Commit segment activities OR commit multi-segment adventures
         → when ready (any segment): "Start night" → Defense (existing pipeline)
Won night → next town morning (day resets; deferred activeRun may resume)
Lost night → Town unchanged (same segment, quests, activeRun as before that night)
```

**Town buildings** (trader, blacksmith, Yard/Fortify, talents, spell sort) are **[free actions](#free-town-actions-not-on-the-planner)** in v1 — available without spending a segment. Only rows in the **day planner** (activities, planner quests, segment shop sessions) consume segment time.

**Skip-friendly path:** open Gallows menu → **Start night** with no segment commits. Player keeps trader stock and Fortify layout from normal town prep.

---

## Day segments and time budget

### Segment model

Persist on `SaveGame` for the current calendar day (present only **after the first won defense night**; omitted during night 1 and before any town day):

- `segment`: `"morning" | "afternoon" | "evening"`
- `spent`: list of consumed segment ids for UI grey-out.

**Charge segments on Commit** when the player confirms an activity in the day planner (`dayRules.commitActivity`):

1. Validate `canStart(save)` (segment, duration, gates).
2. Snapshot **`day.beforeCommit`** (segment + spent + quest segment UI state needed for rollback).
3. If `durationSegments > 0`: add segments to `spent` and advance `segment` to the next unspent slot. If **`durationSegments === 0`**: skip spend and advance (see [zero-duration commits](#zero-duration-commits)).
4. Set `activeRun` only for `kind: adventure` with route/map; `menu` / `meta` / `shopSession` resolve in planner or shop overlay (no `AdventureScene` unless a branch starts a fight activity).

Activity **success** grants rewards via `applyDayRewards`; **failure** does not refund segments. If the next segment would pass `evening`, remaining segment-locked morning/afternoon-only offers **expire** (planner grey-out).

### Free town actions (not on the planner)

**Free (v1):** Fortify, Blacksmith, Trader, talents, gear/bag, spell sort, town building menus that are **not** `opensDayPlanner` / planner-only shop sessions, and trader **Wants** (even when a quest step references `traderWant`).

**Costs a segment:** only via day planner **Commit** on a `day_activities.json` row with **`durationSegments > 0`** (includes `shopSession` rows that open special vendors).

### Zero-duration commits

When `durationSegments === 0`:

- Still requires normal `canStart` (segment window, night gates, flags).
- **Does not** add to `day.spent` or advance `day.segment`.
- May apply `applyDayRewards` / set flags **immediately** when the menu flow completes (no `activeRun`).
- `beforeCommit` snapshot is optional (nothing to roll back unless a branch opens a fight adventure).

| Duration | Behaviour |
|----------|-----------|
| `1` | Consumes the current segment; advance to the next (morning → afternoon → evening). |
| `2` | Consumes current + next (e.g. morning + afternoon). |
| `3` | **Whole day** — only startable from morning (or with a clear warning if started later); after completion or fail, only evening remains for menu/night. |

**Exclusive activities** declare `segments: ["morning"]` (etc.). The planner only lists them when `day.segment` matches and the segment is not already spent.

### Failure = wasted time

When an adventure or timed activity **fails** (party wipe, **Flee** button, objective failed):

- **Segment cost stays** (charged at Commit).
- **No** activity bundle rewards, **no** quest step advance, **no** fail tax (v1). Loot that **already triggered** during the run (chest open, group clear) **stays** — auto-sell if needed.
- Clear `activeRun`; keep `beforeCommit` cleared after fail.
- Player returns to town / planner with narrative copy (“The day is lost; little to show for it.”).

**Voluntary Abandon** (any committed **`adventure`** or **route**, single-map included): restore `day` from `beforeCommit`, clear `activeRun`, **no** segment spend for that activity (see state machine).

Death inside defense at night is unchanged.

---

## Day & activeRun state machine

| Event | `day.spent` / `segment` | `activeRun` | `beforeCommit` | Quests |
|-------|-------------------------|-------------|----------------|--------|
| **Commit** activity | Charge if `durationSegments > 0` | Set for adventure/route | Snapshot if spend > 0 | Unchanged until success hooks |
| **Adventure success** | Unchanged | Clear on final leg / single map | Clear | `advanceQuestStep` if hooks fire |
| **Adventure fail (wipe / Flee)** | Unchanged (spent) | Clear | Clear | No advance |
| **Abandon** (pause menu; single-map or route) | Restore snapshot; clear cooldown anchor | Clear | Clear | No advance |
| **Start night** (confirm warn if `activeRun`) | Unchanged until night resolves | **Keep** | — | Unchanged |
| **Won defense night** | Reset → `morning`, `spent: []` | **Keep** if was set | — | Expirations tick; `winNight` hooks |
| **Lost defense night** | **No change** | **No change** | — | **No change** |
| First **won** night after night 1 | Create `day` at `morning` | — | — | Board unlocks per `nightMin` |

**Start night with `activeRun`:** show confirm copy (“You’ll finish this outing tomorrow.”). On OK → `beginDefenseNight` / Defense as today. Do **not** clear `activeRun` in `prepareDefenseNight`. After a **won** night, town opens at **morning** with the same `activeRun`; planner shows a **resume banner** and **Resume** on the committed activity card (do not auto-load `AdventureScene`).

**Night 1:** `save.day` **absent**; Gallows / planner **not** offered until the first town visit after a won night (implementation may hide building or show “After tonight’s watch” stub).

```mermaid
stateDiagram-v2
  direction LR
  TownFree --> PlannerOpen: Gallows
  PlannerOpen --> Committed: Commit
  Committed --> InAdventure: activeRun
  InAdventure --> TownFree: success / fail wipe
  InAdventure --> PlannerOpen: abandon rollback
  PlannerOpen --> Defense: Start night warn
  Committed --> Defense: Start night warn
  InAdventure --> Defense: Start night warn
  Defense --> TownFree: win reset day
  Defense --> TownSame: lose no change
```

---

## Gallows Square and the day / adventure menu

### Building behaviour change

Implemented: `town_special_gallows_square` sets `opensDayPlanner: true` (documented in `DATA_FIELDS.md`).

`townBuildingMenu.ts` routes to **open day planner** once a calendar day exists. Before that (night 1, when the save has no `day`), the same tap starts the night.

### Menu responsibilities

Single hub (panel or lazy scene over Town, same pause pattern as Fortify / endless setup):

1. **Segment strip** — morning / afternoon / evening; shows current segment and spent segments.
2. **Activity list** — filtered by segment, unlocks (`night`, `flags`, buildings), and remaining time.
3. **Adventures** — area list, size/duration hint (“Uses whole day”), **reward archetype chips**, fail = time only.
4. **Start night** — always enabled; calls existing `beginDefenseNight` / `transitionToDefense` with **zero commits** allowed. If `activeRun` is set, show **warn-first** confirm; night proceeds and the run **continues next town day** (not abandoned).

**Copy:** Gallows plate label might read “Plan the day” or “Gallows Square” with subtext “Adventures & night watch” (polish later).

E2E: retarget **all campaign specs** that start a defense night to open planner via Gallows, then `data-e2e="day-start-night"`. **Do not** use `installE2E` night fast-path in those specs ([E2E policy](#e2e-policy-planner-only-night)).

---

## Activities (catalog)

Activities are data-driven rows (`public/data/day_activities.json` or split files). Common fields:

| Field | Meaning |
|-------|---------|
| `id` | Stable id |
| `segments` | Which segments may **start** this (`["evening"]` only, etc.) |
| `durationSegments` | `0` (no segment spend), `1`, `2`, or `3` |
| `exclusive` | If true, hidden outside listed segments |
| `nightMin` | First campaign **night** (`save.night`) this row appears in the planner (inclusive). Shorthand in tables: `6+` = `nightMin: 6`, no max. |
| `nightMax` | Last night the row is offered (inclusive). **Omit** = no upper bound (stays available for nights 26+ with fallback wave content). |
| `flags` | Extra gates (`requiresAll` / `requiresAny`); night range is separate. |
| `kind` | `adventure` \| `defense` \| `menu` \| `town` \| `shopSession` \| `meta` |
| `mapSize` | `none` \| `tiny` \| `small` \| `medium` \| `large` \| `xlarge` — see [Map size classes](#map-size-classes). Required when `kind === "adventure"`. |
| `adventureMapId` | Single map in `adventure-maps.json`. Omit when `routeId` is set or `mapSize === "none"`. |
| `defenseMapId` | Defense map for a `defense` row. Street raids use a no-wall town map. |
| `defenseEncounterId` | Wave plan in `day_defense_encounters.json` for a `defense` row. |
| `routeId` | Multi-map journey in `adventure_routes.json` ([Multi-map adventures](#multi-map-adventures-travel-between-maps)). |
| `requiresAreaId` | Optional unlocked area id (`save.adventure.unlockedAreaIds`); the planner hides the row until unlocked. |
| `rewards` | Array of reward objects ([Reward archetypes](#reward-archetypes)). Runtime success grants this array. |
| `rewardsProfile` | Optional designer reference to `public/data/day_reward_profiles.json`. On success, the matching night band replaces reward kinds the band authors; other activity reward kinds still apply. Profiles do **not** scale encounter difficulty. |
| `cooldownNights` | Optional. Clock starts on **Commit** (`save.day.activityCooldownAnchor[activityId] = save.night` or timestamp night); hide until enough **won-night** advances; UI “Available in N nights”. **Abandon rollback** removes anchor for that activity. Omit = no cooldown. |
| `setsFlagOnComplete` | Optional activity-local flag (use `activity_*` prefix) for unlock chains. |

Planner visibility:

```text
canStart(save) :=
  nightMin ≤ save.night ≤ (nightMax ?? ∞)
  ∧ flags satisfied
  ∧ current day.segment ∈ segments (and exclusive rules)
  ∧ segment not in day.spent
  ∧ (durationSegments < 3 ∨ day.segment === "morning")
  ∧ (durationSegments === 0 ∨ enough unspent segments for durationSegments)
  ∧ cooldown satisfied (if `cooldownNights` set — compare `save.night` to `save.day.activityCooldownAnchor[activityId]`)
```

**UI:** the planner hides rows outside `nightMin` / `nightMax`, except a committed `activeRun` that can still be resumed. Cooldown rows stay listed with “Available in N nights”. `canStartActivity` still reports “Opens night N” / “Ended after night N” if a hidden row is committed. **Teaser:** rows whose `nightMin` is tomorrow stay listed with “Coming tomorrow.” Exclusive teasers still follow the current segment, and teasers sort after today's playable rows.

**Legacy:** the current field in `day_activities.json` is `nightMin`; single-threshold `unlockNight` appeared only in old drafts.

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
| `kind: adventure` | `mapSize` not `none`; `adventureMapId` or `routeId` required. |
| `kind: menu` \| `town` \| `shopSession` | `mapSize: none`; rewards still allowed. |
| `unlockShop` in rewards | Often paired with `segments: ["evening"]` on the shop session, not only the unlock activity. |
| Fail v1 | Resolver skips activity `rewards` array; segment cost already applied at **Commit**. Per-trigger loot already granted stays. |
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
    { "kind": "loot", "tableId": "adventure-hunt-t1", "level": 6, "rolls": 1 }
  ]
}
```

**Existing town prep** (Fortify, shops, gear) remains **free** between segment commits ([free town actions](#free-town-actions-not-on-the-planner)).

### Street raids

Daytime `defense` rows send the hero onto a town street with no wall. Raiders hunt the hero. A win pays the activity rewards; a loss or leave spends the committed segments and pays nothing. Both raids are afternoon, exclusive, two segments, and cool down for two nights.

| `id` | Label | Nights | Map | Encounter | Rewards |
|------|-------|--------|-----|-----------|---------|
| `reverse_siege` | Reverse siege (L) | 5–22 | `town-market-street` (Market street) | `reverse_siege_raid` | gold, stone ×3, wall repair boost |
| `reverse_siege_press` | Street press (XL) | 10–22 | `town-lantern-lane` (Lantern lane) | `reverse_siege_press` | gold, stone ×5, hunt loot, wall repair boost |

Street press is the harder outing: veteran bodies, chargers, and doubled bruiser veterans on Lantern lane. The side quest `quest_street_raids` (**Hold the streets**, nights 10–20) asks the player to win Reverse siege, then Street press, then turn in at the evening board for gold and stone.

### Menu / meta / shopSession commit

All planner rows use the same **Commit** control:

| `kind` | After Commit | `activeRun` | Segment cost |
|--------|----------------|-------------|----------------|
| `adventure` | `AdventureScene` (or route leg 0) | Yes | `durationSegments` (1–3 typical) |
| `menu` | In-planner branch UI (`chooseMenu` data) | No | From data (`well_blessing` → 1; `scout_report` → 0) |
| `meta` | Instant flags/rewards or opens sub-panel | No | From data |
| `shopSession` | Opens vendor overlay + rolled stock | No | Usually 1 ([special shops](#special-shops-day_shopsjson-or-shopsjson)) |

Success applies activity `rewards` when the menu flow finishes (not only on adventure return).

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
| **Special shop access** | `unlockShop` | Opens or upgrades a **vendor** not on the default town plate (segment-limited stock, better odds, unique catalogue) | Quest chain, evening exclusive, delve boss | `save.shops.unlockedShopIds` and `save.shops.segmentShops`; planner `shopSession` cards |
| **Temporary buffs** | `nightBuff` | Strong boost for **the next defense night only** (or “remaining day” where relevant) | Shrine, caravan, risky delve | `save.nightBuffs[]` with `{ buffId, nightsLeft }`; duplicate entries stack only under a `sum` rule; consumed in `applyNightBuffMods` at Defense start / ticked on won nights — data in `public/data/night_buffs.json` |
| **Support characters** | `allyUnlock` / `allyContract` | NPC **ally** for next night and/or next adventure (tank, healer, trapper, quartermaster) | Escort quests, rescue nodes | `save.allies` — roster id, contract nights remaining, loadout hooks; Defense spawns ally shell reusing enemy/player entity patterns |
| **Cap materials** | `townMaterial` | Stackable **materials** spent in town to raise **building level caps** or Yard/Fortify limits beyond vanilla `buildings.json` | Morning gather, mine delve | `save.materials: Record<materialId, number>`; spend at Witchlight / Yard / future town centre; raises per-building `maxLevel` or `maxStructuresByYardLevel` ceiling stored on save |
| **Permanent upgrades** | `permanentUpgrade` | One-time account-on-save unlock (new spell slot page, +bag row, trader request slot, structure type, talent point, damage vs elite) | Whole-day dungeon, storyline quest | `save.permanents: string[]` or typed map; checked by shop/talent/structure validators |
| **Access & routing** | `flag`, `unlockArea` | Gates planner rows (`unlockedAreaIds` + flags); MVP = filter new cards only | Any | Existing `save.flags`, `adventure.unlockedAreaIds` |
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

**Loot lines** (activity bundle, encounter `lootOnComplete`, chests, `kind: "loot"` in rewards):

| Rule | Behaviour |
|------|-----------|
| **Trigger** | Grant when the data **trigger** fires (objective complete, chest id, group cleared, etc.) — not deferred to end screen only. |
| **Bag full** | Same **auto-sell** pipeline as defense night end / loot panel ([ITEMS.md](./ITEMS.md)). |
| **Order** | Process lines in array order; gold before loot is fine — loot rolls use current bag state. |
| **Fail wipe** | Activity `rewards` bundle skipped; loot from triggers **already applied** during the run is kept. |

### UI / planner

- Activity cards show **reward chips** with amounts, shop names, and chance when authored. Location lines use map or route `locationLabel`.
- Adventure success returns to Town with a haul summary and any newly granted permanent on the Town status line.
- Special shops appear as unlocked `shopSession` cards in the day planner while `save.shops.segmentShops` holds that session.

### Phasing (which archetypes when)

| Phase | Archetypes to ship |
|-------|-------------------|
| **P2** | `gold`, `loot`, `flag` |
| **P3 / G3** | `unlockArea` → `save.adventure.unlockedAreaIds` (refugee column proof) |
| **P3** | `nightBuff`, first `townMaterial` stacks (**spend/caps UI later**) |
| **P4** | `unlockShop` (evening vendor), whole-day permanents on large maps |
| **P5** | `allyContract`, quests mixing archetypes; `talentPoint` on select quests |
| **P6** | Balance pass across archetypes; sim hooks for material/permanent economy |

---

## Adventures and maps

### Scale vs defense

| Map class | Rough size (tiles @ 64 px) | Notes |
|-----------|----------------------------|--------|
| **Defense field** | 9×22 (campaign default) | Wall defense, Fortify band; **not** reused as adventure spaces |
| **Adventure art** | — | **New** tiles/sprites/audio per `adventure-maps.json`; no copying defense-field layers into adventure maps |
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
| Fail v1 | Wipe on **current leg** → retry leg from leg start; segment already spent at **Commit** |
| Abandon | **Roll back** entire route: restore `day.beforeCommit`, clear `activeRun` (no segment spend) |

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

### Map polish: streets, verges and points of interest

- **Cinderford streets** (`adv-hamlet-gate`, `adv-lost-hamlet`, `adv-hamlet-reliquary`): unbroken tile-aligned `buildingBlocks` paint as muted charcoal-slate mass via the `cinderford_rooftops` Wang tileset with exact matching collision hitboxes, dressed along each street-facing south edge with a single row of orthographic house fronts (`terrace_facade_timber`, `terrace_facade_shop`, `terrace_facade_stone`, `terrace_facade_inn`, `terrace_facade_gable`, `terrace_wall_gate`, plus flipped variants) and filled everywhere above with 3/4 double-pitched rooftop bays in four tones (`roof_ew_*`, `roof_ns_*`, composed deterministically via `scripts/compose-cinderford-roofs.py`) and sparse chimneys (`roof_chimney_*`) on the ridges. The cobble streets are varied after baking so the 32px tile repeat is broken (`cinderfordCobbles.ts`), around narrow twisting lanes, enclosed squares and dead-end POI courtyards, with every entry, spawn zone, enemy spawn, POI and exit verified reachable by A*.
- **Themed edge scenery (verge)**: narrow and small maps surround the playable strip with a non-playable themed verge (continuous boundary props such as hedgerows, dock pilings or stone walls, denser clustered props and ground decor, peeking landmarks, and a soft multi-band themed shadow gradient) without altering collision.
- **Large-map points of interest & minimap**: multi-screen maps preserve hero movement speed and `actorScale` while placing landmark POI clusters roughly every screen of travel. Solid landmarks sketch lightly onto the multi-screen minimap, and landmarks marked `poi: true` render as teal diamond POI markers.

### Runtime

- **`AdventureScene`** (lazy-loaded): top-down real-time like Defense, but win condition is **node/area objectives**, not `townWallHp`.
- **Shared combat** gradually factored from `scenes/defense/*` (player, spells, consumables, damage, pooling).
- **Spawning** from **`adventure_encounters.json`** only — authored enemy ids, positions, `atSec` timings, elite modifiers, optional `level` on loot tables — **not** `waves.json` and **not** `tierForNight(save.night)` substitution.
- **Availability** uses `nightMin` / `nightMax` on activities; encounter stats stay as authored (design targets a night band but is not clamped to current night).
- **Loot** via `rollLoot` when a trigger fires; archetypes via `applyDayRewards` on activity success.
- **Route handoff (WP9):** `systems/adventureRouteRunner.ts` maps `activeRun.routeLeg` to the current map leg and the travel beat after it. A leg win persists drops and the next `routeLeg`, shows the travel card, then restarts `AdventureScene` on the next map. The final leg pays the activity bundle.

### End of adventure (invariant)

Mirror night end:

- Pure: `systems/adventureEndRules.ts` → `resolveAdventureEndSave` / `applyAdventureResultDetailed` in `GameState.ts`.
- Presentation: the scene returns to Town. A new permanent may set the Town status line. There is no `AdventureRunEnd` haul panel yet.
- Adventure code does **not** patch gold/gear field-by-field in the scene.

On success, grants the activity’s **reward bundle** (all archetypes in [Reward archetypes](#reward-archetypes)); expected value per segment should beat passive town income — tune via sim later.

---

## Quests

Quests are **optional** story and economy threads that stitch together **day segments**, **adventures**, and existing town loops (trader Wants, Fortify, nights). They pay with the same [reward archetypes](#reward-archetypes) as activities, often mixing several in one chain. Implemented in **P5**. `public/data/quests.json` ships the mapping-table quests, including the trade, fortify, companion, and delve spines. Menu, town, and meta activities advance `completeActivity` steps when they commit. A filled trader request advances `traderWant`. Material and item deliveries turn in on the quest board.

### Principles

- **Well rewarded:** a finished chain should beat ad-hoc grinding the same segments (permanents, shops, allies, talent point on capstones).
- **Never hard-block nights:** incomplete quests do not prevent **Start night**; at most they leave rewards unclaimed.
- **Fail v1:** failing an adventure step loses **time** only (segments already spent at Commit); quest stays on the current step unless **expired**.
- **Concurrency:** **Any number** of quests may be **active**; each tracks its own `stepIndex`.
- **Expiration (required):** every quest defines when it **expires** if incomplete; on expiry set `status: "expired"` only, clear rewards for that chain, optional `setsFlagOnExpire`.
- **Segment flavour:** many turn-ins and petitions are **evening-only**; scouting and gathers skew **morning**.

### Data (`public/data/quests.json`)

```json
{
  "quests": [
    {
      "id": "quest_courier_lost",
      "label": "The lost courier",
      "giver": "town_market_stall",
      "nightMin": 4,
      "nightMax": 12,
      "expiresAfterNights": 4,
      "prerequisiteQuestIds": [],
      "requiresFlags": [],
      "activate": "side",
      "setsFlagOnComplete": "quest_courier_rescued",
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
| `nightMin` / `nightMax` | Quest appears on the board and auto-offers only in this campaign night window. An accepted quest stays listed until it completes or expires. |
| `expiresAfterNights` | **Required.** From `startedNight` (or accept night), quest **expires** after this many **town calendar advances** (won nights that reset `day`), unless completed. Alternative: `expiresAtNight` (inclusive last night) — use one, not both. |
| `expiresOnAbandon` | Optional: if player abandons a linked `activityId`, expire immediately. |
| `prerequisiteQuestIds` | All must be `completed` before this quest is **available**. |
| `requiresFlags` / `setsFlagOnComplete` | Routing and activity unlocks. |
| `giver` | Town building id or `evening_board` for planner-only pickup. |
| `chainId` | Optional.group for UI (`chain_trade`, `chain_delve`). Short/long rules below. |
| `chainRole` | `short` \| `long` \| `capstone` (within a spine) — documentation + planner badge. |
| `activate` | **`story`** \| **`side`** (required). **Authoring rule:** default `side`; set **`story`** when `chainRole === "capstone"` or `chainId` is a listed [meta-spine](#meta-spine-chainids-story-auto) (`chain_trade`, `chain_delve`, …). |
| `steps[]` | Linear order; `save.quests.progress[questId].stepIndex` points at current step. |

### Step kinds (`steps[].kind`)

| `kind` | Player action | Typical segment | Advances when |
|--------|---------------|-----------------|---------------|
| `completeActivity` | Run a `day_activities.json` id (adventure or menu) | per activity | Activity succeeds (fail = time only, no advance) |
| `eveningTurnIn` | Open evening quest board / giver | evening | Player confirms turn-in (**free** — does not consume a segment) |
| `deliverItem` | Hand in gear from bag (`itemId` matches base, unique or trait id) | evening | Item removed + validate |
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
  status: "available" | "active" | "completed" | "expired";
  stepIndex: number;
  /** `chooseMenu` / branch steps: stepId → choiceId */
  choices?: Record<string, string>;
  counters?: Record<string, number>;
  startedNight?: number;
};
```

`save.quests.progress` keyed by `questId`. **Story** quests flip to **active** on **Town enter** (after a won night) when `listAvailableQuests` says available — before the player opens the planner. **Side** quests stay **available** until **Accept** on the Quest tab or giver building. Multiple **active** quests allowed. Completing last step sets **completed** and applies `setsFlagOnComplete` (must use `quest_*` prefix). **`check:data`** requires `expiresAfterNights` or `expiresAtNight`, and `activate`, on every quest; warns if `story` without capstone/meta-spine, or `side` on a capstone row.

**Activity menu branches:** while resolving `kind: menu` / `chooseMenu`, write `save.day.lastMenuChoices[activityId] = choiceId` (cleared on won-night `day` reset). Quest steps use `progress[questId].choices[stepId]` instead.

**Expiration tick:** on each **won** night → `prepareDefenseNight` / town return path calls `questRules.tickExpirations(save)` before resetting `day` (loss does not tick).

### UI surfaces

| Surface | Role |
|---------|------|
| **Day planner → Quests tab** | Lists available/active; links to required activity with segment + night grey-out |
| **Quests tab** | Active quest pins; **Turn in** for free `eveningTurnIn` steps (`evening-board-turn-in`) |
| **Giver building plate** | Badge when a quest step targets that building |
| **Adventure HUD** | Optional pin: “Quest: destroy ward nests (2/3)” |

### Quest ↔ activity mapping

| Relationship | Example |
|--------------|---------|
| Quest **requires** activity | Step `completeActivity` → `quarry_run` |
| Activity **requires** quest flag | `smugglers_crawl` needs `quest_smuggler_intro` step 1 done |
| Quest **unlocks** activity tomorrow | `rumour_at_stall` sets `activity_*` reveal flag or `rumour_*` hook |
| Parallel steps | v2; v1 stays linear chains |

---

### Meta-spine `chainId`s (story auto)

Quests on these spines use **`activate: "story"`** (auto-active on town enter). All other quests default **`side`** unless explicitly documented as story in the catalog tables.

| `chainId` | Theme | Example capstone quest ids |
|-----------|-------|----------------------------|
| `chain_trade` | Caravan, smuggler, market | `quest_caravan_rights` (capstone) |
| `chain_delve` | Barrow, hive, Cinderford | `quest_barrow_witness` (capstone) |
| `chain_fortify` | Yard, siege rehearsal | `quest_siege_charter` (capstone) |
| `chain_clinic` | Plague / resist | `quest_clinic_sample` (capstone) |
| `chain_well` | Haunted well blessings | `quest_well_patron` (capstone) |

`chainRole: "capstone"` on any quest also implies **`activate: "story"`** (`check:data` enforces consistency).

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

Side quest `quest_street_raids` (nights 10–20, 6-night expiry) is not a chain: win Reverse siege on Market street, win Street press on Lantern lane, then evening turn-in for gold and stone. See [Street raids](#street-raids).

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

Players may enter a spine mid-way if `nightMin` allows and prerequisites are waived by flags (v2); v1 requires full order. **G4 MVP** `quest_courier_lost` remains **`side`** (not on a meta-spine table).

**`deliverMaterial` quest steps:** do not ship in quest JSON until **WP21** is merged; then validate stacks and spend via free town UI.

---

### Master map: idea → segment → location(s) → map → reward

All activities in this table ship in `day_activities.json`; some of the quest and reward entries are still designs. See that file and `quests.json` for the rewards and quests currently shipped.

| Activity `id` | Quests | Start | Dur | Where | `mapId` / `routeId` | Rewards (activity) | Quest capstone extra |
|---------------|--------|-------|-----|-------|---------------------|--------------------|-------------------------|
| `mist_hunt` | courier | M | 1 | Morrow Copse | `adv-mist-grove` | `gold`, `loot` | `shop-itinerant` |
| `heartwood_cutting` | kindling | M | 1 | Lantern Pine Ridge | `adv-pine-edge` | `townMaterial` | `wall_repair_boost` |
| `grave_plot_survey` | churchyard | M | 1 | Saint Vey’s Outer Yard | `adv-churchyard` | `mortar`, chance cap | `fortify_cap_+1` |
| `refugee_column` | refugee | M | 1 | West Debt Road → Shanty Culvert | `route_refugee_column` | `allyContract` Captain Thess 1n, `unlockArea`, `shop-caravan` | militia captain (shipped as the activity contract) |
| `caravan_escort` | caravan | A | 2 | Salt Ell Road → Copper Ford | `route_caravan_escort` | `gold`, caravan shop | charter `gold` |
| `quarry_run` | quarry | A | 2 | Broken Tooth Quarry | `adv-quarry-pit` | `stone` | Yard flag |
| `duelling_pit` | duel | A | 1 | Back Pit | `adv-pit-circle` | weapon `loot` | unique polearm |
| `smugglers_crawl` | smuggler | A | 2 | Undercellars → Undercroft → Jetty | `route_smuggler_crawl` | `shop-smuggler`, `loot`, Nell Wire 2n | — |
| `barrow_descent` | barrow | M | 3 | Kings’ Sleeve → Barrow Deep | `route_barrow_descent` | `loot`×2, `relic_slot`, `bag_row_5`, `fortify_cap_+1`, ruin shop | relic `gold` |
| `burn_the_hive` | hive | M | 3 | Hive Rim → Brood Hollow | `route_hive_burn` | `resin`, `flag` | `swarm_weak` |
| `lost_settlement` | hamlet | M | 3 | Cinderford Gate → Forum → Reliquary | `route_cinderford` | ruin shop, request slot | deed gate |
| `siege_rehearsal` | siege | M | 3 | Mustermead | `adv-rehearsal-field` | `stone`, `heartwood`, `rehearsal_focus`, Squire Bram 2n | `squire` (shipped as the activity contract) |
| `pilgrimage_loop` | pilgrim | M | 3 | Waystone Heath → Sunken Chapel | `route_pilgrimage` | `gold`, `mortar`, `loot`, `talentPoint`, Sister Hale 2n | `talentPoint` |
| `witching_hour_delve` | (future) | E | 1 | Widow’s Walk Crypt | `adv-witching-crypt` | spell `loot` | — |
| `memorial_rite` | memorial | E | 1 | Saint Vey’s (rite) | — | `nightBuff` `morale_break`, `shop-twilight` | — |
| `well_blessing` | well patron | M | 1 | Haunted Well | — | `nightBuff` pick | permanent both |
| `scout_report` | scout net | M | 0 | Gallows (intel) | — | `flag` | permanent intel |

---

### Sample fully mapped quest (reference)

`quest_barrow_witness` — **`route_barrow_descent`** (travel between barrow maps).

| Step | Nights | Seg | Kind | Where / target | On advance |
|------|--------|-----|------|----------------|------------|
| 0 `hear_rumor` | 12+ | E | `eveningTurnIn` | Evening board, **Gallows** annexe | `flag` `rumour_barrow_eve` |
| 1a `approach` | 12–20 | M | *(route leg 1)* | **Kings’ Sleeve** barrow crown | clear overlook |
| 1b `travel` | — | — | `travel` | Cutscene: descent stair | — |
| 1c `descent` | 12–20 | M | *(route leg 2)* | **Barrow Deep** ossuary | activity `barrow_descent` complete |
| 2 `relic` | 12–20 | E | `deliverItem` | Evening board · `unique_barrow_relic` | `permanentUpgrade` `relic_slot`; `gold` 200 |

---

### Implementation notes (P5)

- Pure: `systems/questRules.ts` — `acceptQuest`, `advanceQuestStep`, `listAvailableQuests(save, segment, night)`.
- Hook `resolveAdventureEndSave` and night end to call `onQuestHook(save, event)`.
- Tests: step transitions, night window, prerequisite chain, deliverItem validation, **expiration** on won-night tick (loss does not tick), multiple concurrent active quests.
- `check:data`: quest `activityId` refs exist in `day_activities.json`; each quest has `expiresAfterNights` or `expiresAtNight`; each `routeId` leg references `adventure-maps.json`; quest night windows ⊆ activity windows or document exceptions.

---

## Save shape

Bump `SAVE_VERSION` for the daytime feature. **`normalizeSave` supplies defaults for new saves only** — do **not** ship migration logic for pre-daytime campaign saves (out of scope).

```ts
/** Absent until first won night after night 1. */
day?: {
  segment: "morning" | "afternoon" | "evening";
  spent: ("morning" | "afternoon" | "evening")[];
  /** Rollback target for Abandon; cleared after success/fail wipe. */
  beforeCommit?: { segment: ...; spent: ... };
  activeRun?: {
    activityId: string;
    routeLeg?: number;
    adventureState: ...;
  };
  /** Menu branch picks for current calendar day (cleared on won-night day reset). */
  lastMenuChoices?: Record<string, string>;
  /** Optional: activityId → night when last succeeded (for cooldownNights). */
  /** night when cooldown started (set on Commit). */
  activityCooldownAnchor?: Record<string, number>;
};
quests: { progress: Record<string, QuestProgress> }; // status includes "expired"
adventure?: { unlockedAreaIds: string[] };
/** Stacks for cap-raise spends (Milestone G/K). */
materials?: Record<string, number>;
/** Next-night (or tagged) buffs from day content. */
nightBuffs?: Array<{ buffId: string; nightsLeft: number }>;
/** Support roster contracts. */
allies?: Array<{ allyId: string; nightsLeft: number }>;
/** Last squad order. Omitted on old saves and when the order is Follow. */
allySquadOrder?: "hold" | "charge" | "regroup";
/** One-time unlock ids (bag rows, vendors, mechanics). */
permanents?: string[];
/** Extra shop sessions / unlocked vendor ids. */
shops?: /* extends SaveShops */ {
  unlockedShopIds?: string[];
  /** Vendor available only in listed segments today. */
  segmentShops?: Array<{ shopId: string; segments: ("morning"|"afternoon"|"evening")[] }>;
};
```

On **won** night → `prepareDefenseNight`: reset `day.segment` / `day.spent` (new morning), **retain** `day.activeRun` if set, tick quest expirations, decrement `nightBuffs` (in `applyNightResultDetailed`) / ally `nightsLeft`. On **lost** night → **do not** mutate `day`, `activeRun`, or quest progress.

---

## Daytime systems specification

Pure rules live under `src/systems/` (and `src/gear/` for loot). Scenes call them once at end of activity / night, same pattern as `nightEndRules.ts`.

### File inventory (`public/data/`)

| File | Purpose |
|------|---------|
| `day_activities.json` | Planner rows: segments, duration, `routeId` / `adventureMapId`, rewards |
| `adventure-maps.json` | Tile fields + spawn zones + `locationLabel` |
| `adventure_routes.json` | Multi-map legs + travel |
| `adventure_encounters.json` | Per-map or per-leg spawn groups (references `enemies.json` ids) |
| `adventure_random_events.json` | Optional pool: ≤1 roll (~25%) per adventure run. All 14 shipped adventures have at least one row |
| `day_reward_profiles.json` | Night-band reward bundles. Success resolves the matching band for the activity `rewardsProfile`. |
| `quests.json` | Chains and steps |
| `night_buffs.json` | Buff definitions for `save.nightBuffs` |
| `town_materials.json` | Material ids, cap-spend targets |
| `allies.json` | Ally combat + contract metadata |
| `day_shops.json` | Segment vendors (`shop-twilight`, …) |
| `permanents.json` | Registry of `permanentUpgrade` ids → unlock behaviour |

`check:data` must validate cross-refs (activity → route → map → encounter; quest → activity).

### Flag id conventions (`save.flags`)

All new daytime flags use a **domain prefix** (string key on flat `save.flags`):

| Prefix | Used for | Example |
|--------|----------|---------|
| `quest_` | Quest complete / expire / step gates | `quest_courier_rescued` |
| `activity_` | Activity completion, hidden unlocks | `activity_smuggler_intro` |
| `scout_` | Scout / intel activities | `scout_intel_n8` |
| `shop_` | Vendor unlocks | `shop_twilight_unlock` |
| `rumour_` | Rotating rumours, board hooks | `rumour_barrow_eve` |

`check:data` rejects new daytime flags without a known prefix. Legacy non-prefixed flags in existing campaign data are untouched; **new** content from this milestone follows the table.

### `night_buffs.json`

MVP uses **one handler function per buff id** — no open-ended `mods` object. Data references a **`handler`** string; `check:data` requires it to exist in `NIGHT_BUFF_HANDLERS` (or equivalent registry in `applyNightBuffMods.ts`).

```json
{
  "buffs": [
    {
      "id": "wall_repair_boost",
      "label": "Warden's grease",
      "scope": "defense",
      "durationNights": 1,
      "stackRule": "replace",
      "handler": "structureRepairDiscount25"
    },
    {
      "id": "wall_hp_cap_-5pct",
      "label": "Reckless oath",
      "scope": "defense",
      "durationNights": 1,
      "stackRule": "replace",
      "handler": "townWallHpMaxMul095"
    },
    {
      "id": "spell_power",
      "label": "Witching focus",
      "scope": "defense",
      "durationNights": 1,
      "stackRule": "max",
      "handler": "spellDamagePct15"
    }
  ]
}
```

| Field | Rule |
|-------|------|
| `scope` | `defense` (MVP) \| `adventure` \| `both` — handler must support scope |
| `durationNights` | Decrement on a won night (`applyNightResultDetailed`); remove at 0 |
| `stackRule` | `replace` \| `max` \| `sum` — `replace` and `max` keep one active instance (duplicates never stack); `sum` runs the handler once per active duplicate entry |
| `handler` | Registered id → `(save, buffInstance) => SaveGame` or Defense-side modifier attachment |

**Order on night start:** `normalizeSave` → `applyNightBuffMods` (dispatch handlers for active `save.nightBuffs`) → enter Defense. New buff = **new handler** + JSON row (no generic mod keys in v1).

Shipped handlers: `structureRepairDiscount25` (25% off structure repair costs), `townWallHpMaxMul095` (-5% wall HP max for the night), `spellDamagePct15` (+15% spell damage in Defense), `memorialCourage` (+10% wall HP max for the night; the earlier enemy-morale-break idea has no morale system yet, so the rite steadies the wall instead), `wellWard` (+5% wall HP max for the night; `well_blessing_both` grants it with the first blessing). The night-end summary shows the night's wall HP max after these modifiers.

### `town_materials.json` + cap spends

| Material `id` | Sources (examples) | Spend at | Effect on spend |
|---------------|-------------------|----------|-----------------|
| `heartwood` | Lantern Pine, quests | Witchlight Beacon panel | +1 wall upgrade cap tier (campaign cap on save) |
| `stone` | Broken Tooth, quarry quest | Fortify footer | +1 max structure slot at current Yard level |
| `mortar` | Saint Vey's Yard | Fortify footer | +1 build-band row (cap, stacked slowly) |
| `resin` | Hive burn | Fortify footer | Trap charge refills cost 25% less |

From **P3** content, `applyDayRewards` grants `townMaterial` into `save.materials`. **WP21** (required for **G3**) adds canonical `save.caps`, spend actions at Witchlight / Fortify (per `town_materials.json`), and UI to raise caps or set the resin trap-charge discount (25% off charge refills) — **G3 proof:** Vitest scene/unit test only (no new Playwright).

Spend is a **free town UI** action (not a planner segment).

### `permanents.json`

| `id` | Unlocks |
|------|---------|
| `fortify_cap_+1` | +1 structure count cap (Yard) |
| `trader_request_slot` | +1 concurrent buy request |
| `bag_row_5` | +5 bag slots |
| `well_blessing_both` | Well menu grants both blessing effects |
| `relic_slot` | **MVP:** +1 equip on gear panel **Relic** row (not shared with ring/amulet); validators reject overflow |

Grant once via `applyDayRewards`; duplicates no-op. Checked in shop/talent/gear validators by id. **`relic_slot` ships in MVP** (WP6 validators) even if the first grant is barrow / WP17 content.

### `allies.json` + `save.allies`

```json
{
  "allies": [
    {
      "id": "militia-captain",
      "displayName": "Captain Thess",
      "defenseSpawn": { "lane": "south", "offsetWu": 120 },
      "enemyTemplateId": "bruiser",
      "hpMul": 2.2,
      "damageMul": 1.1,
      "role": "tank",
      "ai": "tankHold",
      "kit": { "interceptRangeWu": 280 },
      "contractNightsDefault": 3
    }
  ]
}
```

Companions are the daytime loop's biggest power fantasy: finish an adventure, and a tank, healer, or trapper fights beside the hero on later adventures and on the next campaign night.

| Role | Ally | Adventure source | Night join |
|------|------|------------------|------------|
| Tank | Captain Thess (`militia-captain`) | `refugee_column` | Next campaign night while the contract lasts |
| Healer | Sister Hale (`chapel-medic`) | `pilgrimage_loop` | Next campaign night while the contract lasts |
| Trapper | Nell Wire (`snare-setter`) | `smugglers_crawl` | Next campaign night while the contract lasts |
| Tank | Squire Bram (`squire`) | `siege_rehearsal` | Next campaign night while the contract lasts |

| Rule | Behaviour |
|------|-----------|
| Contract | `save.allies[]`: `{ allyId, nightsLeft }`; decrement on a **won** night only and drop at zero |
| Adventure | Active contracts spawn beside the hero on later adventure encounters |
| Night defense | Companions join a **campaign** night when at least one contract still has nights left. Endless and wave-planner runs do not spawn them |
| Roles | Tanks peel supports and intercept the enemy closest to the hero, holding the threat side. Healers and trappers stay behind the front, kite when pressed, heal or snare from range, and only melee if cornered |
| Orders | One compact HUD button cycles **Follow** (default: stay near the hero), **Hold** (keep the posted spot and fight inside a leash; Hale still heals wounded allies inside the leash, and supports kite nearby threats without leaving it), **Charge** (push further toward the threat, with targets and posts capped so the squad cannot chain away from the hero), and **Back** (regroup on the hero and only fight enemies that threaten the hero or that ally directly). Roles stay the same under every order. The choice is saved as `save.allySquadOrder`; older saves load as Follow |
| Art | Each companion uses packed 8-direction idle, walk and attack sheets under `public/assets/sprites/allies/<allyId>/`, drawn at the hero's idle scale. Supports play the attack clip for heal and snare; tanks play it for swings. There is no death clip: a dead ally tints and fades, then despawns |
| Death | Ally despawn; contract unchanged (not killed permanently) |
| Briefing step | Shipped as `night_watch_briefing`. The activity sets `save.allies[].spawnLane` to `north`; otherwise allies use their `allies.json` `defenseSpawn` lane |

### Special shops (`day_shops.json` or `shops.json`)

Planner row `kind: shopSession` (or activity linked to `shopId`) uses the same **Commit** flow:

1. **Commit** → charge `durationSegments` (must be **> 0** for shop sessions unless a zero-cost preview row exists).
2. Roll stock **once** into `save.shops.segmentShops[]` for that `shopId` + current segment.
3. Open shop overlay (gear pipeline as trader); purchases write to save immediately.
4. **Close** session when player dismisses **or** when the calendar segment advances past the session’s allowed segment (evening-only shops disappear after evening ends).

A shop opens when `save.shops.unlockedShopIds` contains its id, when the quest named in `day_shops.json` `unlock` is completed, or when `save.flags` contains that `unlock` value. Current unlock paths:

| Shop `id` | Current unlock | Typical activity segment |
|-----------|----------------|---------------------------|
| `shop-itinerant` | `quest_courier_lost` turn-in | Morning |
| `shop-caravan` | `refugee_column` or `caravan_escort` (`quest_caravan_rights` is still a design) | Afternoon |
| `shop-twilight` | `memorial_rite` (`unlock` field is `shop_twilight_unlock`) | Evening |
| `shop-smuggler` | `smugglers_crawl`, `debt_road_patrol`, or `quest_smuggler_debt` | Afternoon + evening |
| `shop-ruin-merchant` | `barrow_descent`, `lost_settlement`, or `quest_lost_hamlet_deed` | Any |

`save.shops.unlockedShopIds` permanent; `segmentShops` holds **today’s** rolled sessions only. Stock tables keyed in `day_shops.json`.

### `AdventureScene` contract (MVP)

| Topic | Rule |
|-------|------|
| Win | Leg `objective` met (see encounters appendix) |
| Lose / wipe | Fail v1: no activity bundle; `activeRun` cleared; segments stay spent; triggered loot kept |
| Flee | In-HUD/pause **Flee** → wipe (segments spent, cooldown anchor kept, no activity bundle) |
| Abandon | Pause **Abandon outing** → restore `day` from `beforeCommit`; clear `activeRun` + cooldown anchor |
| Mid-route save | Persist `activeRun` + `routeLeg` + leg state; survives **won** night if player started night mid-run |
| Wall | No `townWallHp`; player death = wipe |
| Loadout | Same bag and spell bar as Defense (cooldowns apply as in night) |
| Consumables | **Shared** `save.consumables` — bombing/potion uses in adventure **deplete** the same charges as the next defense night |
| Player HP | **Full heal** at adventure start (each Commit → scene load); town HP unchanged until next night |
| Abandon UI | HUD **Pause** button → pause menu → **Abandon outing** → `dayRules.abandonRun` (rollback when snapshot exists) |
| Structures / breach | Not loaded in adventure |
| Targeting / shots | Shared nav grid is the sight grid: hero targeting, shots, and blasts skip bodies behind stage props |

### Night integration (`prepareDefenseNight` / night end)

**Before a defense night (town → Defense):**

1. If `activeRun` → planner already warned; proceed.  
2. Existing stock / buff / ally prep unchanged unless other systems say otherwise.  
3. Persist save → `beginDefenseRun`.

**After won night (Defense → town):**

1. `questRules.tickExpirations(save)`.  
2. Reset `day` → `segment: morning`, `spent: []`, clear `beforeCommit`; **keep** `activeRun` when present.  
3. Decrement ally `nightsLeft`; remove expired allies and expired buffs.  
4. Roll trader/blacksmith stock (existing).

**After lost night:** no daytime fields updated.

Endless / wave planner: **skip** day model entirely (no `day` on those runs; Gallows unchanged for debug).

---

## Work breakdown, dependencies, and parallel tracks

**Historical plan:** WP0–WP22 and gates G0–G4 are done and merged on `main`. Follow-ups FU1–FU8 are implemented on this branch.

Work is split into **work packages (WP)**. Each WP lists **depends on** (must merge first), **unblocks**, and **parallel OK** (safe to run in another branch/PR at the same time once dependencies are met).

**Integration gates (G)** are serial milestones — run E2E and merge order at each gate before starting dependent WPs that touch the same files.

### Agent coordination (parallel agents)

Multiple agents may implement daytime work at once. **Claim and release work in [ADVENTURE_WORK_STATUS.md](./ADVENTURE_WORK_STATUS.md)** — do not rely on chat alone.

| When | Action |
|------|--------|
| **Pick up a WP** | Set Status → `in_progress`, Owner → your `cursor/...` branch (or agent run id), Updated → today |
| **Finish (PR merged)** | Status → `done`, clear Owner, note PR # in **Notes** |
| **Stop / hand off** | Status → `not_started` or leave `in_progress` with Note explaining blocker |

Only one agent per WP in `in_progress`. Respect **depends on** in the [work packages](#work-packages) table before claiming. Prefer low-conflict WPs in parallel ([parallel execution plan](#parallel-execution-plan-suggested)). When your PR lands on `main`, update gates in `ADVENTURE_WORK_STATUS.md` only when **all** WPs for that gate are merged **and** Proof is green (strict — no partial gate).

Future agents: read **ADVENTURE_WORK_STATUS.md first**, then this section.

### Dependency overview

```mermaid
flowchart TD
  WP0[WP0 Data stubs]
  WP1[WP1 DATA_FIELDS + check:data]
  WP2[WP2 Save + day pure rules]
  WP3[WP3 Gallows routing]
  WP4[WP4 DayPlanner UI shell]
  WP5[WP5 Activity list + commit]
  WP6[WP6 adventureEndRules + rewards]
  WP7[WP7 AdventureScene kernel]
  WP8[WP8 Encounter runner]
  WP9[WP9 Route runner]
  WP10[WP10 Content mist + loot tables]
  WP11[WP11 Content refugee route]
  WP12[WP12 Evening tab + board UI]
  WP13[WP13 questRules]
  WP14[WP14 Night buffs in Defense]
  WP15[WP15 Quest courier content]
  G0[G0 Foundation]
  G1[G1 Planner playable]
  G2[G2 First adventure E2E]
  G3[G3 Routes + evening]
  G4[G4 Quest E2E]

  WP0 --> WP1
  WP0 --> WP2
  WP0 --> WP10
  WP1 --> G0
  WP2 --> WP3
  WP2 --> WP5
  WP2 --> WP6
  WP3 --> WP4
  WP4 --> WP5
  WP5 --> G1
  WP6 --> WP7
  WP7 --> WP8
  WP8 --> G2
  WP7 --> WP9
  WP5 --> WP10
  WP10 --> G2
  WP9 --> WP11
  WP4 --> WP12
  WP6 --> WP13
  WP5 --> WP13
  WP12 --> WP15
  WP13 --> WP15
  WP10 --> WP15
  WP2 --> WP14
  WP11 --> G3
  WP12 --> G3
  WP21 --> G3
  WP15 --> G4
  WP14 --> G4
```

### Work packages

| WP | Name | Depends on | Unblocks | Parallel OK (after deps) |
|----|------|------------|----------|---------------------------|
| **WP0** | JSON stubs + ids from this doc | — | WP1, WP2, WP10, WP11 | — |
| **WP1** | `DATA_FIELDS.md` + `check:data` refs | WP0 | G0 | WP2, WP10 (content authors) |
| **WP2** | `SAVE_VERSION` bump, new `SaveGame` fields, `dayRules.ts` (`canStart`, `commitActivity`, abandon rollback) | WP0 | WP3, WP5, WP6, WP14 | WP1, WP10 |
| **WP3** | Gallows `opensDayPlanner`, `townBuildingMenu` | WP2 | WP4 | WP6, WP7, WP10 |
| **WP4** | `DayPlannerOverlay` shell (strip, tabs, start night, E2E ids) | WP3 | WP5, WP12 | WP6, WP7, WP8, WP10 |
| **WP5** | Load `day_activities.json`, commit activity, spend segment | WP2, WP4 | G1, WP10 integration | WP8, WP9, WP11 |
| **WP6** | `adventureEndRules.ts`, `applyDayRewards` (gold, loot) | WP2 | WP7, WP13 | WP4, WP10, WP14 |
| **WP7** | `AdventureScene` bootstrap, map load, return to Town; start `src/combat/` extract | WP6 | WP8, WP9 | WP4, WP10 (map art JSON only) |
| **WP8** | Encounter runner + **all v1 objective kinds**; continue combat extract; **mist random** (≤1/run) | WP7 | G2 | WP9 (separate files) |
| **WP9** | Route runner + travel beats + `activeRun.routeLeg` | WP7, WP8 | WP11, G3 | WP12 |
| **WP10** | Content: `adv-mist-grove`, `enc_mist_grove`, `mist_hunt`, `loot.json` hunt-t1 | WP0 | G2 (with WP5+WP8) | WP11, WP14, WP1 |
| **WP11** | Content: refugee maps, route, encounters, `refugee_column`; **`unlockArea` reward** | WP9, WP0 | G3 | WP12, WP15 |
| **WP12** | Quests tab, evening board UI; **one `kind: town` row** (`talent_lecture`) + one evening activity | WP4 | WP15, G3 | WP11, WP13, WP14 |
| **WP21** | `save.caps`, material spend UI (Witchlight / Fortify per data) | WP2, WP6 | G3 | WP11, WP12 |
| **WP13** | `questRules.ts`, hooks on adventure end / turn-in | WP6, WP5 | WP15 | WP14, WP11 |
| **WP14** | `night_buffs.json`, per-handler `applyNightBuffMods` in Defense | WP2 | G4 | WP13, WP12, WP11 |
| **WP15** | `quest_courier_lost` data + evening turn-in + shop flag | WP13, WP12, WP10 | G4 | WP14 |
| **WP16** | Allies in Defense (post-MVP core) | WP2, WP14 | — | Most WPs |
| **WP17** | Whole-day barrow route + activity (P4 stretch) | WP9 | — | WP15 if no route file conflict |
| **WP18** | E2E: `day-planner-start-night` | WP4 | G1 sign-off | WP7+ (different spec files) |
| **WP19** | E2E: `adventure-mist-hunt` (win + Flee wipe) | G2 | — | WP19 with WP18 sequential specs OK |
| **WP20** | E2E: `quest-courier-lost` | G4 | — | — |
| **WP22** | Companions from adventures: tank / healer / trapper contracts join later adventures and campaign nights | WP16 | — | Most WPs |

### Integration gates (serial checkpoints)

| Gate | Requires merged WPs | Proof |
|------|---------------------|--------|
| **G0 Foundation** | WP0, WP1 | `npm run check:data` green; stubs parse at Boot |
| **G1 Planner playable** | WP2–WP5, WP18 | Start night only from planner; segments advance; E2E planner spec |
| **G2 First adventure** | WP5, WP6–WP8, WP10, **WP19** | `adventure-mist-hunt` E2E: **win + Flee** paths; all v1 objective kinds on shipped encounters |
| **G3 Routes + evening** | WP9, WP11, WP12, **WP21** | Refugee route E2E; **`unlockArea`**; `talent_lecture` town row; evening activity; WP21 **Vitest** cap spend |
| **G4 Quest loop** | WP13, WP14, WP15, **WP20** | `quest-courier-lost` E2E; night buff handler wired in Defense |

### Parallel execution plan (suggested)

After **G0**, up to **four** streams can run until **G1** file collisions (touch `TownScene` / save only in one stream):

| Stream | WPs | Owner focus |
|--------|-----|-------------|
| **A — Town UX** | WP3 → WP4 → WP5 → WP18 | Overlay, Gallows, segment UI |
| **B — Adventure runtime** | WP6 → WP7 → WP8 | Scene + encounters (use stub map JSON locally) |
| **C — Data / content** | WP10 (+ WP11 map JSON only) | Maps, encounters, loot rows, activities file |
| **D — Defense buffs** | WP14 | Optional before G4; no planner dependency beyond WP2 |

**Merge order for G1:** WP2 → WP3 → WP4 → WP5 (save first, then menu, then overlay, then bind activities).

After **G1**, merge **WP6–WP8** then **WP10** for **G2** (adventure must call end rules before content E2E).

After **G2**, **WP9**, **WP12**, and **WP21** in parallel → **WP11** needs WP9 → **G3** (all four WPs + proof).

After **G3**, **WP13** and **WP15** serial (rules before quest content); **WP14** parallel if Defense-only.

**High-conflict files** (avoid parallel edits): `TownScene.ts`, `townBuildingMenu.ts`, `GameState.ts` / `SAVE_VERSION`, `installE2E.ts`, `day_activities.json`.

**Low-conflict parallel-friendly:** `adventure-maps.json`, `adventure_encounters.json`, `AdventureScene*.ts`, `questRules.ts`, `night_buffs.json`, dedicated `e2e/*.spec.ts`.

### Phase summary (maps to gates)

| Phase | Gate / WPs | Deliverable |
|-------|------------|-------------|
| **P0** | G0 / WP0–WP1 | Data stubs + validation |
| **P1** | G1 / WP2–WP5, WP18 | Planner + start night |
| **P2** | G2 / WP6–WP8, WP10, WP19 | `mist_hunt` + AdventureScene |
| **P3** | G3 / WP9, WP11–WP12, WP21 | Refugee route + evening + material cap spend |
| **P4** | WP17 | Whole-day barrow (stretch) |
| **P5** | G4 / WP13–WP15, WP20 | Courier quest + buffs |
| **P6** | WP16, WP22 | Allies and adventure companions; sim and remaining content stay follow-ups |

### MVP checklist by WP (detail)

**WP0** — Add stub JSON files listed in [File inventory](#file-inventory-publicdata). Courier-only row in `quests.json`.

**WP1** — `DATA_FIELDS.md`; `check:data` cross-refs (activity → map → encounter → `enemyId`).

**WP2** — Migration + `dayRules.test.ts` (segment spend, night window, `durationSegments: 3` morning rule).

**WP3–WP5** — See [Day planner UX and E2E](#day-planner-ux-and-e2e); retarget golden-path Gallows.

**WP6–WP8** — Adventure end + scene + encounters; reuse loot pipeline from [Encounters appendix](#encounters-and-loot-appendix).

**WP10** — Morrow Copse / `mist_hunt` + **one** random-event stub for mist (≤1/run).

**WP7–WP8** — Move shared player/spell/damage helpers into `src/combat/` incrementally; Defense and Adventure both import.

**WP9 + WP11** — Refugee column route + two maps.

**WP12** — `memorial_rite` or `witching_hour_delve` (evening exclusive).

**WP21** — `save.caps` + spend at Fortify or Witchlight; **`*.scene.test.ts` or `dayRules`/materials unit test** (G3 proof — no Playwright).

**TownScene** — on enter after won night, call `questRules.activateStoryQuests(save)` before UI.

**WP13 + WP15** — `quest_courier_lost` (`activate: side`) two-step chain + itinerant shop flag.

**WP18+** — Retarget existing campaign e2e to planner-only night ([E2E policy](#e2e-policy-planner-only-night)).

**WP14** — Wire 2–3 buffs; malus oath can wait.

### MVP content bound (ship list)

| Include at MVP end (through G4) | Exclude until post-MVP |
|--------------------------------|-------------------------|
| G1–G4 proof specs | G4 not required for first merge if quest deferred |
| `mist_hunt` + refugee route | WP17 barrow, smuggler 3-leg |
| `quest_courier_lost` | Full meta spines |
| 2–3 night buffs (WP14) | Allies (WP16), `sim:economy` adventurer |

**Done in P1:** `town_special_gallows_square` has `opensDayPlanner`; after the first town day exists, the night starts only via the menu.

---

## Testing

| Layer | Expectation |
|-------|-------------|
| Pure rules | Commit charges segment; abandon rollback; fail keeps spend; loss leaves `day` unchanged; `activeRun` survives won night; quest expiration tick; `applyDayRewards` + auto-sell |
| Scene | `DayPlanner` / `AdventureScene` `*.scene.test.ts`; route leg handoff |
| E2E | `day-planner-start-night`, `adventure-mist-hunt`, `quest-courier-lost`, `refugee-column`, `adventure-combat` — [E2E](#day-planner-ux-and-e2e) |
| Data | `check:data`, `docParity`, encounter ↔ enemy ids |

---

## Encounters and loot appendix

`adventure_encounters.json` rows reference **`enemyId`** keys from `public/data/enemies.json`. Use **authored** enemy ids per spawn — **no** runtime `tierForNight(save.night)` retargeting. Activity `nightMin` / `nightMax` gate planner visibility only; designers author stats appropriate for that band.

### Encounter row shape

```json
{
  "id": "enc_mist_grove",
  "adventureMapId": "adv-mist-grove",
  "objective": { "kind": "clearGroups" },
  "groups": [
    { "atSec": 0, "enemyId": "skirmisher", "count": 4, "spawn": { "zone": "north_thicket" } },
    { "atSec": 20, "enemyId": "grunt_t2", "count": 3, "trigger": "lanternPostsLit", "elite": { "hpMul": 1.4, "affix": "thorn" } }
  ],
  "chests": [
    { "id": "grove_cache", "loot": { "tableId": "adventure-hunt-t1", "rolls": 1, "level": 8 }, "trigger": "interact" }
  ],
  "lootOnComplete": { "tableId": "adventure-hunt-t1", "rolls": 1, "level": 8, "trigger": "objectiveComplete" }
}
```

| Field | Meaning |
|-------|---------|
| `spawn` / zones | Named regions in `adventure-maps.json` (`spawnZones`) |
| `elite` | Optional per-group modifier (hp/damage/affix id) |
| `*.trigger` | When loot grants (`interact`, `groupDead`, `objectiveComplete`, …) |
| `level` on loot | Fixed roll level unless table says otherwise — **not** `levelFromNight` by default |

### Objective kinds (v1)

Ship **all** of these in **WP8** before **G2** sign-off. `encounter.objective` (or leg override) sets `kind` + params.

| `kind` | Win when | Fail when (v1) |
|--------|----------|----------------|
| `clearGroups` | All spawn `groups` defeated or skipped per design | Player wipe / flee |
| `reachExit` | Player reaches `exitZone` (map zone id) | Wipe / flee before exit |
| `interact` | Required `interactables[]` ids triggered (chest, lever, ward) | Wipe / flee; optional timeout none in v1 |
| `escortHp` | Escort entity survives until `exitZone` or timer end | Escort hp ≤ 0 or player wipe |
| `surviveSec` | Player alive at `durationSec` | Player dead before timer |
| `boss` | `bossGroupId` or `bossEnemyId` killed | Player wipe |

**G2 content expectation:** `enc_mist_grove` exercises `clearGroups` + `interact` (chest); refugee leg 2 uses at least one of `escortHp` / `reachExit` / `clearGroups` per authored JSON.

**Random events:** after encounter load, **one Bernoulli roll ~25%**; on success pick **one** entry from `adventure_random_events.json` tagged with the run's `activityId` (else no event). A hit shows `Event: <id>` on the Adventure HUD and applies the row effect: ambush spawn, shrine night buff, or cache loot.

**Map layout:** every row in `adventure-maps.json` supplies `spawnZones`, normalized `zonePositions`, `playerStart`, `props`, `ground`/`accent` colors, optional `artImage` (WebP scenic backdrop shown on the entry intro card), optional `tileset` (4×4 top-down Wang tileset WebP under `public/assets/adventure/tilesets/`, generated via `ArtGenerationPipeline` `POST /create-tileset`), and optional `propSprites` (map-object WebP obstacle props under `public/assets/adventure/props/`, generated via `POST /map-objects`), optional `size` (world width and height in 32px tiles; maps may be smaller than the viewport or several times larger, with a camera that follows the hero inside the map bounds), and optional `trails` (normalised polylines, including branches and loops, smoothed into the Wang trail). Each map has its own start, spawn positions, route and size. The ground is baked by interpolating the Wang corner values between tile corners, so trail and patch edges follow diagonal cuts along the curved trail instead of square steps (`adventureGroundSmooth.ts`, falling back to plain Wang tiles when pixels cannot be read). Ground variety uses a chained patch Wang tileset per theme, and decorative scatter plus edge framing are cosmetic only. Maps without layout fields fall back to the legacy stage geometry.

### Map / leg → encounter → enemies → loot

| Location | Map / route leg | Encounter `id` | Authored enemies (design band ~6–10) | Loot table (`loot.json` key) |
|----------|-----------------|----------------|----------------------------|------------------------------|
| Morrow Copse | `adv-mist-grove` | `enc_mist_grove` | `skirmisher`, `grunt` | `adventure-hunt-t1` |
| Lantern Pine Ridge | `adv-pine-edge` | `enc_pine_edge` | `grunt`, `ward` (rare) | `adventure-materials-t1` (material roll) |
| Saint Vey's Outer Yard | `adv-churchyard` | `enc_churchyard` | `grunt_t2` ×1 (dropped) | `adventure-hunt-t1` (low rolls) |
| West Debt Road | leg 1 refugee | `enc_west_debt_1` | `skirmisher`, `grunt` | — (quest step) |
| Shanty Culvert | leg 2 refugee | `enc_shanty_culvert` | `grunt_t2`, `bruiser` (1) | `adventure-escort-t2` |
| Salt Ell Road | caravan leg 1 | `enc_salt_ell` | `skirmisher`, archer line `sentry` | — |
| Copper Ford | caravan leg 2 | `enc_copper_ford` | `grunt_t2` waves + `bruiser`; `escortHp` (80 HP, 25 s) | `adventure-escort-t2` |
| Broken Tooth Quarry | `adv-quarry-pit` | `enc_quarry_pit` | `ward`, `grunt_t2` nests | `adventure-materials-t2` |
| Back Pit | `adv-pit-circle` | `enc_duel_pit` | single `bruiser` or `champion` row | `adventure-weapons-bias` |
| Widow's Walk Crypt | `adv-witching-crypt` | `enc_witching_crypt` | `herald`, `shaman` (spell kits); `interact` (`crypt_ward`, `witch_seal`) | `adventure-spell-risk` |
| Kings' Sleeve | barrow leg 1 | `enc_barrow_approach` | `ward`, `skirmisher` | — |
| Barrow Deep | barrow leg 2 | `enc_barrow_deep` | `bruiser`, `splitter`, `boss` (`herald_t3`) | `adventure-delve-t3` ×2 |
| Resin Hive Rim | hive leg 1 | `enc_hive_rim` | `fast_sapper`, `grunt_t2` | — |
| Brood Hollow | hive leg 2 | `enc_hive_brood` | `splitter`, `shaman`, boss objective | `adventure-delve-t3` + `resin` material |
| Cinderford Gate / Forum / Reliquary | `route_cinderford` legs | `enc_cinderford_*` | tiered_mix per leg | `adventure-delve-t3`, unique deed item |
| Mustermead | `adv-rehearsal-field` | `enc_mustermead` | 4 mixed waves, `surviveSec` 40 s | score-tier materials (no table) |

### `loot.json` keys to add (campaign adventure tables)

**Current data:** `loot.json` contains `adventure-hunt-t1`, `adventure-hunt-t2`, `adventure-escort-t2`, `adventure-weapons-bias`, `adventure-spell-risk`, `adventure-delve-t3` and `adventure-oath`. The tables `adventure-materials-t1`, `adventure-materials-t2` and `adventure-bandit` are not in the data; `heartwood_cutting`, `grave_plot_survey` and `quarry_run` pay `townMaterial` rewards instead. The duel quest grants the unique polearm `pit_laurel` instead of a table roll.

| Table id | Used by | Rarity bias |
|----------|---------|-------------|
| `adventure-hunt-t1` | mist, churchyard | magic-heavy |
| `adventure-hunt-t2` | later hunts | magic/rare |
| `adventure-escort-t2` | caravan, refugee | gold + rare |
| `adventure-materials-t1` | pine edge | materials + low gear |
| `adventure-materials-t2` | quarry | stone bundles + gear |
| `adventure-weapons-bias` | duel pit | weapons only |
| `adventure-spell-risk` | witching crypt | spell power gear |
| `adventure-delve-t3` | barrow, hive, cinderford | rare/epic |
| `adventure-oath` | first oath quest | small themed |
| `adventure-bandit` | bandit toll fight branch | quick magic |

Activity `rewards` in `day_activities.json` should prefer **`lootOnComplete`** on encounters or explicit `{ kind: "loot", tableId }` lines matching this table.

---

## Day planner UX and E2E

### Overlay behaviour

- **Open:** Gallows tap → `DayPlannerOverlay` (new) on paused Town (same input stack as Fortify / spell sort).  
- **Layout (portrait):** header (gold, night #, segment strip) → tabs → scroll list → pinned **Start night**.  
- **Tabs:** `Activities` | `Quests`. Unlocked `shopSession` rows appear as activity cards; there is no separate Shops tab.
- **Resume:** if `day.activeRun` set → top **banner** (“Continue your outing”) + **Resume** on matching activity card.  
- **Segment strip:** three pills `Morning` / `Afternoon` / `Evening`; filled = spent; underline = current.  
- **Activity card:** title, location line, segment + duration chips, reward archetype icons, **Commit** CTA.  
- **Route preview:** subtitle “2 stops: Salt Ell Road → Copper Ford”.  
- **Start night:** full-width; if `activeRun` set → confirm **warn** (“Resume after tonight’s watch”); do **not** block or auto-clear the run.

### `data-e2e` / test ids

Register on overlay root and controls (pattern matches `town-building-*`, gear panels):

| `data-e2e` | Element |
|------------|---------|
| `day-planner-overlay` | Root modal |
| `day-planner-close` | Dismiss (return to town) |
| `day-segment-morning` | Segment pill (also `afternoon`, `evening`) |
| `day-tab-activities` | Tab |
| `day-tab-quests` | Tab |
| `day-activity-{id}` | Card (e.g. `day-activity-mist_hunt`) |
| `day-activity-commit-{id}` | Commit button on card |
| `day-start-night` | Start night |
| `evening-board-turn-in` | Quest turn-in (P5) |

Town building (existing): `town-building-town_special_gallows_square` — opens planner instead of night in P1.

### E2E policy (planner-only night)

| Rule | Detail |
|------|--------|
| **Night entry** | Playwright specs assert the real UI: `town-building-town_special_gallows_square` → `day-planner-overlay` → `day-start-night` → Defense. |
| **No night skip** | Remove or avoid `beginDefenseNight` / legacy Gallows instant-night helpers in **campaign** e2e after G1. |
| **Dev-only hooks** | `installE2E` may expose read-only `api.dayPlannerState()` / `api.adventureState()` for asserts — **not** for skipping planner night start in CI specs. |

Optional dev helpers (local debugging only, not used in CI night specs):

| API | Purpose |
|-----|---------|
| `api.dayPlannerState()` | Assert segment / spent / activity list |
| `api.adventureState()` | Assert leg, objective counters |

### E2E specs (file names)

| Spec | Asserts |
|------|---------|
| `e2e/day-planner-start-night.spec.ts` | Tap Gallows → overlay → `day-start-night` → Defense |
| `e2e/adventure-mist-hunt.spec.ts` | Commit `mist_hunt` → **win** (loot) |
| `e2e/adventure-mist-hunt-flee.spec.ts` | **Flee** → segments spent, no activity bundle |
| `e2e/quest-courier-lost.spec.ts` | **Accept** side quest → hunt → evening turn-in → `quest_*` flag / shop |
| `e2e/refugee-column.spec.ts` | Commit `refugee_column` → two-leg route → `unlockArea` + ally; `debt_road_patrol` visible after |
| `e2e/adventure-combat.spec.ts` | Adventure spell, potion, bomb, and ability taps; contract ally spawn, fight, and Flee keeps the contract |
| `e2e/day-segment-exclusive.spec.ts` (planned; not in the repo) | Morning activity greys evening-only row |

### Menu perf

Planner list should stay within `menu-build-baseline.json` counters (target: ≤12 cards visible without paging at MVP). Prefer bitmap labels like shops; avoid per-card `Text` churn on segment change.

---

## Content ideas — things to do and things that can happen

Backlog for designers and implementers. Not a commitment to ship every row. Each row is a **full mapping**: `id`, **night window**, `kind`, start **segment**, duration, **map**, **rewards**. **`Nights`** column = inclusive `nightMin`–`nightMax` (`+` = no max). Notes mark **shipped** rows against current `day_activities.json`; unmarked rows are still designs (FU2).

### Morning-only (dawn, markets waking, scouts out)

| `id` | Nights | `kind` | Start | Dur | Excl | `mapSize` | `adventureMapId` | `rewards` (success) | Notes |
|------|--------|--------|-------|-----|------|-----------|------------------|---------------------|-------|
| `mist_hunt` | 4–10 | adventure | morning | 1 | yes | small | `adv-mist-grove` | `gold` (night×25); `loot`×1 `adventure-hunt-t1` | Shipped. Intro combat roam |
| `heartwood_cutting` | 3–14 | adventure | morning | 1 | yes | small | `adv-pine-edge` | `townMaterial` `heartwood`×3 | Shipped. Tapers when quarry opens |
| `refugee_column` | 5–15 | adventure | morning | 1 | yes | medium | `route_refugee_column` (West Debt → Shanty Culvert) | `allyContract` `militia-captain` 1n; `flag` `activity_refugees_admitted`; `unlockArea` `west_debt_road`; `unlockShop` `shop-caravan` | Shipped. Two maps + travel |
| `dawn_auction` | 8–18 | menu | morning | 1 | yes | none | — | `loot`×1 `adventure-hunt-t1` | Shipped. No combat; bid branches stay later |
| `well_blessing` | 2+ | menu | morning | 1 | yes | none | — | `nightBuff` `wall_repair_boost`; also `well_ward` when `well_blessing_both` is owned; grants `well_blessing_both` | Shipped. Staple; no `nightMax`; cooldown 2 nights |
| `scout_report` | 6+ | meta | morning | 0 | yes | none | — | `setsFlagOnComplete` `scout_intel` | Shipped; cooldown 1 night |
| `grave_plot_survey` | 8–18 | adventure | morning | 1 | yes | tiny | `adv-churchyard` | `townMaterial` `mortar`×1 | Shipped. After Yard online (~3+) |

### Afternoon-only (heat, trade roads, workers in the yard)

| `id` | Nights | `kind` | Start | Dur | Excl | `mapSize` | `adventureMapId` | `rewards` (success) | Notes |
|------|--------|--------|-------|-----|------|-----------|------------------|---------------------|-------|
| `caravan_escort` | 6–16 | adventure | afternoon | 2 | yes | medium | `route_caravan_escort` (Salt Ell → Copper Ford) | `gold` (night×40); `unlockShop` `shop-caravan` | Shipped. Two maps + travel |
| `quarry_run` | 5–16 | adventure | afternoon | 2 | yes | medium | `adv-quarry-pit` | `townMaterial` `stone`×5 | Shipped. Window reaches the churchyard quest so the fortify spine can finish |
| `bandit_toll` | 4–12 | menu | afternoon | 1 | yes | none | — | `loot`×1 `adventure-hunt-t1` | Shipped. Pay / fight / intimidate branches stay later |
| `debt_road_patrol` | 5–15 | menu | afternoon | 1 | yes | none | — | `gold` (night×20); `unlockShop` `shop-smuggler`; `permanentUpgrade` `trader_request_slot` | Shipped. Requires `west_debt_road`; opens after `refugee_column` |
| `plague_clinic_trial` | 7–20 | menu | afternoon | 1 | yes | none | — | `nightBuff` `well_ward` | Shipped. Buff pick stays later |
| `yard_rush` | 4–16 | town | afternoon | 1 | yes | none | — | `flag` `fortify_repair_discount_50` and `nightBuff` `wall_repair_boost` | Shipped. Tonight repair quote is 50% off; the flag clears when the night resolves |
| `duelling_pit` | 10–22 | adventure | afternoon | 1 | yes | tiny | `adv-pit-circle` | `loot`×1 `adventure-weapons-bias` | Shipped. Late mid / late band |
| `smugglers_crawl` | 12–22 | adventure | afternoon | 2 | yes | medium | `route_smuggler_crawl` (3 underworld legs) | `unlockShop` `shop-smuggler`; `loot`×1 `adventure-hunt-t2`; `allyContract` `snare-setter` 2n | Shipped |

### Evening-only (lamps lit, councils, last doors open)

| `id` | Nights | `kind` | Start | Dur | Excl | `mapSize` | `adventureMapId` | `rewards` (success) | Notes |
|------|--------|--------|-------|-----|------|-----------|------------------|---------------------|-------|
| `twilight_peddler` | 9+ | shopSession | evening | 1 | yes | none | — | Opens `shop-twilight` this segment | Shipped. Needs `shop-twilight` unlocked; cooldown 2 nights |
| `town_council` | 8–18 | menu | evening | 1 | yes | none | — | `gold` 25; `townMaterial` `mortar`×1 | Shipped. Civic boon; pick-one branches stay later |
| `memorial_rite` | 3+ | menu | evening | 1 | yes | none | — | `nightBuff` `morale_break`; `unlockShop` `shop-twilight` | Shipped evening activity; cooldown 2 nights |
| `witching_hour_delve` | 10–18 | adventure | evening | 1 | yes | small | `adv-witching-crypt` | `loot` `adventure-spell-risk`; `nightBuff` `spell_power` | Shipped. Spell-build window |
| `buy_request_deadline` | 6+ | meta | evening | 0 | no | none | — | `flag` `buy_request_deadline` | Shipped. Wants payouts are +15 points until the night resolves |
| `night_watch_briefing` | 8–20 | menu | evening | 0 | yes | none | — | `allySpawnLane` `north` | Shipped. Requires an active companion; lane choice stays later |
| `gallows_oath` | 5+ | menu | evening | 0 | no | none | — | `nightBuff` `wall_hp_cap_-5pct`; `gold` night×15 | Shipped. Loot-tier bonus stays later |

### Whole-day commitments (morning start only, `durationSegments: 3`)

| `id` | Nights | `kind` | Start | Dur | Excl | `mapSize` | `adventureMapId` | `rewards` (success) | Notes |
|------|--------|--------|-------|-----|------|-----------|------------------|---------------------|-------|
| `barrow_descent` | 12–20 | adventure | morning | 3 | no | large | `route_barrow_descent` (Kings’ Sleeve → Deep) | `loot`×2 `adventure-delve-t3`; `relic_slot`; `bag_row_5`; `fortify_cap_+1`; `shop-ruin-merchant` | Shipped. Boss on leg 2 |
| `burn_the_hive` | 14–22 | adventure | morning | 3 | no | large | `route_hive_burn` (Rim → Brood Hollow) | `townMaterial` `resin`×8; `flag` `activity_hive_burned` | Shipped. Torch / egg objectives |
| `lost_settlement` | 16–25 | adventure | morning | 3 | no | large | `route_cinderford` (Gate → Forum → Reliquary) | `unlockShop` `shop-ruin-merchant`; `permanentUpgrade` `trader_request_slot` | Shipped. Three travel beats |
| `siege_rehearsal` | 10–18 | adventure | morning | 3 | no | xlarge | `adv-rehearsal-field` | `stone`×4; `heartwood`×4; `nightBuff` `rehearsal_focus`; `allyContract` `squire` 2n | Shipped. Survive 40s; no wall lose condition |
| `pilgrimage_loop` | 8–16 | adventure | morning | 3 | no | large | `route_pilgrimage` (Waystone Heath → Sunken Chapel) | `gold` (night×30); `mortar`×2; `loot` `adventure-hunt-t2`; `talentPoint`; `allyContract` `chapel-medic` 2n | Shipped. Two combat legs |

### Reward profiles (scale by `save.night`)

Profiles group repeated bundles; activities may name a profile in `rewardsProfile`. Success resolves the matching night band. The table below is the designer reference.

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

After a **3-segment** activity, **evening** still stays unspent; only morning+afternoon are consumed by the activity start rules (`dayRules.test.ts`).

### Things that can happen **during** an adventure (events)

**Shipped:** all 14 adventure activities have at least one `adventure_random_events.json` row. Each run rolls once at ~25%. A hit labels the HUD and applies ambush, shrine, or cache effects. The table below remains the broader design catalog.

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
| `fortify_inspector` | 4+ | meta | any | 0 | none | `setsFlagOnComplete` `activity_fortify_inspected` | Shipped. Fortify hint shows tonight's repair quote until the night resolves |
| `talent_lecture` | 6–22 | town | afternoon | 1 | none | `talentPoint` 1, opens the talent panel | Shipped. **Commit** → talent panel; cooldown 2 nights |
| `evening_vigil` | 7–22 | menu | evening | 1 | none | `talentPoint` 1 | Shipped. Quiet evening reflection; cooldown 2 nights |
| `blacksmith_rush_order` | 8+ | town | morning | 1 | none | `flag` `blacksmith_masterwork_reroll` | Shipped. Blacksmith shows a free masterwork reroll until spent or the night resolves |
| `rumour_at_stall` | 5+ | meta | evening | 1 | none | `flag` `activity_smuggler_cache_unlocked` | Shipped; unlocks Smuggler's cache (shown locked until then) |
| `wall_mourning` | 2+ | menu | evening | 1 | none | `nightBuff` `morale_break` | Shipped. Requires `night_lost` |

### Pairing segments with tone

- **Morning:** preparation, gathering, information, contracts that start pipelines.
- **Afternoon:** travel, escort, economy, physical work (quarry, yard).
- **Evening:** shops that vanish at night, councils, oaths, buffs that apply to **imminent** defense.

### Anti-repetition (`cooldownNights`)

Per-activity optional **`cooldownNights`** in `day_activities.json` (see [Activities](#activities-catalog)). Anchor night is set on **Commit**; planner hides the card until enough **won-night** advances pass. **Abandon** with rollback clears the anchor for that activity. UI copy: “Available in **N** nights”.

Additional content knobs (post-v1): rumour flags rotating evening vendors; seasonal activity pools.

---

## Open follow-ups (not blocking P0)

Shipped and closed:

- **Evening after whole-day:** confirmed and tested (`dayRules.test.ts`): a whole-day activity consumes morning+afternoon, so an evening activity still fits.
- Map layouts: all 23 `adventure-maps.json` rows define `spawnZones`, `zonePositions`, `playerStart`, `props`, `ground`/`accent` colors, a WebP `artImage` scenic intro backdrop under `public/assets/adventure/` (shown on an auto-dismissing/tap-to-dismiss entry card), a shared themed top-down Wang `tileset` under `public/assets/adventure/tilesets/` (9 themes, trail rendered from layout data), and themed `propSprites` under `public/assets/adventure/props/` (12 map-object props placed at the exact obstacle hit areas). Each of the 23 maps has a distinct layout and per-map `size` in tiles, with curved `trails`; larger maps scroll under a follow camera. Theme patch tilesets and decorative map objects add ground variety and scatter without changing collision.
- Encounters: all six objective kinds are used; `enc_mustermead`, `enc_witching_crypt`, `enc_smuggler_jetty`, `enc_copper_ford` and `enc_barrow_deep` have non-empty groups and carried objectives.
- Pause menu: Adventure HUD **Pause** opens Resume, Settings and **Abandon outing** (two-step confirm, rollback via `abandonRun`).
- Music: Town, the day planner, Adventure and Defense each loop their own track through `src/audio/music.ts`. The player Settings panel, opened from Town or the adventure Pause menu, sets separate SFX and music volumes; the music level persists on the device.
- Contracts: WP22 is merged. Four companions (`militia-captain`, `chapel-medic`, `snare-setter`, `squire`) join later adventures and campaign nights. The Day Planner shows active contracts and nights left. Adventure allies use the shared A* nav grid and show nameplates with HP.
- Talent rewards: day rewards handle `talentPoint`; `talent_lecture`, `evening_vigil`, `pilgrimage_loop` and the lecture/waystone quests grant points.
- Adventure combat also uses the shared sight grid, so targeting, shots, and blasts respect stage props.

Follow-ups FU1–FU8 and the quest spines are implemented on this branch (see the work-status tracker). Remaining later work:

- Eventually: fail state beyond wasted time (durability, injury) — explicitly out of v1.
- Remaining design catalog rows that need new systems (branching menus, unique quest items) stay optional after the MVP town rows.

## Related docs

[ROADMAP.md](../ROADMAP.md) · [AGENTS.md](./AGENTS.md) · [ADVENTURE_WORK_STATUS.md](./ADVENTURE_WORK_STATUS.md) · [ITEMS.md](./ITEMS.md) · [DATA_FIELDS.md](./DATA_FIELDS.md) · [STRUCTURES.md](./STRUCTURES.md)

---

## Adventure map terrain, landmarks and transitions

Playable adventure maps are built from PixelLab 4×4 Wang tilesets (`public/assets/adventure/tilesets/`) and transparent `/map-objects` props and landmarks (`public/assets/adventure/props/`, `decor/`, `landmarks/`). The legacy painted backdrops (`artImage`) are stored as WebP and displayed only on the entry intro card.

- **Smooth organic terrain**: `adventureGroundSmooth.ts` and `adventureGroundField.ts` bake ground textures using a 4 px signed-distance field over Catmull-Rom trail splines plus 3-octave fBM ground patches, pixel-art Bayer dithered boundaries, rim shading, and subtle world-space anti-tiling tone variation.
- **Themed landmarks & prop variety**: Every map places 2–5 themed set-piece landmarks (`landmarks[]`, solid or walkable) alongside deterministically varied obstacle props (scaled hitboxes matching sprite scale, horizontal flips, tint jitter, and extra sprite variants) and clustered ground decor (3–7 items with radial scale falloff).
- **Varied map shapes & sizes**: `size: { cols, rows }` (8..96 tiles) spans compact single-screen rooms (e.g. Cinderford Reliquary `14×16`), long narrow runs (e.g. West Debt Road `72×12`, Blackwater Jetty `74×12`, Undercroft Slip `12×62`), twisting town streets carved by building blocks (Cinderford Gate/Forum, Market Undercellars), and large multi-screen battlefields (Mustermead `52×50`, Waystone Heath `50×52`) with camera follow.
- **Per-map actor scale**: Optional `actorScale` (0.25..1, default 1) on `adventure-maps.json` rows shrinks the hero, enemies, contract allies, projectiles, combat and spell FX, and name/HP plates relative to the terrain, which keeps its tile size. The same factor scales gameplay distances and speeds (movement, dash and blink, attack and spell ranges, AoE radii, body sizes, knockback, pathing clearances, projectile speeds), through the shared `worldUnit`/`worldDisplayPx` conversion while the adventure stage is live, so time-to-kill and travel time measured in actor sizes stay the same. Name plates never shrink below 0.6 so labels stay readable. Enemy HP bars use the same [status colours](./DAMAGE.md#enemy-hp-bars) as night defense. Enemy ranged engagement distances (sentry archers, lobbers, arrow rain, javelineers, structure casters and hybrid mode switches) scale by the same factor. The hero is blocked by props and landmarks; enemy contact never shoves the hero. Night defense always runs at 1. Open outdoor maps use 0.5, Saint Vey's Outer Yard uses 0.75, and tight interiors, the Back Pit arena, Cinderford streets and small rooms stay at 1.
- **Current target ring**: Adventure combat uses the same cyan ground ellipse and side chevrons as night defense to mark the hero's current automatic or focused target, in addition to the existing amber manual-focus marker. The ring and its offset from the enemy's centre scale with `actorScale`; each map stage destroys its ring when the map ends, including map transitions. See [Current target](../README.md#current-target).
- **Linked map transitions**: Maps may define named `entries` and walk-through `exits: [{ x, y, w, h, toMap, toEntry, label }]`. Stepping into a highlighted exit marker fades out and loads the linked map at its named entry point while preserving the hero's current and maximum HP (a hurt hero keeps the maximum, so potions still heal), encounter progress, kills, loot, and visited maps. Each enemy spawn belongs to the map it first appeared on: undefeated enemies stay on their own map and are restored there, with the HP they had when the hero left, when the hero returns, while defeated ones stay gone, so the objective remains completable (wired across Cinderford Gate ⇄ Forum ⇄ Reliquary, Market Undercellars ⇄ Undercroft Slip ⇄ Blackwater Jetty, and Kings' Sleeve ⇄ Barrow Deep).
- **Linked-map enemies-left counters**: While enemies remain undefeated on other linked maps, the top HUD objective line appends a compact summary (e.g. `Defeat all groups (0/2) · Gate 4 left`), and each walk-through exit marker pill shows the enemies on the map it leads to, plus `+N beyond` for enemies further along the chain (e.g. `↓ Cinderford Forum (2, +2 beyond)`), updated live as enemies spawn or fall. Linked maps not yet visited count the enemies their own encounter will spawn. Only maps reachable through exits from the current map are listed; a map without exits shows no linked summary. The objective line shrinks and, if still too long, ends with an ellipsis to stay within the HUD.
- **Linked-map encounters**: the first time the hero walks into a linked map, that map's own configured encounter starts once and merges into the run: its groups spawn on that map (their timers count from arrival), block the win until cleared, and its chests and markings become interactions on that map. Later visits restore those enemies with their saved HP instead of respawning them.
- **Objective interactions**: trigger, chest, marking and exit-zone buttons appear only on the map that owns them and only while the hero stands within 150 world units (scaled by `actorScale`) of the interaction's spot, marked on the map with an amber ring and label. Spots and labels come from the encounter's optional `interactionPoints` (map fractions, optional `label`); without a label, triggers ending in `Lit` read `Light …`, chests `Open …`, exit zones `Reach …`, and the rest `Use …`. The objective line appends the next step, e.g. `Light lantern posts to draw out the next group`.
- **Outcome card**: when an outing ends in Town-bound victory, defeat or Flee, a card (Victory with the haul and unlocks, Defeat, or Fled) shows over the adventure and returns to Town on tap or after 4.5 s. Route legs that continue show the travel card instead.
- **Contract allies**: on adventure map arrival each contract ally spawns beside or behind the hero, on a spot inside the map and clear of solid props, so its nameplate does not cover the hero.
- **Non-playable verge scenery**: Maps narrower or shorter than the `492×672` viewport (such as West Debt Road, Salt Ell Road, Blackwater Jetty, Undercroft Slip, Shanty Culvert, Barrow Deep, and Cinderford Reliquary) bake a shaded, non-playable verge around the playable strip from the map's Wang tileset plus themed props and decor (`adventureVergeMarginTiles`, `scatterVergeDecor`). Walkable physics and A* nav bounds remain unchanged.
- **Multi-screen navigation HUD**: Scrolling adventure maps (`world.w > 492 || world.h > 672`) render `AdventureNavigationHud`: a compact aspect-scaled top-right minimap (trail sketch, camera viewport box, exits, living enemies, hero) plus viewport-edge directional chevrons pointing to off-screen exits (gold) and clustered off-screen enemy groups (crimson with count badges), automatically nudged clear of the minimap.
