# Config Studio ↔ boot parity

Config Studio cannot import `src/**` in the browser bundle. Save-time rules live in
`public/validate.js`; **vocabulary tests** compare that file to boot normalizers so drift
is caught in CI (`npm test -- --project config-editor`).

## Automated checks

| Boot source | Editor mirror | Test file |
|-------------|---------------|-----------|
| `normalizeEnemyCombat.ts` (`ENEMY_COMBAT_KIT_KEY_LISTS`, on-hit kits, attack movement) | `validate.js` exports | `enemyCombatVocabulary.test.ts` |
| `normalizeStructures.ts` (root/breach/type/level keys) | `validate.js` exports | `structuresVocabulary.test.ts` |
| `abilityTemplate` / talent specs | `validate.js` `ABILITY_SPECS`, etc. | `talentVocabulary.test.ts` |
| Shipped `public/data/*.json` | `validate.js` per-file validators | `validate.test.ts`, `npm run check:data` |
| Write path / dirty state | `public/app.js` | `configEditor.test.ts` (jsdom) |

## Known intentional UI choices

- **Structure ladder “− Level”** stops at **1 rung** (matches boot). Shipped content uses longer ladders; the editor extrapolates hp/cost on “+ Level”. **L2+** rungs expose optional **`levels[].yardLevel`** (blank = global `tierByYardLevel`).
- **Yard cap/tier arrays** still require **≥ 3 rows** in validation (boot `yardLevels()`), separate from per-type ladder length.
- **`attackMovement`** is validated when present but edited as nested JSON fields only where the kit block already authors the object (no separate sub-UI yet).

## When boot changes

1. Update `public/validate.js` rules and exported vocabulary lists.
2. Extend or add a `*Vocabulary.test.ts` row in the table above.
3. If the Structures or Enemies **page** should expose new fields, update `public/app.js` and `configEditor.test.ts` when the write path changes.
4. Run `npm test -- --project config-editor` and `npm run check:data` before pushing.

## Manual parity pass (spot-check)

```bash
# Enemy kits and debuff kinds
rg 'export const ENEMY_' src/core/data/normalizeEnemyCombat.ts
rg 'ENEMY_COMBAT' tools/config-editor/public/validate.js

# Structures keys
rg 'STRUCTURES_.*_BOOT_KEYS' src/core/data/normalizeStructures.ts
rg 'STRUCTURES_' tools/config-editor/public/validate.js
```