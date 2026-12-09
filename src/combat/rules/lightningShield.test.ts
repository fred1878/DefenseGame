import { describe, expect, it } from "vitest";
import {
  lightningShieldAnswers,
  lightningShieldArmourBonus,
} from "./lightningShield";

describe("lightningShield", () => {
  it("adds its armour only while the buff holds", () => {
    expect(lightningShieldArmourBonus(5000, 40, 4000)).toBe(40);
    expect(lightningShieldArmourBonus(5000, 40, 5000)).toBe(0);
    expect(lightningShieldArmourBonus(5000, -5, 4000)).toBe(0);
  });

  it("answers a melee hit only while it holds with a charge left", () => {
    expect(lightningShieldAnswers(5000, 1, 4000)).toBe(true);
    expect(lightningShieldAnswers(5000, 0, 4000)).toBe(false);
    expect(lightningShieldAnswers(4000, 3, 5000)).toBe(false);
  });
});
