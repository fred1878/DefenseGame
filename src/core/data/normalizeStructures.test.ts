import { describe, expect, it } from "vitest";
import raw from "../../../public/data/structures.json";
import { STRUCTURE_TYPE_IDS } from "../../structures/structureTypes";
import { normalizeStructures } from "./normalizeStructures";

type TypeRaw = {
  solid: boolean;
  w: number;
  levels: Array<{ hp: number; cost?: number }>;
};
type Raw = {
  breach: Record<string, unknown>;
  types: Record<string, TypeRaw>;
  buildRowMin: number;
  maxStructuresByYardLevel: number[];
};
const clone = () => JSON.parse(JSON.stringify(raw)) as Raw;
const type = (r: Raw, id: string): TypeRaw => r.types[id] as TypeRaw;

describe("normalizeStructures", () => {
  it("accepts the shipped file", () => {
    const cfg = normalizeStructures(raw);
    for (const id of STRUCTURE_TYPE_IDS) {
      expect(cfg.types[id].levels.length).toBeGreaterThanOrEqual(1);
    }
    expect(cfg.types.palisade.solid).toBe(true);
    expect(cfg.types.spike_trap.solid).toBe(false);
    expect(cfg.breach.defaultDetourCells).toBeGreaterThan(0);
  });

  it("extends a type's ladder and the yard tables past three levels", () => {
    const a = clone();
    type(a, "wall").levels.push({ hp: 520, cost: 30 }, { hp: 640, cost: 40 });
    a.maxStructuresByYardLevel = [8, 14, 20, 26, 32];
    (a as Raw & { tierByYardLevel: number[] }).tierByYardLevel = [
      1, 2, 3, 4, 4,
    ];
    const cfg = normalizeStructures(a);
    expect(cfg.types.wall.levels).toHaveLength(4);
    expect(cfg.maxStructuresByYardLevel).toHaveLength(5);
    expect(cfg.tierByYardLevel).toHaveLength(5);
  });

  it("level stats rise with tier for every type", () => {
    const cfg = normalizeStructures(raw);
    for (const id of STRUCTURE_TYPE_IDS) {
      const levels = cfg.types[id].levels;
      for (let i = 1; i < levels.length; i++) {
        expect(levels[i - 1]!.hp).toBeLessThanOrEqual(levels[i]!.hp);
      }
      expect((levels[0]!.damage ?? 0) <= (levels.at(-1)!.damage ?? 0)).toBe(
        true,
      );
    }
  });

  it("rejects missing or bad values with the JSON path", () => {
    expect(() => normalizeStructures({})).toThrow(/structures\./);
    const a = clone();
    delete a.breach.detourScale;
    expect(() => normalizeStructures(a)).toThrow(/breach\.detourScale/);
    const b = clone();
    type(b, "palisade").levels[0]!.hp = 0;
    expect(() => normalizeStructures(b)).toThrow(/palisade\.levels\[0\]\.hp/);
    const c = clone();
    type(c, "palisade").levels = [];
    expect(() => normalizeStructures(c)).toThrow(/levels/);
    const d = clone();
    delete d.types.ballista;
    expect(() => normalizeStructures(d)).toThrow(/ballista/);
    const e = clone();
    e.types.sawblade = type(e, "palisade");
    expect(() => normalizeStructures(e)).toThrow(/sawblade/);
    const f = clone();
    f.breach.hysteresis = 1.5;
    expect(() => normalizeStructures(f)).toThrow(/hysteresis/);
    const i = clone();
    i.buildRowMin = 20;
    expect(() => normalizeStructures(i)).toThrow(/inverted/);
    const g = clone();
    g.maxStructuresByYardLevel = [1, 2];
    expect(() => normalizeStructures(g)).toThrow(/maxStructuresByYardLevel/);
    const h = clone();
    type(h, "palisade").w = 1.5;
    expect(() => normalizeStructures(h)).toThrow(/whole tiles/);
  });

  it("traps may have zero hp, solid types may not", () => {
    const a = clone();
    expect(() => normalizeStructures(a)).not.toThrow();
    type(a, "spike_trap").levels[0]!.hp = 0;
    expect(() => normalizeStructures(a)).not.toThrow();
    type(a, "spike_trap").solid = true;
    expect(() => normalizeStructures(a)).toThrow(/hp > 0/);
  });

  it("rejects each remaining range and ordering rule", () => {
    const a = clone();
    a.breach.committedDiscount = 0;
    expect(() => normalizeStructures(a)).toThrow(/committedDiscount/);
    const b = clone();
    b.breach.defaultDetourCells = 99;
    b.breach.maxDetourCells = 1;
    expect(() => normalizeStructures(b)).toThrow(/maxDetourCells/);
    const c = clone() as Raw & { tierByYardLevel: number[] };
    c.tierByYardLevel = [1, 2, 4];
    expect(() => normalizeStructures(c)).toThrow(/tier 1\.\.3/);
    const d = clone();
    d.breach.stallBreachMs = -1;
    expect(() => normalizeStructures(d)).toThrow(/stallBreachMs/);
    const e = clone();
    type(e, "palisade").levels[0]!.hp = -5;
    expect(() => normalizeStructures(e)).toThrow(/hp/);
    const f = clone();
    (f as Raw & { buildRowMinYard3: number }).buildRowMinYard3 = 99;
    expect(() => normalizeStructures(f)).toThrow(/inverted/);
  });
});

