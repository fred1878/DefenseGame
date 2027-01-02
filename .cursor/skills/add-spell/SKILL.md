---
name: add-spell
description: "Add a player spell: spells.json, spell_input.json, content id, combat/VFX wiring, tests."
disable-model-invocation: true
---

# /add-spell — spell pipeline

1. **Ids** — register in `src/content/spells.ts`; tuning in `public/data/spells.json` and input/cast rules in `public/data/spell_input.json`.
2. **Combat** — implement effects in `src/combat/rules/` (`SpellCastController`, `SpellEffects`) and wire defense UI (`SpellBar`, telegraphs) as needed.
3. **VFX/SFX** — asset keys under `src/content/assets.ts` and `public/assets/` (do not commit large binaries without pipeline docs).
4. **DATA_FIELDS** — document new JSON keys in [docs/DATA_FIELDS.md](../../../docs/DATA_FIELDS.md).
5. **Verify** — unit tests with fixtures; scene tests only when Phaser integration matters ([docs/TESTING.md](../../../docs/TESTING.md)).

Player cast FSM: idle → windup → active → recovery (damage in `active`). See combat rules in [docs/AGENTS.md](../../../docs/AGENTS.md) conventions.