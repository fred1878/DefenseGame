---
name: add-talent-node
description: "Add a talent node in talents.json with tree rules, flavour docs, and combat/gear wiring."
---

# add-talent-node — talent tree change

1. **Author** the node in `public/data/talents.json` — respect tree boundaries and shared stat vocabulary ([docs/TALENTS.md](../../../docs/TALENTS.md), [docs/TALENT_KITS.md](../../../docs/TALENT_KITS.md), [docs/TALENT_FLAVOUR.md](../../../docs/TALENT_FLAVOUR.md)).
2. **Implement** gameplay in the appropriate combat module (`gearRuntime`, talent combat maps, `DamageSystem`, etc.) — kit docs list which tree owns which mechanic.
3. **DATA_FIELDS** — document new JSON fields if boot-required.
4. **Docs** — run `docs:sync` for heading/table parity; manually remove obsolete tree sections if a tree is deleted (sync reports but does not delete prose).
5. **Tests** — Vitest with fixtures; avoid asserting live talent JSON numbers.

Talents affect save shape only through existing `SaveGame` fields unless you are also running **save-migration**.