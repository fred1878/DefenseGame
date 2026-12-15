import type { TalentAbilities } from "./talentAbilities";
import type { TalentBuffIcon } from "./talentCombatHudTypes";

/**
 * The strip's art, defined once: the tiles and `warmIconsFor` push these same
 * objects, so the icon a tile draws and the icon baked at load cannot drift
 * apart.
 */

export const BUFF_ICON_ARMOUR: TalentBuffIcon = {
  sheet: "talent",
  name: "armadillo",
};
export const BUFF_ICON_GRIT: TalentBuffIcon = {
  sheet: "spell",
  key: "spell_icon_rend",
};
export const BUFF_ICON_HOLD_LINE: TalentBuffIcon = {
  sheet: "talent",
  name: "spears",
};
export const BUFF_ICON_STATIC_CHARGE: TalentBuffIcon = {
  sheet: "talent",
  name: "static",
};
export const BUFF_ICON_REBUKE: TalentBuffIcon = {
  sheet: "spell",
  key: "spell_icon_chain_lightning",
};
export const BUFF_ICON_WARD: TalentBuffIcon = {
  sheet: "talent",
  name: "templar-shield",
  tint: 0xf2c96b,
};
export const BUFF_ICON_HASTE: TalentBuffIcon = {
  sheet: "talent",
  name: "windy-stripes",
};
export const BUFF_ICON_SWORD: TalentBuffIcon = {
  sheet: "talent",
  name: "bloody-sword",
};
export const BUFF_ICON_COIN: TalentBuffIcon = {
  sheet: "talent",
  name: "coinflip",
  tint: 0xe8c46a,
};
export const BUFF_ICON_MASTERY: TalentBuffIcon = {
  sheet: "talent",
  name: "magic-swirl",
};
export const BUFF_ICON_QUICKENING: TalentBuffIcon = {
  sheet: "talent",
  name: "hourglass",
};
export const BUFF_ICON_RAMP: TalentBuffIcon = {
  sheet: "talent",
  name: "crossed-swords",
};

/** Icons the HUD may need this night — baked during load, not on first hit. */
export function warmIconsFor(abilities: TalentAbilities): TalentBuffIcon[] {
  const icons: TalentBuffIcon[] = [];
  if (abilities.armourStacks) icons.push(BUFF_ICON_ARMOUR);
  if (abilities.gritStacks) icons.push(BUFF_ICON_GRIT);
  if (abilities.holdTheLine) icons.push(BUFF_ICON_HOLD_LINE);
  if (abilities.thunderousRebuke) icons.push(BUFF_ICON_REBUKE);
  if (abilities.stillness) icons.push(BUFF_ICON_STATIC_CHARGE);
  if (abilities.rewind || abilities.refuseDeath || abilities.fateRoll) {
    icons.push(BUFF_ICON_WARD);
  }
  if (abilities.coin) icons.push(BUFF_ICON_COIN);
  if (abilities.meleeHaste) icons.push(BUFF_ICON_HASTE);
  if (abilities.critDamageOnMeleeKill) icons.push(BUFF_ICON_SWORD);
  return icons;
}
