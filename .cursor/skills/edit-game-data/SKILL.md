---
name: edit-game-data
description: "Safely edit public/data JSON: normalization, DATA_FIELDS.md, docs:sync/check:data, fixture-based tests."
---

# edit-game-data — JSON content workflow

Gameplay numbers live in **`public/data/*.json`**, loaded at Boot via `DataStore` into `tuning()` — not in `src/config/` (layout only).

## Edit loop

1. Change the JSON file(s). Required fields must stay valid — Boot throws `ConfigLoadError` on missing keys.
2. If you add/rename boot-required fields, update **[docs/DATA_FIELDS.md](../../../docs/DATA_FIELDS.md)** in the same PR.
3. Run **`npm run check:data`** (part of `verify`) for reference and level drift validation.
4. Run **`npm run docs:sync`** then **`npm run docs:check`** when parity docs (nights, catalogs, structure tables, talent headings) might drift.
5. **Tests** must use inline fixtures, not assertions against shipped JSON values.

## Code touchpoints

| Change | Also check |
|--------|------------|
| Enemy row | `normalizeEnemy.ts`, `enemy-ai.json`, behaviors |
| Spell row | `spells.ts`, `spell_input.json`, combat rules |
| Building/shop | `buildings.json`, `shops.json`, town systems |
| Talents | `talents.json`, [docs/TALENTS.md](../../../docs/TALENTS.md) |

See `.cursor/rules/data-and-config.mdc` and [docs/AGENTS.md](../../../docs/AGENTS.md) conventions section.