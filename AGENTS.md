# Agent entrypoint

Read **[docs/AGENTS.md](./docs/AGENTS.md)** for architecture, data formats, and implementation order.

Release and CI: **[docs/CI_RELEASES.md](./docs/CI_RELEASES.md)**.

**Do not run `npm ci` or a full `npm install` in agent / low-resource sessions.** A full tree is ~691 MB of `node_modules` (and Playwright browsers add ~700 MB under `~/.cache/ms-playwright`) and often runs out of memory. Run **`npm run setup`** instead: it installs only the packages needed for the web game, Vitest, and `npm run perf`. Then `npm run dev`, `npm run test`, `npm run perf`, or `npm run build:app`. `npm run verify` (typecheck, Biome, knip-adjacent gates) and Playwright need a full install on a machine that can take it: `DEFENSEGAME_FULL_INSTALL=1 npm install`. GitHub Actions CI may still use `npm ci`.

**knip is CI-only.** Do not run `npm run knip` in agent sessions; the `verify` job in `.github/workflows/ci.yml` runs it. `npm run verify` does not include it.

**The economy sim is opt-in.** Nothing schedules it: the only workflow that runs it is the hand-dispatched `sim.yml`, and you should not run `npm run test:sim`, `npm run sim:economy`, `npm run sim:bands`, `npm run sim:fights` or `npm run sim:structures` unless the user explicitly asks for a sim run. Prefer `npm run sim:economy` only when a task is about balance tuning, and send big sweeps to `sim.yml` rather than an agent container.
