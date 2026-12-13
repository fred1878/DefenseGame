import { describe, expect, it } from "vitest";
import { damageTypeLabel } from "./damageTypes";

describe("damageTypeLabel", () => {
  it("reads impact as Physical", () => {
    expect(damageTypeLabel("impact")).toBe("Physical");
  });

  it("capitalizes other damage types", () => {
    expect(damageTypeLabel("shadow")).toBe("Shadow");
  });
});
