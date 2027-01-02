---
name: verify
description: "Run npm run verify (typecheck, lint, architecture/data gates, unit tests) on the lean install."
disable-model-invocation: true
---

# /verify — default agent quality gate

On a lean tree (`npm run setup -- --with-tsc-biome`):

```bash
npm run verify
```

`verify` runs: `typecheck`, `lint`, `check:arch`, `check:complexity`, `check:data`, `check:assets`, `check:artifacts`, `check:shared-state`, `check:coverage-ignores`, and `npm test` (**not** `test:coverage`).

**CI's merge gate** is `npm run test:coverage` plus knip on GitHub runners — not `npm run verify` alone. Before pushing `src/**` changes, also run:

```bash
npm run setup -- --with-tsc-biome --with-coverage   # once
npm run test:coverage
npm run check:coverage
```

Never run `npm run knip` in an agent session.