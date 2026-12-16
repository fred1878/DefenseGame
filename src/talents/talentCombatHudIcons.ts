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
export const BUFF_ICON_MAGIC_SWIRL: TalentBuffIcon = {
  sheet: "talent",
  name: "magic-swirl",
};
export const BUFF_ICON_HOURGLASS: TalentBuffIcon = {
  sheet: "talent",
  name: "hourglass",
};
export const BUFF_ICON_RAMP: TalentBuffIcon = {
  sheet: "talent",
  name: "crossed-swords",
};
export const BUFF_ICON_LOADED_DECK: TalentBuffIcon = {
  sheet: "talent",
  name: "card-draw",
};
export const BUFF_ICON_COMBUSTION: TalentBuffIcon = {
  sheet: "talent",
  name: "fireball",
};
export const BUFF_ICON_WIDE_ARC: TalentBuffIcon = {
  sheet: "talent",
  name: "dervish-swords",
};
export const BUFF_ICON_FLURRY: TalentBuffIcon = {
  sheet: "talent",
  name: "sword-spin",
};
export const BUFF_ICON_CARD_SHARP: TalentBuffIcon = {
  sheet: "talent",
  name: "card-play",
};
export const BUFF_ICON_BONE_GUARD: TalentBuffIcon = {
  sheet: "talent",
  name: "skull-shield",
};
export const BUFF_ICON_BLOODTHIRST: TalentBuffIcon = {
  sheet: "talent",
  name: "blood",
};
export const BUFF_ICON_REQUIEM: TalentBuffIcon = {
  sheet: "talent",
  name: "candles",
};
export const BUFF_ICON_GRAVE_PACT: TalentBuffIcon = {
  sheet: "talent",
  name: "evil-hand",
};
export const BUFF_ICON_SANDS_OF_TIME: TalentBuffIcon = {
  sheet: "talent",
  name: "sands-of-time",
};
export const BUFF_ICON_TWENTY_FIRST: TalentBuffIcon = {
  sheet: "talent",
  name: "spade-skull",
};

/**
 * Icons the HUD may need this night — baked during load, not on first hit.
 * Shared stack buffs (flurry, momentum) warm through `gearStackBuffWarmIcons`.
 */
function warmBaseIcons(abilities: TalentAbilities): TalentBuffIcon[] {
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

function warmStackIcons(abilities: TalentAbilities): TalentBuffIcon[] {
  const icons: TalentBuffIcon[] = [];
  if (abilities.loadedDeck) icons.push(BUFF_ICON_LOADED_DECK);
  if (abilities.combustion) icons.push(BUFF_ICON_COMBUSTION);
  if (abilities.wideArc) icons.push(BUFF_ICON_WIDE_ARC);
  if (abilities.sureCrit) icons.push(BUFF_ICON_TWENTY_FIRST);
  if (abilities.movingSpeed) icons.push(BUFF_ICON_SANDS_OF_TIME);
  if (abilities.critHaste) icons.push(BUFF_ICON_CARD_SHARP);
  if (abilities.critMoveSpeed) icons.push(BUFF_ICON_HOURGLASS);
  if (abilities.spellCritDamagePerKillPct > 0) {
    icons.push(BUFF_ICON_MAGIC_SWIRL);
  }
  if (abilities.allyKillWeaponDamage) icons.push(BUFF_ICON_BONE_GUARD);
  if (abilities.bloodthirst) icons.push(BUFF_ICON_BLOODTHIRST);
  if (abilities.allySpellVamp) icons.push(BUFF_ICON_REQUIEM);
  if (abilities.gravePact) icons.push(BUFF_ICON_GRAVE_PACT);
  return icons;
}

export function warmIconsFor(abilities: TalentAbilities): TalentBuffIcon[] {
  return [...warmBaseIcons(abilities), ...warmStackIcons(abilities)];
}
