import type { SaveGame } from "../core/save/saveTypes";
import { getGearCatalog } from "../gear/gearCatalog";
import { applyGearLoadout, setTalentStackBuffs } from "../gear/gearRuntime";
import type { GearCatalog, StatBonus } from "../gear/gearTypes";
import { resolveArmourNight, type GearStats } from "../gear/itemStats";
import { getTalentCatalog } from "./talentCatalog";
import { setTalentAbilities, talentStackBuffDefs } from "./talentCombat";
import { talentBonus } from "./talentEffects";
import { talentAbilities } from "./talentAbilities";
import type { TalentCatalog } from "./talentTypes";

/** Learned talents of a save as a gear stat bonus. */
export function saveTalentBonus(
  save: Pick<SaveGame, "talents">,
  catalog: TalentCatalog = getTalentCatalog(),
): StatBonus {
  // e2e `setSave` may inject partial saves without a talents block.
  if (!save.talents) return { modifiers: [], procs: [] };
  return talentBonus(catalog, save.talents);
}

/** Apply equipped gear plus learned talents (combat stats, player tuning). */
export function applySaveLoadout(
  save: Pick<SaveGame, "gear" | "talents"> & Partial<Pick<SaveGame, "night">>,
  gearCatalog: GearCatalog = getGearCatalog(),
  talentCatalog: TalentCatalog = getTalentCatalog(),
  armourNight?: number,
): GearStats {
  // Talent behaviours (stacks, parry, low-health lifesteal) live beside the
  // stat bonus: the runtime reads them per hit.
  const learned = talentAbilities(
    talentCatalog,
    save.talents ?? { ranks: {}, earned: 0 },
  );
  setTalentAbilities(learned);
  // Flurry / momentum are stack buffs: hand them to the gear runtime, which
  // merges them with the item stacks of the same id.
  setTalentStackBuffs(talentStackBuffDefs(learned));
  const night = armourNight ?? resolveArmourNight(save.night ?? 1);
  return applyGearLoadout(
    save.gear,
    gearCatalog,
    saveTalentBonus(save, talentCatalog),
    night,
  );
}
