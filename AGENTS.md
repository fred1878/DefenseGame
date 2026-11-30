# Agent entrypoint

Read **[docs/AGENTS.md](./docs/AGENTS.md)** for architecture, data formats, and implementation order.

Release and CI: **[docs/CI_RELEASES.md](./docs/CI_RELEASES.md)**.

**knip is CI-only.** Do not run `npm run knip` in agent sessions; the `verify` job in `.github/workflows/ci.yml` runs it. `npm run verify` does not include it.

**The economy sim is opt-in.** No workflow runs it and neither should you: do not run `npm run test:sim`, `npm run sim:economy`, `npm run sim:bands`, `npm run sim:fights` or `npm run sim:structures` unless the user explicitly asks for a sim run. Prefer `npm run sim:economy` only when a task is about balance tuning.