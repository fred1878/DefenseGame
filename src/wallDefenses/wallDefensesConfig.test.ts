import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { normalizeWallDefenses } from "../core/data/normalizeWallDefenses";
import {
  getWallDefensesConfig,
  resetWallDefensesConfig,
  setWallDefensesConfig,
} from "./wallDefensesConfig";

const shipped = normalizeWallDefenses(
  JSON.parse(
    readFileSync(
      path.join(process.cwd(), "public/data/wall_defenses.json"),
      "utf8",
    ),
  ),
);

afterEach(() => {
  setWallDefensesConfig(shipped);
});

describe("wallDefensesConfig", () => {
  it("stores and returns the active config", () => {
    setWallDefensesConfig(shipped);
    expect(getWallDefensesConfig()).toBe(shipped);
  });

  it("throws before a config is set and after a reset", () => {
    resetWallDefensesConfig();
    expect(() => getWallDefensesConfig()).toThrow(/wall defenses/i);
  });
});
