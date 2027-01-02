---
name: add-enemy
description: "Add a campaign enemy: enemies.json row, optional ai behavior, DATA_FIELDS.md, docs:sync."
disable-model-invocation: true
---

# /add-enemy — content + AI wiring

1. **Row** in `public/data/enemies.json` — per-enemy `combat` block (no separate `enemy-combat-defaults.json`). Schema: [docs/DATA_FIELDS.md](../../../docs/DATA_FIELDS.md).
2. **Behavior** — set `behavior` to an existing id in `public/data/enemy-ai.json` or add a module under `src/ai/behaviors/` when logic is new. Ranged kiters often reuse `behaviors/rangedKite.ts`.
3. **Waves** — reference the id in `public/data/waves.json` (see [docs/WAVES.md](../../../docs/WAVES.md)).
4. **Docs** — update DATA_FIELDS for new fields; run `/sync-docs` (`docs:sync` + `docs:check`).
5. **Tests** — Vitest with **inline fixtures**, not shipped JSON values (`.cursor/rules/vitest.mdc`).

Tier variants (`_t2`–`_t5`) follow existing naming patterns. Breach tuning: `breachDetourCells` on the row ([docs/STRUCTURES.md](../../../docs/STRUCTURES.md)).