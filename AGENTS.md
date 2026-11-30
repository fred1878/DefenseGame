# Agent entrypoint

## Install: run exactly this, once

```bash
npm run setup -- --with-tsc-biome
```

**Never run** `npm ci`, `npm install`, or `npm install --no-save typescript @biomejs/biome` (or any `npm install` after setup). The command above already installs TypeScript (locked 5.9.3) and Biome (2.6.9). `CI=true` does not make those safe.

Then: `npm run dev`, `npm test`, `npm run perf`, `npm run build:app`, `npx tsc -b --noEmit` (missing Phaser typings on the lean tree are expected), `npx biome check --error-on-warnings <files>`. Details: [.cursor/rules/install.mdc](./.cursor/rules/install.mdc).

Read **[docs/AGENTS.md](./docs/AGENTS.md)** for architecture, data formats, and implementation order.

Release and CI: **[docs/CI_RELEASES.md](./docs/CI_RELEASES.md)**.

**knip is CI-only.** Do not run `npm run knip` in agent sessions; the `verify` job in `.github/workflows/ci.yml` runs it. `npm run verify` does not include it.

**The economy sim is opt-in.** Nothing schedules it: the only workflow that runs it is the hand-dispatched `sim.yml`, and you should not run `npm run test:sim`, `npm run sim:economy`, `npm run sim:bands`, `npm run sim:fights` or `npm run sim:structures` unless the user explicitly asks for a sim run. Prefer `npm run sim:economy` only when a task is about balance tuning, and send big sweeps to `sim.yml` rather than an agent container.
