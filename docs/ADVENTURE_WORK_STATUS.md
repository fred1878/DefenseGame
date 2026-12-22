# Daytime / adventure work status (agent coordination)

**Living tracker** for [ADVENTURE.md](./ADVENTURE.md) work packages (WP) and integration gates (G). Update this file in the **same PR branch** when you start or finish a WP so other agents do not duplicate work.

**Canonical adventure PR branch:** `freebuff/2814ff96a391e7541e2faac7` (PR #969 head; merges `cursor/wp15-wp19-adventure-1206` and `cursor/adventure-mode-1206`).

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
| G1 Planner playable | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | WP2–WP5, WP18 done on the branch; proof `e2e/day-planner-start-night.spec.ts` not green on merged code (branch unmerged) — strict gate keeps this in_progress |
| G2 First adventure | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | WP5–WP8, WP10, WP19 done on the branch; proof `e2e/adventure-mist-hunt.spec.ts` not green on merged code (branch unmerged) — strict gate keeps this in_progress |
| G3 Routes + evening | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | WP9/11/12/21 done; proof `e2e/refugee-column.spec.ts` + cap Vitest — mark `done` when CI green |
| G4 Quest loop | in_progress | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | WP13, WP14, WP15, WP20 done. Strict gate: keep in_progress until PR #969 `e2e` check is green and the branch is merged to main. `a16e6cee` was red: `verify` failed on knip (unused `DAY_SEGMENTS` re-export) and e2e failed because the Adventure scene never published `scene: "Adventure"`. Both fixed on the branch; PR still open |

---

## Work packages

| WP | Name | Status | Owner | Updated | Notes |
|----|------|--------|-------|---------|-------|
| WP0 | Data stubs | done | | 2026-12-19 | stub JSON files + ids from ADVENTURE.md; courier-only quest row |
| WP1 | DATA_FIELDS + check:data | done | | 2026-12-19 | stub file docs + cross-ref checks; `mist_hunt` row added to fix quest link |
| WP2 | Save + day pure rules | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | save v6 `day`, win resets / loss keeps, dayRules + dayRewards |
| WP3 | Gallows routing | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | `opensDayPlanner`; night 1 starts directly, calendar day opens planner |
| WP4 | DayPlanner UI shell | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | overlay, segment strip, tabs, Start night, close |
| WP5 | Activity list + commit | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | `day_activities.json` starter rows, commit + rewards |
| WP6 | adventureEndRules + rewards | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | `adventureEndRules`; loot reward lines + auto-sell |
| WP7 | AdventureScene kernel | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | `AdventureScene` bootstrap, map load, return to Town; `src/combat/` extract |
| WP8 | Encounter runner | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | v1 objective kinds + mist random; Adventure combat wired |
| WP9 | Route runner | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | route runner + travel card + `routeLeg`; refugee scene test |
| WP10 | Content mist + loot | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | mist grove content + hunt-t1 + random-event rows |
| WP11 | Content refugee route | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | refugee_column + unlockArea; `e2e/refugee-column.spec.ts` |
| WP12 | Evening tab + board | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | Quests tab, turn-in, `talent_lecture`, `memorial_rite` |
| WP13 | questRules | done | | 2026-12-22 | `questRules` pure rules, step requirements (`deliverItem`, `chooseMenu`, evening), adventure/night hooks, planner accept + evening turn-in wiring, data validator `itemId` check |
| WP14 | Night buffs in Defense | done | | 2026-12-22 | `applyNightBuffMods` handlers honor `stackRule` for repair discount, wall cap, spell power; Defense wiring, night start wall HP uses buffed cap, won-night duration tick |
| WP15 | Quest courier content | done | | 2026-12-22 | `quest_courier_lost` evening turn-in; `unlockShop` → persistent `shop-itinerant`; `dayShopRules` + quest flow tests |
| WP16 | Allies in Defense | not_started | | | post-MVP |
| WP17 | Whole-day barrow | not_started | | | stretch |
| WP18 | E2E day-planner-start-night | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | `e2e/day-planner-start-night.spec.ts` |
| WP19 | E2E adventure-mist-hunt | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | `e2e/adventure-mist-hunt.spec.ts` + shared adventure E2E helpers |
| WP20 | E2E quest-courier-lost | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | `e2e/quest-courier-lost.spec.ts` accept → mist_hunt → evening turn-in |
| WP21 | Material caps + spend UI | done | freebuff/2814ff96a391e7541e2faac7 | 2026-12-22 | `materialCaps.test.ts`, wall upgrade heartwood, Fortify stone/mortar/resin; G3 Vitest proof |