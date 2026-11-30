import { describe, expect, it } from "vitest";
import { isAppScope } from "./cleanupLegacyPwa";

describe("cleanupLegacyPwa", () => {
  it("only claims registrations scoped to this app's base path", () => {
    expect(
      isAppScope("https://fred1878.github.io/DefenseGame/", "/DefenseGame/"),
    ).toBe(true);
    // A scope without the trailing slash still belongs to this app.
    expect(
      isAppScope("https://fred1878.github.io/DefenseGame", "/DefenseGame/"),
    ).toBe(true);
    expect(
      isAppScope("https://fred1878.github.io/Other/", "/DefenseGame/"),
    ).toBe(false);
    expect(isAppScope("https://fred1878.github.io/", "/DefenseGame/")).toBe(
      false,
    );
    expect(isAppScope("not a url", "/DefenseGame/")).toBe(false);
  });

  it("never claims a worker when the app is served from the origin root", () => {
    // Another project on the same origin could own that registration.
    expect(isAppScope("https://fred1878.github.io/", "/")).toBe(false);
    expect(isAppScope("https://fred1878.github.io/DefenseGame/", "/")).toBe(
      false,
    );
  });
});
