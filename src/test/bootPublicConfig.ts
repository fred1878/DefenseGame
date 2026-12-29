import { readFileSync } from "node:fs";
import { afterAll, vi } from "vitest";
import { stopMusic } from "../audio/music";
import { setMusicVolumePercent } from "../audio/musicVolume";
import { resetShadowformRuntimeMults } from "../combat/rules/shadowformRuntime";
import { resetFrostArmorRuntime } from "../combat/rules/frostArmorRuntime";
import { setVertexSnapScale } from "../core/render/phaser3PixelParity";
import { resetGearRuntime } from "../gear/gearRuntime";
import { resetCombatTally } from "../e2e/combatTally";
import { resetEnemyTally } from "../e2e/enemyTally";
import { setGearCatalog } from "../gear/gearCatalog";
import { setLootConfig } from "../gear/loot";
import { setConsumablesConfig } from "../gear/consumables";
import { setShopsConfig } from "../gear/shops";
import { setStructuresConfig } from "../structures/structuresConfig";
import { normalizeStructures } from "../core/data/normalizeStructures";
import { setDayActivitiesConfig } from "../content/dayActivitiesConfig";
import { setQuestsConfig } from "../content/questsConfig";
import { normalizeQuests } from "../core/data/normalizeQuests";
import { setDayRewardProfilesConfig } from "../content/dayRewardProfilesConfig";
import { normalizeDayRewardProfiles } from "../core/data/normalizeDayRewardProfiles";
import { setNightBuffsConfig } from "../content/nightBuffsConfig";
import { setPermanentsConfig } from "../content/permanentsConfig";
import { setDayShopsConfig } from "../content/dayShopsConfig";
import { normalizeDayShops } from "../core/data/normalizeDayShops";
import { normalizeNightBuffs } from "../core/data/normalizeNightBuffs";
import { normalizePermanents } from "../core/data/normalizePermanents";
import { normalizeDayActivities } from "../core/data/normalizeDayActivities";
import { normalizeWallDefenses } from "../core/data/normalizeWallDefenses";
import { setWallDefensesConfig } from "../wallDefenses/wallDefensesConfig";
import { setTalentCatalog } from "../talents/talentCatalog";
import { resetTalentCombat } from "../talents/talentCombat";
import { emptyAbilities } from "../talents/talentAbilities";
import {
  noteCombatClock,
  setCombatAbilities,
} from "../talents/talentCombatState";
import { setE2EStorageIsolation } from "../core/save/storageKeys";
import { resetNetworkDebugForTests } from "../debug/networkDebug";
import { resetErrorPanelForTests } from "../debug/errorPanel";
import { resetBootScreenForTests } from "../core/loading/bootScreen";
import { resetSaveRecoveryForTests } from "../core/save/saveRecovery";
import { forgetTabChoices } from "../ui/gearPanel/gearPanelState";
import { normalizeItems } from "../core/data/normalizeItems";
import { normalizeLoot } from "../core/data/normalizeLoot";
import { normalizeConsumables } from "../core/data/normalizeConsumables";
import { normalizeShops } from "../core/data/normalizeShops";
import { normalizeTalents } from "../core/data/normalizeTalents";
import path from "node:path";
import { applyDefenseMaps } from "../core/data/applyDefenseMaps";
import { applyEnemyAi } from "../config/enemy";
import { applyGameplay } from "../config/gameplay";
import { applyDamageNumbers } from "../config/damageNumbers";
import { normalizeDamageNumbers } from "../core/data/normalizeDamageNumbers";
import { normalizeGameplay } from "../core/data/normalizeGameplay";
import { applyHitFlashConfig } from "../config/hitFlash";
import { applySpellInputTuning } from "../config/spellInput";
import { applyPlayerTuning } from "../config/player";
import {
  applyEnemyBodyRadii,
  applyEntityPhysics,
} from "../entities/entityPhysics";
import {
  normalizeEnemyRow,
  type EnemyDefInput,
} from "../core/data/normalizeEnemy";
import { normalizeEnemyAi } from "../core/data/normalizeEnemyAi";
import { normalizeEntityPhysics } from "../core/data/normalizeEntityPhysics";
import { normalizeHitFlash } from "../core/data/normalizeHitFlash";
import { deriveGroundTapAutoCastSpellIds } from "../content/spellGroundTapCast";
import type { SpellDefinition } from "../content/spells";
import { setSpellCatalog } from "../content/spells";
import { normalizeSpellCatalog } from "../core/data/normalizeSpells";
import { normalizeSpellInput } from "../core/data/normalizeSpellInput";
import { normalizePlayerConfig } from "../core/data/normalizePlayer";
import { assertNoSharedGlobals } from "./sharedStateGuard";
const dataDir = path.join(process.cwd(), "public/data");

