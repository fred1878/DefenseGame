import { describe, expect, it } from "vitest";
import { capitalisedIdLabel, spacedIdLabel } from "./idLabel";

describe("adventure label text", () => {
  it("turns data ids into spaced lowercase words", () => {
    expect(spacedIdLabel("north_thicket")).toBe("north thicket");
    expect(spacedIdLabel("lanternPostsLit")).toBe("lantern posts lit");
    expect(spacedIdLabel("salt-ell")).toBe("salt ell");
    expect(spacedIdLabel("  ambush__now ")).toBe("ambush now");
    expect(spacedIdLabel("")).toBe("");
  });

  it("capitalises only the first letter for standalone labels", () => {
    expect(capitalisedIdLabel("heath_stones")).toBe("Heath stones");
    expect(capitalisedIdLabel("ambush")).toBe("Ambush");
    expect(capitalisedIdLabel("")).toBe("");
  });
});
