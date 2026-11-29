# Structures, Fortify and the breach AI (Milestone J)

Between nights the player visits **Gravewright's Yard** (new Town building) and opens **Fortify**: a scrollable view of the real night field on its 64 px tile grid where they place palisades, traps and turrets. The layout **persists between nights** with wear and repair. At night the same structures fight alongside the hero, and enemies **break through** structures when walking around is too long or impossible.

Status: implemented phase by phase on `feat/daytime-build-mode` (see the commit list in the PR). This page is the design and data reference; keep it in sync with `public/data/structures.json`.

## Decisions (owner-confirmed)

- The layout persists between nights (wear on won nights only; a lost night keeps end-of-night damage, no refunds).
- The field **can be fully blocked**; there is no lane rule. Enemies breach instead.
- Per-enemy willingness to bash walls: `breachDetourCells` on every `enemies.json` row, global fallback `structures.json -> breach.defaultDetourCells`.
- Endless and Wave Planner are **debug modes**: they use the base layout (default) or a saved sandbox layout as a throw-away full-HP copy and never persist wear.
- Sandbox layouts have **everything unlocked** (all types and tiers) and there is **no copy-to-base**. Sandbox opens from Fortify, so the Yard must be level 1+.
- Yard costs 30 / 90 / 180 gold; unlocks at night 3.
- Art: Pixor library (CC0) recoloured to the field palette; see "Art pipeline".
- Milestone J moved ahead of G/H/I in `ROADMAP.md`.

## Phases (one commit each)

P0 docs and roadmap · P1 data + save + placement · P2 structures in the night world · P3 breach AI A (melee/siege) · P4 breach AI B (ranged, crowds, performance) · P5 Yard + Fortify v1 (palisade) · P6 HP, wear, repair, night end · P7 traps · P8 turrets · P9 upgrades and Yard levels · P10 layouts for Endless / Wave Planner · P11 balance + sim · P12 art pass and polish.

## Art pipeline

(Filled in by P12.)