describe("normalizeStructures wearVisuals", () => {
  const withWear = (wear: unknown) => {
    const r = clone() as Raw & { wearVisuals?: unknown };
    r.wearVisuals = wear;
    return r;
  };

  it("reads the shipped wear-stage thresholds", () => {
    expect(normalizeStructures(raw).wearVisuals).toEqual({
      scuffedBelowPct: 80,
      crackedBelowPct: 55,
      crumblingBelowPct: 30,
    });
  });

  it("rejects missing, out-of-range or non-decreasing thresholds", () => {
    expect(() => normalizeStructures(withWear(undefined))).toThrow(
      /structures\.wearVisuals/,
    );
    expect(() =>
      normalizeStructures(
        withWear({ scuffedBelowPct: 80, crackedBelowPct: 55 }),
      ),
    ).toThrow(/wearVisuals\.crumblingBelowPct/);
    expect(() =>
      normalizeStructures(
        withWear({
          scuffedBelowPct: 100,
          crackedBelowPct: 55,
          crumblingBelowPct: 30,
        }),
      ),
    ).toThrow(/below 100 at structures\.wearVisuals\.scuffedBelowPct/);
    expect(() =>
      normalizeStructures(
        withWear({
          scuffedBelowPct: 80,
          crackedBelowPct: 0,
          crumblingBelowPct: 30,
        }),
      ),
    ).toThrow(/wearVisuals\.crackedBelowPct/);
    expect(() =>
      normalizeStructures(
        withWear({
          scuffedBelowPct: 50,
          crackedBelowPct: 55,
          crumblingBelowPct: 30,
        }),
      ),
    ).toThrow(/must decrease/);
    expect(() =>
      normalizeStructures(
        withWear({
          scuffedBelowPct: 80,
          crackedBelowPct: 30,
          crumblingBelowPct: 30,
        }),
      ),
    ).toThrow(/must decrease/);
  });
});

describe("normalizeStructures wearMaterial", () => {
  const withMaterial = (value: unknown) => {
    const r = clone();
    (
      type(r, "powder_keg") as TypeRaw & { wearMaterial?: unknown }
    ).wearMaterial = value;
    return r;
  };

  it("ships each solid type with its material", () => {
    const cfg = normalizeStructures(raw);
    expect(cfg.types.powder_keg.wearMaterial).toBe("tint");
    expect(cfg.types.wall.wearMaterial).toBe("stone");
    expect(cfg.types.palisade.wearMaterial).toBe("wood");
    expect(cfg.types.arrow_turret.wearMaterial).toBe("wood");
    expect(cfg.types.ballista.wearMaterial).toBe("wood");
    expect(cfg.types.catapult.wearMaterial).toBe("wood");
  });

  it("accepts stone, wood, metal and tint, or none, and rejects anything else", () => {
    for (const good of ["stone", "wood", "metal", "tint"]) {
      expect(
        normalizeStructures(withMaterial(good)).types.powder_keg.wearMaterial,
      ).toBe(good);
    }
    const omitted = clone();
    delete (type(omitted, "powder_keg") as TypeRaw & { wearMaterial?: unknown })
      .wearMaterial;
    expect(
      normalizeStructures(omitted).types.powder_keg.wearMaterial,
    ).toBeUndefined();
    for (const bad of ["barrel", "none", false, 0, null]) {
      expect(() => normalizeStructures(withMaterial(bad))).toThrow(
        /structures\.types\.powder_keg\.wearMaterial/,
      );
    }
  });
});

