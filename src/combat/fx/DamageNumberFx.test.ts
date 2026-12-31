import { describe, expect, it, vi } from "vitest";
import { damageNumbersConfig } from "../../config/damageNumbers";
import { asScene, fakeScene } from "../../test/fakeScene";
import { DamageNumberFx } from "./DamageNumberFx";
import { CRIT_STROKE, WEAK_SPOT_FILL } from "./damageNumbers";

function sprite(x = 10, y = 20) {
  return { x, y, displayHeight: 40 } as never;
}

describe("DamageNumberFx label pool", () => {
  it("creates a label, then recycles it after the number fades", () => {
    const scene = fakeScene();
    const fx = new DamageNumberFx(asScene(scene));
    if (!fx.isEnabled) throw new Error("damage numbers are off in this build");

    fx.float("a", sprite(), 10, "physical");
    expect(scene.made("text")).toHaveLength(1);

    scene.time.now = 10_000;
    fx.update();
    fx.float("b", sprite(), 12, "physical");
    expect(scene.made("text")).toHaveLength(1);

    fx.destroy();
  });

  it("releases the oldest label when the active cap is exceeded", () => {
    const scene = fakeScene();
    const fx = new DamageNumberFx(asScene(scene));
    if (!fx.isEnabled) throw new Error("damage numbers are off in this build");
    const cap = damageNumbersConfig().maxActive;

    for (let i = 0; i <= cap; i++) {
      fx.float(`t${i}`, sprite(), 10, "physical");
    }

    expect(scene.made("text")).toHaveLength(cap);
    fx.destroy();
  });
});

describe("DamageNumberFx emphasis", () => {
  it("draws crit and weak-spot labels distinctly and resets recycled labels", () => {
    const scene = fakeScene();
    const fx = new DamageNumberFx(asScene(scene));
    fx.floatFromSource("crit", sprite(), 20, { damageType: "fire" }, true);
    fx.floatFromSource("normal", sprite(), 10, { damageType: "fire" });
    fx.floatFromSource("weak", sprite(), 12, {
      damageType: "fire",
      weak: true,
    });
    const [crit, normal, weak] = scene.made("text");
    const cfg = damageNumbersConfig();
    expect(crit!.last("setStyle")![0]).toMatchObject({
      color: cfg.critFill,
      stroke: CRIT_STROKE,
    });
    expect(weak!.last("setStyle")![0]).toMatchObject({ color: WEAK_SPOT_FILL });
    expect(normal!.last("setStyle")![0]).toMatchObject({
      color: cfg.styles.fire.fill,
    });
    expect(crit!.last("setScale")![0]).toBe(
      cfg.styles.fire.motion.critPopScale,
    );

    vi.stubGlobal("window", {
      location: { href: "http://localhost/" },
      matchMedia: () => ({ matches: true }),
    });
    try {
      fx.update();
      expect(crit!.last("setScale")).toEqual([1]);
      expect(weak!.last("setScale")).toEqual([1]);
    } finally {
      vi.unstubAllGlobals();
    }
    fx.destroy();
  });
});
