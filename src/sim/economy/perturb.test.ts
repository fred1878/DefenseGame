import { describe, expect, it } from "vitest";
import {
  setSpellCatalog,
  type SpellDefinition,
  type SpellId,
} from "../../content/spells";
import { createNewSave } from "../../core/save/GameState";
import {
  isControlSpell,
  withBar,
  withControlSwapped,
  withScaledArmour,
  withWallHp,
} from "./perturb";

function spell(id: SpellId): SpellDefinition {
  return {
    id,
    name: id,
    shortLabel: id,
    iconFile: `${id}.png`,
    mechanicType: "blast",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 4000,
    channelMs: 0,
    baseDamage: 20,
    blastRadiusWu: 60,
  };
}

const catalog: SpellDefinition[] = [
  { ...spell("fire_bolt"), cooldownMs: 0 },
  { ...spell("lightning_bolt"), cooldownMs: 3000 },
  { ...spell("chain_lightning"), cooldownMs: 8000 },
  { ...spell("arc_bomb"), cooldownMs: 9000 },
  {
    ...spell("frost_nova"),
    cooldownMs: 8000,
    baseDamage: 0,
    onHit: { rootMs: 2000 },
  },
  {
    ...spell("frost_armour"),
    mechanicType: "buff",
    baseDamage: 0,
    cooldownMs: 0,
    castableInDefense: false,
  },
  {
    ...spell("stun_blow"),
    baseDamage: 0,
    onHit: { stunMs: 1500 },
  },
  { ...spell("push_blast"), baseDamage: 0, knockbackWu: 40 },
];

describe("perturb", () => {
  it("scales the wall and keeps its starting share", () => {
    const save = { ...createNewSave(), townWallHp: 60, townWallHpMax: 120 };
    const bigger = withWallHp(save, 1.5);
    expect(bigger.townWallHpMax).toBe(180);
    expect(bigger.townWallHp).toBe(90);
    expect(withWallHp(save, 0.5).townWallHp).toBe(30);
    expect(withWallHp({ ...save, townWallHp: 0 }, 1.5).townWallHp).toBe(0);
    // A save without a wall has nothing to scale.
    expect(withWallHp({ ...save, townWallHpMax: 0 }, 2)).toEqual({
      ...save,
      townWallHpMax: 0,
    });
  });

  it("tells control spells from damage", () => {
    const stun = catalog.find((d) => d.id === "stun_blow")!;
    const root = catalog.find((d) => d.id === "frost_nova")!;
    const push = catalog.find((d) => d.id === "push_blast")!;
    expect(isControlSpell(stun)).toBe(true);
    expect(isControlSpell(root)).toBe(true);
    expect(isControlSpell(push)).toBe(true);
    expect(isControlSpell(spell("hit"))).toBe(false);
    // A single-target push is not crowd control.
    expect(
      isControlSpell({ ...spell("push"), knockbackWu: 40, blastRadiusWu: 0 }),
    ).toBe(false);
  });

  it("swaps control spells for the closest cooldown, through the pages", () => {
    setSpellCatalog(catalog);
    const save = createNewSave();
    const bar = withBar(save, ["frost_nova", "chain_lightning", "fire_bolt"]);
    const swapped = withControlSwapped(bar);
    // The root is swapped for a damage spell with a nearer cooldown (9 s) than
    // the other candidate's (3 s), and the damage spells stay put.
    expect(swapped.spellBar.slots).toEqual([
      "arc_bomb",
      "chain_lightning",
      "fire_bolt",
      ...Array(5).fill(""),
    ]);
    expect(swapped.spellBar.pages?.[0]?.slots).toEqual(swapped.spellBar.slots);
    // A bar with no control spell is left as it is.
    const damage = withBar(save, ["fire_bolt", "chain_lightning"]);
    expect(withControlSwapped(damage).spellBar.slots).toEqual([
      "fire_bolt",
      "chain_lightning",
      ...Array(6).fill(""),
    ]);
    // With no non-filler damage spell left, the control spell stays.
    setSpellCatalog([
      catalog.find((d) => d.id === "frost_nova")!,
      catalog.find((d) => d.id === "fire_bolt")!,
    ]);
    expect(
      withControlSwapped(withBar(save, ["frost_nova"])).spellBar.slots,
    ).toEqual(["frost_nova", ...Array(7).fill("")]);
  });

  it("scales every armour row and nothing else", () => {
    const items = {
      armour: { halfReductionAt: 60, maxReductionPct: 75 },
      bases: {
        cap: { modifiers: [{ stat: "armour", value: 10 }] },
        ring: { modifiers: [{ stat: "maxHp", value: 5 }] },
      },
      affixes: {
        sturdy: {
          effect: { stat: "armour" },
          tiers: [{ minItemLevel: 1, min: 2, max: 4 }],
        },
      },
      uniques: [
        {
          modifiers: [
            { stat: "armour", value: 7 },
            { stat: "spellPowerPct", value: 9 },
          ],
          effect: {
            stat: "armour",
            rider: { condition: "whileMoving", value: { min: 1, max: 3 } },
          },
        },
      ],
    };
    const scaled = withScaledArmour(items, 1.5) as typeof items;
    expect(scaled.bases.cap.modifiers[0]!.value).toBe(15);
    expect(scaled.bases.ring.modifiers[0]!.value).toBe(5);
    expect(scaled.affixes.sturdy.tiers[0]).toEqual({
      minItemLevel: 1,
      min: 3,
      max: 6,
    });
    expect(scaled.uniques[0]!.modifiers).toEqual([
      { stat: "armour", value: 10.5 },
      { stat: "spellPowerPct", value: 9 },
    ]);
    expect(scaled.uniques[0]!.effect).toEqual({
      stat: "armour",
      rider: { condition: "whileMoving", value: { min: 1.5, max: 4.5 } },
    });
    // The reduction curve is not armour, so it is left alone.
    expect(scaled.armour).toEqual(items.armour);
    expect(withScaledArmour([items], 2)).toHaveLength(1);
    expect(withScaledArmour(null, 2)).toBeNull();
  });
});
