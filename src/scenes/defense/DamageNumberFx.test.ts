import { describe, expect, it } from "vitest";
import { damageNumbersConfig } from "../../config/damageNumbers";
import { asScene, fakeScene } from "../../test/fakeScene";
import { DamageNumberFx } from "./DamageNumberFx";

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
