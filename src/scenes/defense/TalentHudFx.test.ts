import Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { TalentHudFx } from "./TalentHudFx";

const make = () => {
  const scene = fakeScene();
  const ui: FakeGameObject[] = [];
  const world: FakeGameObject[] = [];
  const fx = new TalentHudFx(
    asScene(scene),
    (go) => ui.push(go as unknown as FakeGameObject),
    (go) => world.push(go as unknown as FakeGameObject),
  );
  return { scene, ui, world, fx };
};

describe("TalentHudFx", () => {
  it("pins the two beat layers to the UI camera and the ring to the world", () => {
    const { ui, world, scene } = make();
    expect(ui.map((g) => g.kind)).toEqual(["rectangle", "rectangle"]);
    expect(world.map((g) => g.kind)).toEqual(["graphics"]);
    // The wash desaturates whatever is behind it when the save lands.
    expect(ui[1]!.last("setBlendMode")?.[0]).toBe(Phaser.BlendModes.SATURATION);
    // Both beat layers cover the screen and start invisible.
    expect(ui[0]!.last("setAlpha")?.[0]).toBe(0);
    expect(scene.made("graphics")).toHaveLength(1);
  });

  it("floats a callout up and fades it out", () => {
    const { scene, world, fx } = make();
    fx.showCallout(40, 100, "Second Wind", "#7fe0a0", 1000);
    const texts = scene.made("text") as FakeGameObject[];
    expect(texts).toHaveLength(1);
    const label = texts[0]!;
    expect(world).toContain(label);
    expect(label.last("setText")?.[0]).toBe("Second Wind");
    expect(label.last("setColor")?.[0]).toBe("#7fe0a0");
    expect(label.last("setPosition")).toEqual([40, 100]);
    expect(label.visible).toBe(true);

    // Half of the 900 ms life: risen 13 px of the 26, alpha 1 - t².
    fx.update(1450, null, null);
    expect(label.last("setPosition")).toEqual([40, 87]);
    expect(label.last("setAlpha")?.[0]).toBeCloseTo(0.75);
  });

  it("hides a spent callout and reuses its text for the next one", () => {
    const { scene, fx } = make();
    fx.showCallout(0, 0, "Saved", "#fff", 0);
    const label = (scene.made("text") as FakeGameObject[])[0]!;
    fx.update(900, null, null);
    expect(label.visible).toBe(false);
    fx.showCallout(10, 20, "Rebuke", "#ffb", 1000);
    expect(scene.made("text")).toHaveLength(1);
    expect(label.visible).toBe(true);
    expect(label.last("setText")?.[0]).toBe("Rebuke");
    expect(label.last("setPosition")).toEqual([10, 20]);
  });

  it("runs the saved beat's rise and fall, then stops", () => {
    const { fx, ui } = make();
    const [edge, wash] = ui as [FakeGameObject, FakeGameObject];
    fx.savedBeat(1000);
    // Rising: the edge and the wash both peak early, the edge brighter.
    fx.update(1100, null, null);
    expect(edge.last("setAlpha")?.[0]).toBeCloseTo(0.9 * (100 / 420 / 0.25));
    expect(wash.last("setAlpha")?.[0]).toBeCloseTo(0.5 * (100 / 520 / 0.25));
    // Falling: past the quarter mark the pulse decays.
    fx.update(1300, null, null);
    expect(edge.last("setAlpha")?.[0]).toBeCloseTo(
      0.9 * (1 - (300 / 420 - 0.25) / 0.75),
    );
    // The wash outlives the edge; once it is over the beat stops updating.
    fx.update(1600, null, null);
    const settled = edge.callsTo("setAlpha").length;
    fx.update(1700, null, null);
    expect(edge.callsTo("setAlpha")).toHaveLength(settled);
  });

  it("draws Hold the Line's planted ring and only redraws when it moves", () => {
    const { scene, fx } = make();
    const ring = (scene.made("graphics") as FakeGameObject[])[0]!;
    // Planted over the feet: 28 px radius, 16 px below the player's centre.
    fx.update(0, { x: 50, y: 100 }, 0.5);
    expect(ring.last("strokeCircle")).toEqual([50, 123, 40]);
    expect(ring.last("arc")).toEqual([
      50,
      123,
      40,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI,
      false,
    ]);
    const clears = ring.callsTo("clear").length;
    // Same share planted: no repaint.
    fx.update(16, { x: 50, y: 100 }, 0.5);
    expect(ring.callsTo("clear")).toHaveLength(clears);
    // Nothing planted (and no player at all): the ring clears and stays off.
    fx.update(32, { x: 50, y: 100 }, null);
    expect(ring.callsTo("clear")).toHaveLength(clears + 1);
    fx.update(48, null, 0.5);
    expect(ring.callsTo("clear")).toHaveLength(clears + 1);
    expect(ring.callsTo("strokeCircle")).toHaveLength(1);
  });

  it("draws a lightning aura that grows as Static Charge builds", () => {
    const { scene, fx } = make();
    // An idle charge (0, the default) makes no aura layer at all.
    fx.update(0, { x: 60, y: 80 }, null);
    expect(scene.made("graphics")).toHaveLength(1);

    // Half charge: a halo centred on the hero and at least one jagged bolt.
    fx.update(32, { x: 60, y: 80 }, null, 0.5);
    const aura = (scene.made("graphics") as FakeGameObject[])[1]!;
    const half = aura.last("strokeCircle") as number[];
    expect(half[0]).toBe(60);
    expect(half[1]).toBe(80);
    expect(aura.callsTo("lineTo").length).toBeGreaterThan(0);

    // Full charge: the same frame paints a wider ring.
    fx.update(48, { x: 60, y: 80 }, null, 1);
    const full = aura.last("strokeCircle") as number[];
    expect(full[2]!).toBeGreaterThan(half[2]!);

    // Moving drops the ramp to zero and the aura clears.
    const clears = aura.callsTo("clear").length;
    fx.update(64, { x: 60, y: 80 }, null, 0);
    expect(aura.callsTo("clear")).toHaveLength(clears + 1);
  });

  it("flashes a short lightning burst when a full charge lands a spell", () => {
    const { scene, fx } = make();
    fx.update(0, { x: 60, y: 80 }, null, 1);
    const aura = (scene.made("graphics") as FakeGameObject[])[1]!;
    const auraClears = aura.callsTo("clear").length;

    fx.chargeBurst(100);
    fx.update(100, { x: 60, y: 80 }, null, 1);
    const burst = (scene.made("graphics") as FakeGameObject[])[2]!;
    // The burst is its own layer: a ring plus bolts firing out from the body.
    expect(burst.last("strokeCircle")?.slice(0, 2)).toEqual([60, 80]);
    expect(burst.callsTo("lineTo").length).toBeGreaterThan(0);

    // It is short: once the 300 ms are up it clears and stops repainting.
    const clears = burst.callsTo("clear").length;
    fx.update(100 + 320, { x: 60, y: 80 }, null, 1);
    expect(burst.callsTo("clear")).toHaveLength(clears + 1);
    fx.update(100 + 640, { x: 60, y: 80 }, null, 1);
    expect(burst.callsTo("clear")).toHaveLength(clears + 1);

    // A cast inside the 700 ms gap does not start a new burst.
    const outlines = burst.callsTo("strokeCircle").length;
    fx.chargeBurst(740);
    fx.update(740, { x: 60, y: 80 }, null, 1);
    expect(burst.callsTo("strokeCircle")).toHaveLength(outlines);
    // Past the gap the next cast does.
    fx.chargeBurst(900);
    fx.update(900, { x: 60, y: 80 }, null, 1);
    expect(burst.callsTo("strokeCircle").length).toBeGreaterThan(outlines);
    // The charge itself is not spent, so the aura keeps painting.
    expect(aura.callsTo("clear").length).toBeGreaterThan(auraClears);
  });

  it("destroys the layers and every pooled or live callout", () => {
    const { scene, fx, ui, world } = make();
    fx.showCallout(0, 0, "live", "#fff", 0);
    fx.showCallout(0, 0, "spent", "#fff", 0);
    fx.update(900, null, null);
    fx.showCallout(0, 0, "fresh", "#fff", 1000);
    fx.destroy();
    expect(world[0]!.destroyed).toBe(true);
    expect(ui.every((g) => g.destroyed)).toBe(true);
    expect(
      (scene.made("text") as FakeGameObject[]).every((t) => t.destroyed),
    ).toBe(true);
  });
});
