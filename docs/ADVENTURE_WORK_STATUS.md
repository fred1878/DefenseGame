# Daytime / adventure work status (agent coordination)

**Living tracker** for [ADVENTURE.md](./ADVENTURE.md) work packages (WP) and integration gates (G). Update this file in the **same PR branch** when you start or finish a WP so other agents do not duplicate work.

## Rules for agents

1. **Before coding:** Read this file. Pick a WP that is `not_started`, whose **depends on** rows are all `done` (see ADVENTURE.md), and that no other row marks `in_progress`.
2. **Claim work:** Set that WP to `in_progress`, set **Owner** to your branch name (e.g. `cursor/day-planner-wp4-42c2`) or Cloud Agent id, set **Updated** to ISO date (`YYYY-MM-DD`).
3. **While working:** Do not change another WP's row from `in_progress` unless you are explicitly taking it over (leave a one-line note in **Notes**).
4. **When merged or abandoned:** Set `done` (merged to main via PR) or back to `not_started` (abandoned — say why in **Notes**). Clear **Owner** on `done` or `not_started`.
5. **Gates (strict):** Mark gate `done` only when **every** WP listed for that gate in ADVENTURE.md is merged **and** the gate **Proof** is green — no partial gate sign-off.
6. **Conflicts:** If two agents marked the same WP `in_progress`, newer agent stops and coordinates in PR comments; reset the stale row.

Status values: `not_started` | `in_progress` | `done`

---

## Integration gates

| Gate | Status | Owner | Updated | Notes |
|------|--------|-------|---------|-------|
| G0 Foundation | done | | 2026-12-19 | WP0, WP1; `check:data` green; stubs parse at Boot |
| G1 Planner playable | not_started | | | WP2–WP5, WP18 |
| G2 First adventure | not_started | | | WP5, WP6–WP8, WP10, WP19 |
| G3 Routes + evening | not_started | | | WP9, WP11, WP12, WP21 |
| G4 Quest loop | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | WP13, WP14, WP15, WP20 done. Strict gate: keep in_progress until PR #969 `e2e` check is green and the branch is merged to main. `a16e6cee` was red: `verify` failed on knip (unused `DAY_SEGMENTS` re-export) and e2e failed because the Adventure scene never published `scene: "Adventure"`. Both fixed, PR still open |

---

## Work packages

| WP | Name | Status | Owner | Updated | Notes |
|----|------|--------|-------|---------|-------|
| WP0 | Data stubs | done | | 2026-12-19 | stub JSON files + ids from ADVENTURE.md; courier-only quest row |
| WP1 | DATA_FIELDS + check:data | done | | 2026-12-19 | stub file docs + cross-ref checks; `mist_hunt` row added to fix quest link |
| WP2 | Save + day pure rules | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-19 | save v6 `day`, win resets / loss keeps, dayRules + dayRewards |
| WP3 | Gallows routing | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-19 | `opensDayPlanner`; night 1 starts directly, calendar day opens planner |
| WP4 | DayPlanner UI shell | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-19 | overlay, segment strip, tabs, Start night, close |
| WP5 | Activity list + commit | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-19 | `day_activities.json` starter rows, commit + rewards |
| WP6 | adventureEndRules + rewards | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-20 | `adventureEndRules`; loot reward lines + auto-sell |
| WP7 | AdventureScene kernel | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-20 | `AdventureScene` bootstrap, map load, return to Town; `src/combat/` extract started |
| WP8 | Encounter runner | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-20 | runner + controller for all objective kinds and mist random; enemyCombatModules + enemySplit moved to combat; AdventureScene real Player/Enemy combat, interactions, loot, win/fail wired |
| WP9 | Route runner | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-21 | route runner + travel card + `activeRun.routeLeg` handoff; AdventureScene restarts next map leg |
| WP10 | Content mist + loot | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-21 | content complete: `adv-mist-grove`, `enc_mist_grove`, `mist_hunt`, `adventure-hunt-t1`, mist random-event rows; second mist group uses `north_thicket` |
| WP11 | Content refugee route | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-21 | content complete: refugee maps, route, encounters + `adventure-escort-t2`, `refugee_column`; ally contract handler, `requiresAreaId` planner filter, `debt_road_patrol` follow-up card, and refugee route scene test |
| WP12 | Evening tab + board | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-21 | Quests tab + evening board UI (Turn in shows when a handler is wired), `talent_lecture` town row (opens talent panel), `memorial_rite` evening row |
| WP13 | questRules | done | | 2026-12-22 | `questRules` pure rules, step requirements (`deliverItem`, `chooseMenu`, evening), adventure/night hooks, planner accept + evening turn-in wiring, data validator `itemId` check |
| WP14 | Night buffs in Defense | done | | 2026-12-22 | `applyNightBuffMods` handlers honor `stackRule` for repair discount, wall cap, spell power; Defense wiring, night start wall HP uses buffed cap, won-night duration tick |
| WP15 | Quest courier content | done | | 2026-12-22 | `quest_courier_lost` evening turn-in; `unlockShop` → persistent `shop-itinerant`; `dayShopRules` + quest flow tests |
| WP16 | Allies in Defense | not_started | | | post-MVP |
| WP17 | Whole-day barrow | not_started | | | stretch |
| WP18 | E2E day-planner-start-night | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-19 | helper startDefense retarget + spec |
| WP19 | E2E adventure-mist-hunt | done | cursor/wp15-wp19-adventure-1206 | 2026-12-22 | `e2e/adventure-mist-hunt.spec.ts`; Adventure E2E tap targets + god mode |
| WP20 | E2E quest-courier-lost | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | `e2e/quest-courier-lost.spec.ts` accept → mist_hunt → evening turn-in |
| WP21 | Material caps + spend UI | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | canonical save.caps, material spend helpers, Beacon heartwood / Fortify stone, mortar and resin spend UI (resin: trap charge refills -25%); wall cost above table |