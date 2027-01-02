---
name: save-migration
description: "Bump SAVE_VERSION with a migrations.ts step, save-vN fixture, and migrations.test.ts coverage."
---

# save-migration — SaveGame version bump

Save shapes: `src/core/save/saveTypes.ts` (`SaveGame`, `SAVE_VERSION`).

## Required steps

1. **Bump** `SAVE_VERSION` in `saveTypes.ts`.
2. **Add** a migration function in `src/core/save/migrations.ts` for version `SAVE_VERSION - 1 → SAVE_VERSION`.
3. **Fixture** — add `src/core/save/fixtures/save-v<N>.json` representing the previous schema.
4. **Test** — extend `migrations.test.ts`; it fails if any historical version lacks a step.

`migrateRawSave` must remain pure on input fixtures (tests assert old JSON untouched).

## Runtime

`saveRepository.parseStoredSave` validates stored saves through migrations. New fields need backward-compatible defaults in `createNewSave()` (`GameState.ts`) when they appear on `SaveGame` without a migration-only path.

Run `npm test` on migration files; full `test:coverage` when touching `src/**` before merge.