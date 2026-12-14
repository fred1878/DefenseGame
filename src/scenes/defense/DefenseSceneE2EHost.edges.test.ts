import { describe, expect, it, vi } from "vitest";
import type { DefenseSceneE2eDelegate } from "./DefenseSceneE2ETypes";

// A helper barrel with one good name, one non-prefixed function and one value:
// only the prefixed function belongs on the host.
vi.mock("./DefenseSceneE2E", () => ({
  defenseSceneE2eAlpha: () => 1,
  notAHostHelper: () => 2,
  exportedConstant: 3,
}));

import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";

describe("createDefenseSceneE2eHost filtering", () => {
  it("keeps only prefixed functions and drops names and values it cannot bind", () => {
    const host = createDefenseSceneE2eHost({} as DefenseSceneE2eDelegate);
    expect(Object.keys(host)).toEqual(["alpha"]);
    const alpha = (host as unknown as Record<string, () => number>).alpha;
    expect(alpha?.()).toBe(1);
  });
});
