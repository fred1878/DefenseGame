import { afterEach, describe, expect, it } from "vitest";
import {
  applyDamage,
  enemyHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import { normalizeItems } from "../core/data/normalizeItems";
import {
  emptyAbilities,
  type TalentAbilities,
} from "../talents/talentAbilities";
import {
  resetTalentCombat,
  setTalentAbilities,
  setTalentPlayer,
  talentLiveArmour,
} from "../talents/talentCombat";
import { gearFixtureRaw } from "../test/gearFixture";
import {
  applyGearLoadout,
  gearArmourIsAllMail,
  gearMeleeDamageType,
  resetGearRuntime,
} from "./gearRuntime";
import { createEmptyGear } from "./saveGear";
import type { GearCatalog, ItemInstance, SaveGear } from "./gearTypes";

/**
 * The gear fixture ships one helm and no other armour slot, so the two
 * Survivor conditions (a full mail set, a slashing weapon) need bases of their
 * own. They are stacked onto the shared fixture rather than edited into it.
 */
const ARMOUR_SLOTS = ["helm", "chest", "hands", "legs", "boots"] as const;

function survivorsCatalog(): GearCatalog {
  const raw = gearFixtureRaw() as {
    bases: Record<string, Record<string, unknown>>;
    subtypes?: Record<string, Record<string, unknown>>;
  };
  // The fixture authors no subtypes, so every weapon would read as `impact`.
  // The shipped catalog types swords slashing and spears piercing; mirror that.
  raw.subtypes = {
    sword: { label: "Sword", family: "blade", damageType: "slashing" },
    spear: { label: "Spear", family: "polearm", damageType: "piercing" },
  };
  const armour = (type: string, subtype: string) => ({
    name: `${type} of the fixture`,
    type,
    subtype,
    minItemLevel: 1,
    price: 10,
    modifiers: [{ stat: "armour", value: 4 }],
  });
  raw.bases = {
    ...raw.bases,
    mail_helm: armour("helm", "mail"),
    mail_chest: armour("chest", "mail"),
    mail_hands: armour("hands", "mail"),
    mail_legs: armour("legs", "mail"),
    mail_boots: armour("boots", "mail"),
    leather_hands: armour("hands", "leather"),
    spear: {
      name: "Spear",
      type: "meleeWeapon",
      subtype: "spear",
      minItemLevel: 1,
      price: 20,
      melee: {
        style: "spear",
        damage: 18,
        windupMs: 100,
        activeMs: 100,
        recoveryMs: 200,
        rangeWu: 120,
        arcDeg: 60,
        knockbackWu: 100,
      },
    },
  };
  return normalizeItems(raw);
}

const catalog = survivorsCatalog();

function item(baseId: string, uid: number): ItemInstance & { uid: number } {
  return { uid, baseId, rarity: "common", itemLevel: 1, affixes: [] };
}

/** Five armour slots, all mail unless a slot is overridden. */
function armourSet(overrides: Partial<Record<string, string>> = {}): SaveGear {
  const gear = createEmptyGear();
  const equipped: Record<string, number> = {};
  ARMOUR_SLOTS.forEach((slot, i) => {
    const uid = i + 1;
    gear.items.push(item(overrides[slot] ?? `mail_${slot}`, uid));
    equipped[slot] = uid;
  });
  gear.equipped = equipped;
  gear.nextUid = ARMOUR_SLOTS.length + 1;
  return gear;
}

function withWeapon(gear: SaveGear, baseId: string): SaveGear {
  const uid = gear.nextUid;
  gear.items.push(item(baseId, uid));
  gear.equipped.meleeWeapon = uid;
  gear.nextUid = uid + 1;
  return gear;
}

function player(): Damageable {
  return { id: "player", hp: 100, maxHp: 100, alive: true, team: "player" };
}

function install(patch: Partial<TalentAbilities>): void {
  setTalentAbilities({ ...emptyAbilities(), ...patch });
}

afterEach(() => {
  resetTalentCombat();
  setTalentAbilities(emptyAbilities());
  resetGearRuntime();
});

describe("Shieldwall's all-mail condition", () => {
  it("reads a full set of mail from the five armour slots", () => {
    applyGearLoadout(armourSet(), catalog);
    expect(gearArmourIsAllMail()).toBe(true);
  });

  it("breaks on one non-mail piece or an empty slot", () => {
    applyGearLoadout(armourSet({ hands: "leather_hands" }), catalog);
    expect(gearArmourIsAllMail()).toBe(false);

    const holed = armourSet();
    delete holed.equipped.boots;
    applyGearLoadout(holed, catalog);
    expect(gearArmourIsAllMail()).toBe(false);

    applyGearLoadout(createEmptyGear(), catalog);
    expect(gearArmourIsAllMail()).toBe(false);
  });

  it("cuts ranged hits by 25% only while the set is mail", () => {
    install({ mailRangedGuard: { reductionPct: 25 } });

    const mailed = player();
    setTalentPlayer(mailed);
    applyGearLoadout(armourSet(), catalog);
    applyDamage(mailed, enemyHit(20, "impact", "weapon", "projectile"));
    expect(mailed.hp).toBe(85);

    // A melee swing carries an attacker id, so the guard never touches it.
    const swung = player();
    setTalentPlayer(swung);
    applyDamage(
      swung,
      enemyHit(20, "impact", "weapon", "melee", { attackerId: "e1" }),
    );
    expect(swung.hp).toBe(80);

    const leather = player();
    setTalentPlayer(leather);
    applyGearLoadout(armourSet({ chest: "cap" }), catalog);
    applyDamage(leather, enemyHit(20, "impact", "weapon", "projectile"));
    expect(leather.hp).toBe(80);
  });
});

describe("Bulwark Stance's slashing gate", () => {
  it("pays armour while the melee weapon slashes", () => {
    install({ slashingArmour: { armour: 7 } });
    applyGearLoadout(withWeapon(armourSet(), "blade"), catalog);
    expect(gearMeleeDamageType()).toBe("slashing");
    expect(talentLiveArmour()).toBe(7);
  });

  it("pays nothing for a piercing weapon", () => {
    install({ slashingArmour: { armour: 7 } });
    applyGearLoadout(withWeapon(armourSet(), "spear"), catalog);
    expect(gearMeleeDamageType()).toBe("piercing");
    expect(talentLiveArmour()).toBe(0);
  });

  it("pays nothing with no weapon equipped", () => {
    install({ slashingArmour: { armour: 7 } });
    applyGearLoadout(armourSet(), catalog);
    expect(talentLiveArmour()).toBe(0);
  });
});
