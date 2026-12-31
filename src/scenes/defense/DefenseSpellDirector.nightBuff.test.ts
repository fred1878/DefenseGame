import { describe, expect, it } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import { gearSpellDamageMult } from "../../gear/gearRuntime";
import { NEUTRAL_NIGHT_MODS } from "../../systems/applyNightBuffMods";
import {
  DefenseSpellDirector,
  type DefenseSpellDirectorHost,
} from "./DefenseSpellDirector";

const FIRE_BOLT: SpellDefinition = {
  id: "fire_bolt",
  name: "Fire Bolt",
  shortLabel: "Fire",
  damageType: "fire",
  mechanicType: "projectile",
  castableInDefense: true,
  implementationPhase: 1,
  cooldownMs: 0,
  channelMs: 0,
  iconFile: "fire_bolt.png",
};

describe("DefenseSpellDirector night buffs", () => {
  it("multiplies spell damage by the night buff modifier", () => {
    const host = {
      nightMods: { ...NEUTRAL_NIGHT_MODS, spellDamageMult: 1.15 },
    } as unknown as DefenseSpellDirectorHost;
    const director = new DefenseSpellDirector(host);
    expect(director.spellDamageMult(FIRE_BOLT)).toBeCloseTo(
      gearSpellDamageMult(FIRE_BOLT) * 1.15,
    );
  });

  it("uses the gear multiplier alone with no night mods", () => {
    const host = {} as unknown as DefenseSpellDirectorHost;
    const director = new DefenseSpellDirector(host);
    expect(director.spellDamageMult(FIRE_BOLT)).toBeCloseTo(
      gearSpellDamageMult(FIRE_BOLT),
    );
  });
});
