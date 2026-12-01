import { describe, expect, it } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import {
  createTalentBuffTooltip,
  type BuffTooltipInfo,
} from "./talentBuffTooltip";

const info: BuffTooltipInfo = {
  name: "Thunderous Rebuke",
  detail:
    "Every hit you take charges the counter. At full, a shockwave answers.",
};

const make = () => {
  const scene = fakeScene();
  const registered: FakeGameObject[] = [];
  const tooltip = createTalentBuffTooltip(asScene(scene), 300, (go) =>
    registered.push(go as FakeGameObject),
  );
  const texts = () => scene.made("text") as FakeGameObject[];
  const written = (value: string) =>
    texts().filter((t) => t.last("setText")?.[0] === value);
  const plate = () => (scene.made("graphics") as FakeGameObject[])[0]!;
  const chip = () => (scene.made("rectangle") as FakeGameObject[])[0]!;
  return { scene, tooltip, registered, written, plate, chip };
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

  it("opens under the strip with the name and no description yet", () => {
    const { tooltip, written, plate } = make();
    tooltip.open("rebuke", info, { left: 12, top: 171, height: 51 });
    expect(tooltip.isOpen()).toBe(true);
    expect(tooltip.openId()).toBe("rebuke");
    expect(written(info.name)[0]!.visible).toBe(true);
    // Collapsed: the name row and the expand chip only, 3 px under the
    // 51 px strip (tiles plus their duration line), clear of the timers.
    expect(plate().last("fillRoundedRect")).toEqual([12, 225, 128, 32, 5]);
    // The plate itself has to come back after being hidden at build time.
    expect(plate().visible).toBe(true);
    expect(written(info.detail)[0]!.visible).toBe(false);
    expect(written("+")[0]!.visible).toBe(true);
  });

  it("expands the plate to show the description from the chip", () => {
    const { tooltip, written, plate, chip } = make();
    tooltip.open("rebuke", info, { left: 12, top: 171, height: 51 });
    chip().emit("pointerdown");
    expect(written(info.detail)[0]!.visible).toBe(true);
    // Wider plate, taller by the description row.
    const [x, y, w, h] = plate().last("fillRoundedRect")! as number[];
    expect({ x, y, w }).toEqual({ x: 12, y: 225, w: 214 });
    expect(h).toBeGreaterThan(32);
    // The chip now reads as a collapse control.
    expect(written("-")).toHaveLength(1);
    chip().emit("pointerdown");
    expect(written(info.detail)[0]!.visible).toBe(false);
    expect(plate().last("fillRoundedRect")?.[2]).toBe(128);
  });

  it("follows its buff when it moves or changes, keeping the expansion", () => {
    const { tooltip, written, plate, chip } = make();
    tooltip.open("coin", info, { left: 12, top: 171, height: 51 });
    chip().emit("pointerdown");
    // The strip re-sorted and the coin flipped: same buff, new tile and label.
    const flips: BuffTooltipInfo = { name: "Coin: tails", detail: info.detail };
    tooltip.sync(flips, { left: 53, top: 171, height: 51 });
    expect(plate().last("fillRoundedRect")?.[0]).toBe(53);
    expect(written("Coin: tails")[0]!.visible).toBe(true);
    expect(written(info.detail)[0]!.visible).toBe(true);
    expect(tooltip.openId()).toBe("coin");
  });

  it("does not redraw when the buff has not moved or changed", () => {
    const { tooltip, plate } = make();
    tooltip.open("grit", info, { left: 12, top: 171, height: 51 });
    const redraws = plate().callsTo("fillRoundedRect").length;
    tooltip.sync(info, { left: 12, top: 171, height: 51 });
    expect(plate().callsTo("fillRoundedRect")).toHaveLength(redraws);
  });

  it("knows whether a tap is on the plate", () => {
    const { tooltip } = make();
    expect(tooltip.occupies(20, 235)).toBe(false);
    tooltip.open("grit", info, { left: 12, top: 171, height: 51 });
    expect(tooltip.occupies(20, 235)).toBe(true);
    expect(tooltip.occupies(400, 235)).toBe(false);
    expect(tooltip.occupies(20, 600)).toBe(false);
  });

  it("clamps a tile near the right edge so the plate stays on screen", () => {
    const { tooltip, plate } = make();
    tooltip.open("grit", info, { left: 500, top: 171, height: 51 });
    // 540 wide screen, 128 wide plate, 2 px margin.
    expect(plate().last("fillRoundedRect")).toEqual([410, 225, 128, 32, 5]);
  });

  it("closes back to nothing", () => {
    const { tooltip, written, plate } = make();
    tooltip.open("grit", info, { left: 12, top: 171, height: 51 });
    tooltip.close();
    expect(tooltip.isOpen()).toBe(false);
    expect(tooltip.openId()).toBe(null);
    expect(plate().visible).toBe(false);
    expect(written(info.name)[0]!.visible).toBe(false);
    expect(tooltip.occupies(20, 235)).toBe(false);
  });
});
