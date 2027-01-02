---
name: author-night
description: "Author or rebalance a defense night in waves.json; run docs:sync and consider sim:economy only if user asks."
disable-model-invocation: true
---

# /author-night — wave authoring

1. Edit **`public/data/waves.json`** — groups reference `enemyId` keys from `enemies.json`; counts, `hpMul`, and pacing shape difficulty ([docs/WAVES.md](../../../docs/WAVES.md)).
2. **Rewards** and night metadata must stay consistent with gameplay docs — run `npm run docs:sync` after edits (`docParity.test.ts` enforces README/ROADMAP/catalog counts).
3. **Defense maps** — if the night uses a non-default layout, check `public/data/defense-maps.json` and spawn paths in defense bootstrap code.
4. **Balance** — prefer `npm run sim:economy` only when the **user explicitly asks** for economy tuning ([docs/ECONOMY_SIM.md](../../../docs/ECONOMY_SIM.md)); large sweeps belong in hand-dispatched `sim.yml`, not agent containers.

Do not run `test:sim` or other `sim:*` scripts unless the user requested a sim run.