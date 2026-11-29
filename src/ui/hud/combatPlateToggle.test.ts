import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";

const frames: Array<{ name: string }> = [];
vi.mock("../layout/uiFrame", () => ({
  frameTouchButton: (_s: unknown, _c: unknown, name: string) => {
    const f = { name };
    frames.push(f);
    return f;
  },
  setUiFrame: (f: { name: string }, name: string) => {
    f.name = name;
  },
}));

const { attackModeValue, createCombatPlateToggle, PLATE_TOGGLE_COLORS } =
  await import("./combatPlateToggle");

describe("combatPlateToggle", () => {
  it("swaps to the green plate with a glow while on and back when off", () => {
    const scene = fakeScene();
    const press = vi.fn();
    const t = createCombatPlateToggle(
      asScene(scene),
      400,
      1000,
      55,
      43,
      press,
      {
        caption: "AUTO",
        onFrame: "btnGreen",
        offFrame: "btnDark",
        onValueColor: PLATE_TOGGLE_COLORS.on,
        offValueColor: PLATE_TOGGLE_COLORS.value,
        glowWhenOn: true,
        depth: 210,
      },
    );
    const frame = frames.at(-1)!;
    expect(frame.name).toBe("btnDark");
    expect(t.getOn()).toBe(false);
    t.setOn(true);
    expect(frame.name).toBe("btnGreen");
    expect(t.getOn()).toBe(true);
    t.setLabel("ON");
    t.setLabel("ON");
    t.setOn(false);
    expect(frame.name).toBe("btnDark");
    expect(t.container).toBeTruthy();
  });

  it("keeps the existing short attack-mode copy", () => {
    expect(attackModeValue("melee")).toBe("MEL");
    expect(attackModeValue("ranged")).toBe("RNG");
    expect(attackModeValue("auto")).toBe("A.COM");
  });
});
