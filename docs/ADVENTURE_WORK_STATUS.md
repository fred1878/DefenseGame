# Daytime / adventure work status (agent coordination)

**Living tracker** for [ADVENTURE.md](./ADVENTURE.md) work packages (WP), integration gates (G), and remaining follow-ups. Update this file in the **same PR branch** when you start or finish a WP or follow-up so other agents do not duplicate work.

**Base:** WP0–WP22 and gates G0–G4 are merged on `main` (including companions in PR #1051). Cut follow-up branches from fresh `origin/main`.

## Rules for agents

1. **Before coding:** Read this file. Pick a WP or follow-up that is `not_started`, whose **depends on** rows are all `done` (see ADVENTURE.md), and that no other row marks `in_progress`.
2. **Claim work:** Set that row to `in_progress`, set **Owner** to your branch name (e.g. `cursor/day-planner-wp4-42c2`) or Cloud Agent id, set **Updated** to ISO date (`YYYY-MM-DD`).
3. **While working:** Do not change another row from `in_progress` unless you are explicitly taking it over (leave a one-line note in **Notes**).
4. **When merged or abandoned:** Set `done` (merged to main via PR) or back to `not_started` (abandoned — say why in **Notes**). Clear **Owner** on `done` or `not_started`.
5. **Gates (strict):** Mark gate `done` only when **every** WP listed for that gate in ADVENTURE.md is merged **and** the gate **Proof** is green — no partial gate sign-off.
6. **Conflicts:** If two agents marked the same row `in_progress`, newer agent stops and coordinates in PR comments; reset the stale row.

Status values: `not_started` | `in_progress` | `done`

---

## Integration gates

| Gate | Status | Owner | Updated | Notes |
|------|--------|-------|---------|-------|
| G0 Foundation | done | | 2026-12-19 | WP0, WP1; `check:data` green; stubs parse at Boot |
| G1 Planner playable | done | | 2026-12-22 | WP2–WP5, WP18 done and merged; proof `e2e/day-planner-start-night.spec.ts` green on merged code (PR #969, CI green) |
| G2 First adventure | done | | 2026-12-22 | WP5–WP8, WP10, WP19 done and merged; proof `e2e/adventure-mist-hunt.spec.ts` green on merged code (PR #969, CI green) |
| G3 Routes + evening | done | | 2026-12-22 | WP9/11/12/21 done and merged; proof `e2e/refugee-column.spec.ts` + cap Vitest green on merged code (PR #969, CI green) |
| G4 Quest loop | done | | 2026-12-22 | WP13, WP14, WP15, WP20 done and merged; strict gate satisfied: PR #969 `e2e` green and branch merged to main. Knip `DAY_SEGMENTS` re-export and Adventure scene publish fixed on merged code |

---

## Work packages

| WP | Name | Status | Owner | Updated | Notes |
|----|------|--------|-------|---------|-------|
| WP0 | Data stubs | done | | 2026-12-19 | stub JSON files + ids from ADVENTURE.md; courier-only quest row |
| WP1 | DATA_FIELDS + check:data | done | | 2026-12-19 | stub file docs + cross-ref checks; `mist_hunt` row added to fix quest link |
| WP2 | Save + day pure rules | done | | 2026-12-22 | save v6 `day`, win resets / loss keeps, dayRules + dayRewards |
| WP3 | Gallows routing | done | | 2026-12-22 | `opensDayPlanner`; night 1 starts directly, calendar day opens planner |
| WP4 | DayPlanner UI shell | done | | 2026-12-22 | overlay, segment strip, tabs, Start night, close |
| WP5 | Activity list + commit | done | | 2026-12-22 | `day_activities.json` starter rows, commit + rewards |
| WP6 | adventureEndRules + rewards | done | | 2026-12-22 | `adventureEndRules`; loot reward lines + auto-sell |
| WP7 | AdventureScene kernel | done | | 2026-12-22 | `AdventureScene` bootstrap, map load, return to Town; `src/combat/` extract |
| WP8 | Encounter runner | done | | 2026-12-22 | v1 objective kinds + mist random; Adventure combat wired |
| WP9 | Route runner | done | | 2026-12-22 | route runner + travel card + `routeLeg`; refugee scene test |
| WP10 | Content mist + loot | done | | 2026-12-22 | mist grove content + hunt-t1 + random-event rows |
| WP11 | Content refugee route | done | | 2026-12-22 | refugee_column + unlockArea; `e2e/refugee-column.spec.ts` |
| WP12 | Evening tab + board | done | | 2026-12-22 | Quests tab, turn-in, `talent_lecture`, `memorial_rite` |
| WP13 | questRules | done | | 2026-12-22 | `questRules` pure rules, step requirements (`deliverItem`, `chooseMenu`, evening), adventure/night hooks, planner accept + evening turn-in wiring, data validator `itemId` check |
| WP14 | Night buffs in Defense | done | | 2026-12-22 | `applyNightBuffMods` handlers honor `stackRule` for repair discount, wall cap, spell power; Defense wiring, night start wall HP uses buffed cap, won-night duration tick |
| WP15 | Quest courier content | done | | 2026-12-22 | `quest_courier_lost` evening turn-in; `unlockShop` → persistent `shop-itinerant`; `dayShopRules` + quest flow tests |
| WP16 | Allies in Defense | done | | 2026-12-23 | `ContractAlly` + `DefenseContractAllies`, contract night tick; merged in PR #1005 |
| WP17 | Whole-day barrow | done | | 2026-12-23 | `barrow_descent` activity + route reward; merged in PR #1005 |
| WP18 | E2E day-planner-start-night | done | | 2026-12-22 | `e2e/day-planner-start-night.spec.ts` |
| WP19 | E2E adventure-mist-hunt | done | | 2026-12-22 | `e2e/adventure-mist-hunt.spec.ts` + shared adventure E2E helpers |
| WP20 | E2E quest-courier-lost | done | | 2026-12-22 | `e2e/quest-courier-lost.spec.ts` accept → mist_hunt → evening turn-in |
| WP21 | Material caps + spend UI | done | | 2026-12-22 | `materialCaps.test.ts`, wall upgrade heartwood, Fortify stone/mortar/resin; G3 Vitest proof |
| WP22 | Companions from adventures | done | | 2026-12-29 | Tank / healer / trapper contracts from adventures; later adventures and campaign nights spawn active contracts. Merged in PR #1051 |

---

## Follow-ups

These are the remaining daytime items after the core loop and WP22. They are not new gates. Claim one row at a time.

| ID | Name | Status | Owner | Updated | Notes |
|----|------|--------|-------|---------|-------|
| FU1 | Quest chains and story spines | not_started | | 2026-12-29 | `quests.json` ships three side quests. The short/long chains and meta-spines in ADVENTURE.md are still designs |
| FU2 | Unshipped town and menu activities | not_started | | 2026-12-29 | Design-only rows include `dawn_auction`, `bandit_toll`, `plague_clinic_trial`, `yard_rush`, `town_council`, `buy_request_deadline`, `night_watch_briefing`, `gallows_oath`, `fortify_inspector`, `blacksmith_rush_order`, `wall_mourning` |
| FU3 | Random-event gameplay | not_started | | 2026-12-29 | All 14 adventures have a 25% pool, but a hit currently only sets the HUD `Event:` label. Documented spawn, loot, and reward effects are not applied |
| FU4 | Reward-profile resolution | not_started | | 2026-12-29 | `day_reward_profiles.json` loads and validates. Success still grants the activity `rewards` array; night-band profile rows are unused at runtime |
| FU5 | Companion balance | not_started | | 2026-12-29 | Four contracts ship and join later adventures plus campaign nights. Remaining: role balance and any extra ally kits |
| FU6 | Planner reward detail | not_started | | 2026-12-29 | Cards show archetype chips and humanized map/route ids. Remaining: reward amounts, `locationLabel`, a haul summary on return, and the unused “Coming tomorrow” teaser |
| FU7 | Segment-exclusive E2E | not_started | | 2026-12-29 | `e2e/day-segment-exclusive.spec.ts` is still planned and not in the repo |
| FU8 | Economy sim adventurer | not_started | | 2026-12-29 | Day rewards, shops, materials, and companions are not yet a `sim:economy` strategy. Do not run the sim unless asked |
