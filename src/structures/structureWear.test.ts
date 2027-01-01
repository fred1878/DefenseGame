import { describe, expect, it } from "vitest";
import { structuresFixture } from "../test/structuresFixture";
import {
  spikeAnchorCrumbling,
  structureWearStage,
  visibleWearStage,
  WEAR_STAGE_INDEX,
} from "./structureWear";

const wear = {
  scuffedBelowPct: 80,
  crackedBelowPct: 55,
  crumblingBelowPct: 30,
};

describe("structureWearStage", () => {
  it("maps HP share to the four stages with inclusive lower bounds", () => {
    const at = (hp: number) => structureWearStage({ hp, hpMax: 100 }, wear);
    expect(at(100)).toBe("clean");
    expect(at(80)).toBe("clean");
    expect(at(79.9)).toBe("scuffed");
    expect(at(55)).toBe("scuffed");
    expect(at(54.9)).toBe("cracked");
    expect(at(30)).toBe("cracked");
    expect(at(29.9)).toBe("crumbling");
    expect(at(1)).toBe("crumbling");
  });

  it("follows thresholds from the data", () => {
    const tuned = {
      scuffedBelowPct: 90,
      crackedBelowPct: 60,
      crumblingBelowPct: 20,
    };
    expect(structureWearStage({ hp: 85, hpMax: 100 }, tuned)).toBe("scuffed");
    expect(structureWearStage({ hp: 25, hpMax: 100 }, tuned)).toBe("cracked");
  });

  it("treats ruins, empty HP pools and zero HP as clean (no wear drawn)", () => {
    expect(structureWearStage({ hp: 10, hpMax: 100, ruined: true }, wear)).toBe(
      "clean",
    );
    expect(structureWearStage({ hp: 0, hpMax: 0 }, wear)).toBe("clean");
    expect(structureWearStage({ hp: 0, hpMax: 100 }, wear)).toBe("clean");
  });

  it("numbers the stages 0..3", () => {
    expect(WEAR_STAGE_INDEX).toEqual({
      clean: 0,
      scuffed: 1,
      cracked: 2,
      crumbling: 3,
    });
  });
});

describe("spikeAnchorCrumbling", () => {
  const cfg = structuresFixture();
  const spike = { typeId: "spike_trap", anchorUid: "w1" };

  it("warns only when the anchor is standing and below the crumbling threshold", () => {
    expect(spikeAnchorCrumbling(spike, { hp: 20, hpMax: 100 }, cfg)).toBe(true);
    expect(spikeAnchorCrumbling(spike, { hp: 30, hpMax: 100 }, cfg)).toBe(
      false,
    );
    expect(spikeAnchorCrumbling(spike, { hp: 90, hpMax: 100 }, cfg)).toBe(
      false,
    );
  });

  it("does not warn for fallen anchors, ruins, unmounted spikes or other types", () => {
    expect(spikeAnchorCrumbling(spike, undefined, cfg)).toBe(false);
    expect(
      spikeAnchorCrumbling(spike, { hp: 0, hpMax: 100, alive: false }, cfg),
    ).toBe(false);
    expect(
      spikeAnchorCrumbling(spike, { hp: 10, hpMax: 100, ruined: true }, cfg),
    ).toBe(false);
    expect(
      spikeAnchorCrumbling(
        { typeId: "spike_trap" },
        { hp: 10, hpMax: 100 },
        cfg,
      ),
    ).toBe(false);
    expect(
      spikeAnchorCrumbling(
        { ...spike, alive: false },
        { hp: 10, hpMax: 100 },
        cfg,
      ),
    ).toBe(false);
    expect(
      spikeAnchorCrumbling(
        { typeId: "tar_pit", anchorUid: "w1" },
        { hp: 10, hpMax: 100 },
        cfg,
      ),
    ).toBe(false);
  });
});

describe("visibleWearStage", () => {
  const cfg = structuresFixture();
  const subject = {
    typeId: "wall" as const,
    hp: 20,
    hpMax: 100,
    solid: true,
    alive: true,
  };

  it("draws the HP stage unless the type opts out", () => {
    expect(visibleWearStage(subject, cfg)).toBe("crumbling");
    expect(visibleWearStage({ ...subject, typeId: "powder_keg" }, cfg)).toBe(
      "crumbling",
    );
    for (const [wearStyle, expected] of [
      ["full", "crumbling"],
      ["none", "clean"],
    ] as const) {
      const styled = structuresFixture({
        types: { powder_keg: { wearStyle } },
      });
      expect(
        visibleWearStage({ ...subject, typeId: "powder_keg" }, styled),
      ).toBe(expected);
    }
    expect(
      spikeAnchorCrumbling(
        { typeId: "spike_trap", anchorUid: "k1" },
        { hp: 20, hpMax: 100 },
        cfg,
      ),
    ).toBe(true);
  });

  it("draws nothing on ruins or non-solid structures", () => {
    expect(visibleWearStage({ ...subject, alive: false }, cfg)).toBe("clean");
    expect(
      visibleWearStage({ ...subject, typeId: "tar_pit", solid: false }, cfg),
    ).toBe("clean");
  });
});
