import { describe, expect, it } from "vitest";
import {
  reverseSiegePlaceName,
  reverseSiegePlacePhrase,
} from "./reverseSiegePlaces";

describe("reverseSiegePlaces", () => {
  it("names market street for the first raid and lantern lane for street press", () => {
    expect(reverseSiegePlaceName("reverse_siege")).toBe("Market street");
    expect(reverseSiegePlaceName("reverse_siege_press")).toBe("Lantern lane");
    expect(reverseSiegePlaceName(null)).toBe("Market street");
    expect(reverseSiegePlacePhrase("reverse_siege_press")).toBe("lantern lane");
    expect(reverseSiegePlacePhrase("reverse_siege")).toBe("market street");
  });
});
