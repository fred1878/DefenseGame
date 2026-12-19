import { describe, expect, it } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR } from "../../combat/rules/playerDebuffTooltipCopy";
import {
  createTalentBuffTooltip,
  type BuffTooltipInfo,
} from "./talentBuffTooltip";

const info: BuffTooltipInfo = {
  name: "Thunderous Rebuke",
  status: "2/5",
  detail: "Every 5 hits taken: a lightning shockwave answers for you.",
};

const make = () => {
  const scene = fakeScene();
  const registered: FakeGameObject[] = [];
  const tooltip = createTalentBuffTooltip(asScene(scene), 300, (go) =>
    registered.push(go as unknown as FakeGameObject),
  );
  const texts = () => scene.made("text") as FakeGameObject[];
  const written = (value: string) =>
    texts().filter((t) => t.last("setText")?.[0] === value);
  const plate = () => (scene.made("graphics") as FakeGameObject[])[0]!;
  const toggle = () => (scene.made("zone") as FakeGameObject[])[0]!;
  return { scene, tooltip, registered, texts, written, plate, toggle };
};

describe("talentBuffTooltip", () => {
  it("starts hidden and registered once with the UI", () => {
    const { tooltip, registered } = make();
    expect(tooltip.isOpen()).toBe(false);
    expect(tooltip.openId()).toBe(null);
    expect(registered).toHaveLength(tooltip.roots.length);
    expect(
      (tooltip.roots as unknown as FakeGameObject[]).every((r) => !r.visible),
    ).toBe(true);
  });

  it("opens under the strip with the name, its numbers and no description", () => {
    const { tooltip, written, plate, toggle } = make();
    tooltip.open("rebuke", info, { left: 12, top: 171, height: 53 });
    expect(tooltip.isOpen()).toBe(true);
    expect(tooltip.openId()).toBe("rebuke");
    expect(written(info.name)[0]!.visible).toBe(true);
    expect(written(info.status)[0]!.visible).toBe(true);
    // Collapsed: one name row, 3 px under the 53 px strip (tiles plus their
    // duration line), clear of the timers.
    expect(plate().last("fillRoundedRect")).toEqual([12, 227, 129, 33, 6]);
    // The plate itself has to come back after being hidden at build time.
    expect(plate().visible).toBe(true);
    expect(written(info.detail)[0]?.visible ?? false).toBe(false);
    // The plate's tap target covers the plate, not a corner of it.
    expect(toggle().visible).toBe(true);
    expect(toggle().last("setSize")).toEqual([129, 33]);
  });

  it("toggles the description from a tap anywhere on the plate", () => {
    const { tooltip, written, plate, toggle } = make();
    tooltip.open("rebuke", info, { left: 12, top: 171, height: 53 });
    toggle().emit("pointerdown");
    expect(written(info.detail)[0]!.visible).toBe(true);
    // Wider plate, taller by the description row.
    const [x, y, w, h] = plate().last("fillRoundedRect")! as number[];
    expect({ x, y, w }).toEqual({ x: 12, y: 227, w: 215 });
    expect(h).toBeGreaterThan(33);
    // The tap target grew with the plate.
    expect(toggle().last("setSize")).toEqual([215, h]);
    // A second tap folds it back up.
    toggle().emit("pointerdown");
    expect(written(info.detail)[0]!.visible).toBe(false);
    expect(plate().last("fillRoundedRect")?.[2]).toBe(129);
  });

  it("follows its buff when it moves or changes, keeping the expansion", () => {
    const { tooltip, written, plate, toggle } = make();
    tooltip.open("coin", info, { left: 12, top: 171, height: 53 });
    toggle().emit("pointerdown");
    // The strip re-sorted and the coin flipped: same buff, new tile and label.
    const flips: BuffTooltipInfo = {
      name: "Coin: tails",
      status: "4s",
      detail: info.detail,
    };
    tooltip.sync(flips, { left: 53, top: 171, height: 53 });
    expect(plate().last("fillRoundedRect")?.[0]).toBe(53);
    expect(written("Coin: tails")[0]!.visible).toBe(true);
    expect(written("4s")[0]!.visible).toBe(true);
    expect(written(info.detail)[0]!.visible).toBe(true);
    expect(tooltip.openId()).toBe("coin");
  });

  it("does not redraw when the buff has not moved or changed", () => {
    const { tooltip, plate } = make();
    tooltip.open("grit", info, { left: 12, top: 171, height: 53 });
    const redraws = plate().callsTo("fillRoundedRect").length;
    tooltip.sync(info, { left: 12, top: 171, height: 53 });
    expect(plate().callsTo("fillRoundedRect")).toHaveLength(redraws);
  });

  it("knows whether a tap is on the plate", () => {
    const { tooltip } = make();
    expect(tooltip.occupies(20, 235)).toBe(false);
    tooltip.open("grit", info, { left: 12, top: 171, height: 53 });
    expect(tooltip.occupies(20, 235)).toBe(true);
    expect(tooltip.occupies(400, 235)).toBe(false);
    expect(tooltip.occupies(20, 600)).toBe(false);
  });

  it("clamps a tile near the right edge so the plate stays on screen", () => {
    const { tooltip, plate } = make();
    tooltip.open("grit", info, { left: 500, top: 171, height: 53 });
    // 540 wide screen, a 129 wide plate and a 3 px margin.
    expect(plate().last("fillRoundedRect")).toEqual([408, 227, 129, 33, 6]);
  });

  it("highlights value segments when expanded detail carries them", () => {
    const { tooltip, toggle, texts } = make();
    const debuff: BuffTooltipInfo = {
      name: "Grievous",
      status: "5s",
      detail:
        "Healing from every source restores 50% less until the wound closes.",
      detailSegments: [
        { text: "Healing from every source restores " },
        { text: "50%", value: true },
        { text: " less until the wound closes." },
      ],
      detailValueColor: PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR,
    };
    tooltip.open("debuff_grievous", debuff, { left: 12, top: 171, height: 53 });
    toggle().emit("pointerdown");
    const valueRun = texts().find((t) => t.last("setText")?.[0] === "50%");
    expect(valueRun?.last("setColor")).toEqual([
      PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR,
    ]);
  });

  it("reads uncolloured segments as the same detail twice", () => {
    const { tooltip, plate } = make();
    const debuff: BuffTooltipInfo = {
      name: "Cursed",
      status: "5s",
      detail: "Takes 30% more damage.",
      detailSegments: [
        { text: "Takes " },
        { text: "30%", value: true },
        { text: " more damage." },
      ],
    };
    tooltip.open("debuff_cursed", debuff, { left: 12, top: 171, height: 53 });
    const painted = plate().callsTo("fillRoundedRect").length;
    // Same name, numbers and segments with no colour of their own: no repaint.
    tooltip.sync(debuff, { left: 12, top: 171, height: 53 });
    expect(plate().callsTo("fillRoundedRect")).toHaveLength(painted);
  });

  it("closes back to nothing", () => {
    const { tooltip, written, plate } = make();
    tooltip.open("grit", info, { left: 12, top: 171, height: 53 });
    tooltip.close();
    expect(tooltip.isOpen()).toBe(false);
    expect(tooltip.openId()).toBe(null);
    expect(plate().visible).toBe(false);
    expect(written(info.name)[0]!.visible).toBe(false);
    expect(tooltip.occupies(20, 235)).toBe(false);
  });
});
