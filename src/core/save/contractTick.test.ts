import { describe, expect, it } from "vitest";
import {
  applyNightResultDetailed,
  createNewSave,
  normalizeSave,
} from "./GameState";

const RESULT = { won: true, goldEarned: 0, wallDamage: 0, night: 1 };

describe("ally contract night tick", () => {
  it("loses one night per won night and drops expired contracts", () => {
    const base = createNewSave();
    base.allies = [
      { allyId: "militia-captain", nightsLeft: 2 },
      { allyId: "expiring", nightsLeft: 1 },
    ];
    const won = applyNightResultDetailed(base, RESULT);
    expect(won.save.allies).toEqual([
      { allyId: "militia-captain", nightsLeft: 1 },
    ]);

    const last = applyNightResultDetailed(won.save, RESULT);
    expect(last.save.allies).toBeUndefined();
  });

  it("keeps contracts and today's shop sessions on a lost night", () => {
    const base = createNewSave();
    base.allies = [{ allyId: "militia-captain", nightsLeft: 2 }];
    base.shops = {
      ...base.shops,
      segmentShops: [
        {
          shopId: "shop-itinerant",
          segment: "morning",
          stock: [{ kind: "consumable", id: "minor_healing_potion", qty: 1 }],
        },
      ],
    };
    const lost = applyNightResultDetailed(base, { ...RESULT, won: false });
    expect(lost.save.allies).toEqual([
      { allyId: "militia-captain", nightsLeft: 2 },
    ]);
    expect(lost.save.shops.segmentShops).toEqual(base.shops.segmentShops);

    const won = applyNightResultDetailed(base, RESULT);
    expect(won.save.shops.segmentShops).toBeUndefined();
  });

  it("reads the relic permanent when normalizing a save", () => {
    const base = createNewSave();
    expect(normalizeSave(base).permanents).toBeUndefined();
    expect(
      normalizeSave({ ...base, permanents: ["bag_row_5"] }).permanents,
    ).toEqual(["bag_row_5"]);
    expect(
      normalizeSave({ ...base, permanents: ["relic_slot"] }).permanents,
    ).toEqual(["relic_slot"]);
  });
});
