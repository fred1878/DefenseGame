---
name: setup
description: "Run the one allowed lean install for DefenseGame agents: npm run setup -- --with-tsc-biome (and optional --with-coverage)."
disable-model-invocation: true
---

# /setup — lean toolchain install

Run **exactly once** per workspace (safe to re-run):

```bash
npm run setup -- --with-tsc-biome
```

For the CI coverage gate locally, add coverage once:

```bash
npm run setup -- --with-tsc-biome --with-coverage
```

**Never run** `npm ci`, `npm install`, or `npm install --no-save typescript @biomejs/biome`. `CI=true` does not make those safe.

After setup you may use: `npm run dev`, `npm test`, `npm run perf`, `npm run build:app`, `npm run typecheck`, `npx biome check --error-on-warnings <files>`, and `npm run test:coverage` when coverage was installed.

Details: [.cursor/rules/install.mdc](../../rules/install.mdc) and [docs/AGENTS.md](../../../docs/AGENTS.md).