describe("normalizeStructures materialFeedback", () => {
  type FeedbackRaw = Raw & {
    materialFeedback?: unknown;
  };
  const withFeedback = (value: unknown) => {
    const r = clone() as FeedbackRaw;
    r.materialFeedback = value;
    return r;
  };

  it("reads the shipped material feedback and the palisade planks", () => {
    const cfg = normalizeStructures(raw);
    expect(cfg.materialFeedback.stone).toEqual({
      debris: "chips",
      sound: "stone",
      destroy: "rubble",
    });
    expect(cfg.materialFeedback.tint.destroy).toBe("none");
    expect(cfg.materialFeedback.metal.debris).toBe("sparks");
    expect(cfg.types.palisade.destroyStyle).toBe("planks");
    expect(cfg.types.wall.destroyStyle).toBeUndefined();
  });

  it("fills defaults when the section, a material or a field is absent", () => {
    const none = clone() as FeedbackRaw;
    delete none.materialFeedback;
    expect(normalizeStructures(none).materialFeedback.wood.sound).toBe("wood");
    const partial = normalizeStructures(
      withFeedback({ wood: { destroy: "planks" } }),
    ).materialFeedback;
    expect(partial.wood).toEqual({
      debris: "splinters",
      sound: "wood",
      destroy: "planks",
    });
    expect(partial.stone.debris).toBe("chips");
  });

  it("fills only the absent fields of a partial row", () => {
    const partial = normalizeStructures(
      withFeedback({
        stone: { debris: "sparks", sound: "metal" },
        metal: { sound: "stone", destroy: "rubble" },
      }),
    ).materialFeedback;
    expect(partial.stone).toEqual({
      debris: "sparks",
      sound: "metal",
      destroy: "rubble",
    });
    expect(partial.metal).toEqual({
      debris: "sparks",
      sound: "stone",
      destroy: "rubble",
    });
  });

  it("rejects unknown materials, fields and values", () => {
    expect(() => normalizeStructures(withFeedback({ glass: {} }))).toThrow(
      /Unknown material "glass" at structures\.materialFeedback/,
    );
    expect(() => normalizeStructures(withFeedback([]))).toThrow(
      /structures\.materialFeedback/,
    );
    expect(() =>
      normalizeStructures(withFeedback({ stone: { colour: "grey" } })),
    ).toThrow(/Unknown key "colour" at structures\.materialFeedback\.stone/);
    expect(() =>
      normalizeStructures(withFeedback({ stone: { debris: "dust" } })),
    ).toThrow(/structures\.materialFeedback\.stone\.debris/);
    expect(() =>
      normalizeStructures(withFeedback({ stone: { sound: "glass" } })),
    ).toThrow(/structures\.materialFeedback\.stone\.sound/);
    expect(() =>
      normalizeStructures(withFeedback({ stone: { destroy: "boom" } })),
    ).toThrow(/structures\.materialFeedback\.stone\.destroy/);
    expect(() => normalizeStructures(withFeedback({ stone: 3 }))).toThrow(
      /structures\.materialFeedback\.stone/,
    );
    const bad = clone();
    (type(bad, "wall") as TypeRaw & { destroyStyle?: unknown }).destroyStyle =
      "boom";
    expect(() => normalizeStructures(bad)).toThrow(
      /structures\.types\.wall\.destroyStyle/,
    );
    const good = clone();
    (type(good, "wall") as TypeRaw & { destroyStyle?: unknown }).destroyStyle =
      "plates";
    expect(normalizeStructures(good).types.wall.destroyStyle).toBe("plates");
  });
});
