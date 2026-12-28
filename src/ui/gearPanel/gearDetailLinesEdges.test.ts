import { describe, expect, it } from "vitest";
import type {
  AffixDef,
  GearCatalog,
  ItemTraitDef,
  RolledAffix,
} from "../../gear/gearTypes";
import type { ResolvedItem } from "../../gear/itemStats";
import { gearFixture } from "../../test/gearFixture";
import { DG_THEME } from "../theme/dgTheme";
import {
  itemRolledLines,
  traitDetailLines,
  traitDetailPresentation,
  traitModifierStart,
} from "./gearDetailLines";

const base = gearFixture();

/** A one-tier affix def, so a roll has a band and a colour. */
function def(
  id: string,
  effect: AffixDef["effect"],
  tiers: AffixDef["tiers"] = [{ minItemLevel: 1, min: 1, max: 10 }],
): AffixDef {
  return {
    id,
    label: id,
    position: "prefix",
    types: ["meleeWeapon"],
    weight: 1,
    pool: "stat",
    trigger: "hit",
    tiers,
    effect,
  };
}

function catalogWith(...defs: AffixDef[]): GearCatalog {
  const affixes = { ...base.affixes };
  for (const d of defs) affixes[d.id] = d;
  return { ...base, affixes };
}

function rolled(affixes: RolledAffix[], itemLevel = 5): ResolvedItem {
  return { item: { itemLevel }, affixes } as unknown as ResolvedItem;
}

/** The lines one rolled affix produces, at item level 5 unless told otherwise. */
function lines(
  effect: AffixDef["effect"],
  options: { tiers?: AffixDef["tiers"]; itemLevel?: number } = {},
) {
  const catalog = catalogWith(def("edge", effect, options.tiers));
  return itemRolledLines(
    catalog,
    rolled([{ id: "edge", value: 5 }], options.itemLevel),
  );
}

describe("gearDetailLines, icon fallbacks", () => {
  it("keeps an element the panel has no icon for on a star", () => {
    const [line] = lines({ stat: "elementDamagePct", element: "arcane" });
    expect(line).toMatchObject({
      icon: "star",
      iconColor: DG_THEME.textPrimary,
    });
  });

  it("falls back to a star for a stat with no icon", () => {
    const [line] = lines({ stat: "maxHpPct" });
    expect(line?.icon).toBe("star");
  });

  it("tints a cooldown affix arcane", () => {
    const [line] = lines({ stat: "spellCooldownPct", schools: ["fire"] });
    expect(line?.iconColor).toBe(DG_THEME.schoolArcane);
  });

  it("draws a dot proc in the fallback flame when its type has no icon", () => {
    const [line] = lines({
      proc: "dot",
      damageType: "arcane",
      chancePct: 10,
      ms: 3000,
    });
    expect(line).toMatchObject({
      icon: "flame",
      iconColor: DG_THEME.textPrimary,
    });
  });

  it("draws a conversion to an element with no icon as a star", () => {
    const [line] = lines({ split: "convert", from: "physical", to: "arcane" });
    expect(line?.icon).toBe("star");
  });
});

describe("gearDetailLines, extra effect rows", () => {
  it("adds a rider row under its stat", () => {
    const rows = lines({
      stat: "armour",
      rider: { condition: "whileBelowHpPct", value: 5 },
    });
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ icon: "star", tag: "edge" });
  });

  it("adds a ramp row under its stat", () => {
    const rows = lines({
      stat: "armour",
      ramp: {
        source: "consecutiveHit",
        perStack: 1,
        maxStacks: 5,
        decayMs: 3000,
      },
    });
    expect(rows).toHaveLength(2);
    expect(rows[1]?.icon).toBe("star");
  });

  it("adds a mechanic row on its own", () => {
    const rows = lines({ mechanic: { kind: "thorns" } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tag).toBe("edge");
  });
});

describe("gearDetailLines, rolls with no band", () => {
  it("leaves a stat row uncoloured when the affix has no tier at this level", () => {
    const [line] = lines(
      { stat: "armour" },
      { tiers: [{ minItemLevel: 10, min: 1, max: 10 }] },
    );
    expect(line?.valueColor).toBeUndefined();
    expect(line?.segments).toBeUndefined();
  });

  it("leaves a proc row uncoloured when the affix has no tier at this level", () => {
    const [line] = lines(
      { proc: "dot", damageType: "fire", chancePct: 10, ms: 3000 },
      { tiers: [{ minItemLevel: 10, min: 1, max: 10 }] },
    );
    expect(line?.valueColor).toBeUndefined();
    expect(line?.segments).toBeUndefined();
  });

  it("leaves a conversion row uncoloured when the affix has no tier here", () => {
    const [line] = lines(
      { split: "convert", from: "physical", to: "fire" },
      { tiers: [{ minItemLevel: 10, min: 1, max: 10 }] },
    );
    expect(line?.valueColor).toBeUndefined();
    expect(line?.segments).toBeUndefined();
  });
});

describe("gearDetailLines, traits", () => {
  it("counts no trait modifiers when traitModifierSources is absent", () => {
    expect(
      traitModifierStart({
        baseModifierCount: 2,
        modifiers: [],
      } as unknown as ResolvedItem),
    ).toBe(2);
  });

  it("names a trait with no summary by its label", () => {
    const item = {
      traits: [{ id: "t", label: "Plain", effects: {} }],
      traitModifierSources: [],
      modifiers: [],
      baseModifierCount: 0,
    } as unknown as ResolvedItem;
    expect(traitDetailLines(item)[0]?.text).toBe("Plain");
  });

  it("styles curse traits by kind on the detail card", () => {
    expect(
      traitDetailPresentation({
        id: "cursed",
        label: "Cursed",
        effects: { affixCountBonus: 1, cannotUnequip: true },
      } as ItemTraitDef),
    ).toMatchObject({ icon: "lock", tagColor: DG_THEME.rarityEpic });
    expect(
      traitDetailPresentation({
        id: "fragile",
        label: "Fragile",
        effects: { onDeath: "destroy" },
      } as ItemTraitDef),
    ).toMatchObject({ icon: "star", tagColor: DG_THEME.accentCrimson });
    expect(
      traitDetailPresentation({
        id: "hungry",
        label: "Hungry",
        exclusiveGroup: "curse",
        effects: { modifiers: [{ stat: "maxHp", value: -20 }] },
      } as ItemTraitDef),
    ).toMatchObject({ icon: "heart", tagColor: DG_THEME.accentCrimson });
    expect(
      traitDetailPresentation({
        id: "keen",
        label: "Keen",
        effects: { modifiers: [{ stat: "critChancePct", value: 4 }] },
      } as ItemTraitDef),
    ).toMatchObject({ icon: "sparkles", tagColor: DG_THEME.accentGold });
  });

  it("skips a trait row the item no longer carries", () => {
    const item = {
      traits: [{ id: "t", label: "T" }],
      traitModifierSources: ["t"],
      modifiers: [],
      baseModifierCount: 0,
    } as unknown as ResolvedItem;
    expect(traitDetailLines(item)).toEqual([]);
  });
});