function readPublicJson<T>(name: string): T {
  return JSON.parse(readFileSync(path.join(dataDir, name), "utf8")) as T;
}

/** Mirror BootScene config apply using shipped `public/data/*.json`. */
export function bootPublicConfigFixtures(): void {
  applyGameplay(normalizeGameplay(readPublicJson("gameplay.json")));
  applyDamageNumbers(
    normalizeDamageNumbers(readPublicJson("damage-numbers.json")),
  );
  applyDefenseMaps(readPublicJson("defense-maps.json"));
  const enemiesRaw =
    readPublicJson<Record<string, EnemyDefInput>>("enemies.json");
  const enemies = Object.fromEntries(
    Object.entries(enemiesRaw).map(([id, row]) => [
      id,
      normalizeEnemyRow(id, row),
    ]),
  );
  applyEnemyBodyRadii(enemies);
  applyEntityPhysics(
    normalizeEntityPhysics(readPublicJson("entity-physics.json")),
  );
  applyEnemyAi(normalizeEnemyAi(readPublicJson("enemy-ai.json")));
  const { endlessPanelDefaultConcurrent: _ui, ...tuning } =
    normalizePlayerConfig(readPublicJson("player.json"));
  // Crit rolls are random; suites that assert exact damage opt back in by
  // applying tuning with a crit chance (see the DamageSystem crit tests).
  applyPlayerTuning({ ...tuning, critChancePct: 0 });
  applyHitFlashConfig(normalizeHitFlash(readPublicJson("hit-flash.json")));
  const spells = normalizeSpellCatalog(
    readPublicJson<{ spells: SpellDefinition[] }>("spells.json"),
  );
  setSpellCatalog(spells);
  const spellInputTuning = normalizeSpellInput(
    readPublicJson("spell_input.json"),
  );
  applySpellInputTuning({
    ...spellInputTuning,
    groundTapAutoCastSpellIds: deriveGroundTapAutoCastSpellIds(spells),
  });
}

/**
 * Runs before every test file. Most files share workers (`isolate: false` in
 * vitest.config.ts), so reset the module-level runtime state a previous file
 * may have left behind, then re-apply the shipped config.
 */
function resetSharedModuleState(): void {
  resetGearRuntime();
  resetShadowformRuntimeMults();
  resetFrostArmorRuntime();
  resetCombatTally();
  resetEnemyTally();
  resetNetworkDebugForTests();
  resetErrorPanelForTests();
  resetBootScreenForTests();
  resetSaveRecoveryForTests();
  stopMusic();
  setMusicVolumePercent(100);
  setVertexSnapScale(1);
  setE2EStorageIsolation(() => false);
  // A panel writes the chip and sort its tab was left on; the next file must
  // not inherit them.
  forgetTabChoices();
  // Catalogs a test may have swapped; the game itself sets these at Boot.
  setGearCatalog(normalizeItems(readPublicJson("items.json")));
  setLootConfig(normalizeLoot(readPublicJson("loot.json")));
  setConsumablesConfig(
    normalizeConsumables(readPublicJson("consumables.json")),
  );
  setShopsConfig(normalizeShops(readPublicJson("shops.json")));
  setStructuresConfig(normalizeStructures(readPublicJson("structures.json")));
  setDayActivitiesConfig(
    normalizeDayActivities(readPublicJson("day_activities.json")),
  );
  setQuestsConfig(normalizeQuests(readPublicJson("quests.json")));
  setDayRewardProfilesConfig(
    normalizeDayRewardProfiles(readPublicJson("day_reward_profiles.json")),
  );
  setNightBuffsConfig(normalizeNightBuffs(readPublicJson("night_buffs.json")));
  setPermanentsConfig(normalizePermanents(readPublicJson("permanents.json")));
  setDayShopsConfig(normalizeDayShops(readPublicJson("day_shops.json")));
  setWallDefensesConfig(
    normalizeWallDefenses(readPublicJson("wall_defenses.json")),
  );
  setTalentCatalog(normalizeTalents(readPublicJson("talents.json")));
  // Talent runtimes (crit, defence, movement, spells, winds, armour, coin,
  // HUD callouts) start each file at night start.
  resetTalentCombat();
  // The last night's learned abilities and clock outlive their file: a buff
  // duration read from them made a spell test order-dependent.
  setCombatAbilities(emptyAbilities());
  noteCombatClock(0);
}

/** Drop timers, spies and stubs a previous file may have left behind. */
function resetVitestState(): void {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
}

resetVitestState();
assertNoSharedGlobals();
resetSharedModuleState();
bootPublicConfigFixtures();
afterAll(() => {
  resetVitestState();
});
