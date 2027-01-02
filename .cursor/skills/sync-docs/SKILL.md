---
name: sync-docs
description: "After public/data or catalog config edits, run docs:sync then docs:check."
disable-model-invocation: true
---

# /sync-docs — config-derived documentation

When `public/data/*.json` or other config that `docParity.test.ts` tracks changes:

```bash
npm run docs:sync
npm run docs:check
```

- `docs:sync` rewrites auto-generated rows (night rewards, README counts, structure price tables, talent headings, etc.) and prints what it touched. It does **not** delete talent sections removed from JSON — remove those by hand.
- `docs:check` runs all doc Vitest files (parity, links, DATA_FIELDS coverage claims).

If you add or rename boot-required JSON fields, update [docs/DATA_FIELDS.md](../../../docs/DATA_FIELDS.md) in the same PR (`dataFieldsDoc.test.ts`).