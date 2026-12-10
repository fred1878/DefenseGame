import { applyPlayerTuning } from "../../config/player";
import { setSpellCatalog, type SpellDefinition } from "../../content/spells";
import { normalizeItems } from "../../core/data/normalizeItems";
import { normalizePlayerConfig } from "../../core/data/normalizePlayer";
import { normalizeSpellCatalog } from "../../core/data/normalizeSpells";
import { setGearCatalog } from "../../gear/gearCatalog";
import type { GearCatalog } from "../../gear/gearTypes";
import { simFixtureRaw } from "./simFixtureRaw";

/**
 * The `public/data` rows a sim test reads, as raw file shapes: `player.json`,
 * the spells it casts and the items it wears.
 */
export type SimFixtureRaw = {
  player: unknown;
  items: unknown;
  spells: unknown;
};

export type SimFixture = {
  catalog: GearCatalog;
  spells: SpellDefinition[];
};

/**
 * Validate the fixture rows with the game's own normalizers and install them as
 * the active configs, the way `loadSimData` installs the shipped files. Only
 * the rows a test needs are loaded, so a balance change in `public/data` never
 * moves the test.
 */
export function loadSimFixture(
  raw: SimFixtureRaw = simFixtureRaw(),
): SimFixture {
  const catalog = normalizeItems(raw.items);
  const { endlessPanelDefaultConcurrent: _ui, ...tuning } =
    normalizePlayerConfig(
      raw.player as Parameters<typeof normalizePlayerConfig>[0],
    );
  const spells = normalizeSpellCatalog(
    raw.spells as Parameters<typeof normalizeSpellCatalog>[0],
  );
  setGearCatalog(catalog);
  applyPlayerTuning(tuning);
  setSpellCatalog(spells);
  return { catalog, spells };
}
