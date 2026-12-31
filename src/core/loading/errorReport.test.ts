import { describe, expect, it } from "vitest";
import { formatErrorReport } from "./errorReport";
import { AssetLoadError } from "./loadFailure";

describe("formatErrorReport", () => {
  it("includes the load failure fields, build, seed and failed optional keys", () => {
    const report = formatErrorReport({
      title: "Could not load defense",
      message: "Try again.",
      error: new AssetLoadError(
        "Failed to load asset: fx_a",
        "fx_a",
        "Defense",
        "load-error",
        true,
      ),
      scene: "Town",
      buildId: "abc123",
      runSeed: 4242,
      failedOptionalAssets: ["fx_a", "fx_b"],
    });
    expect(report).toBe(
      [
        "DefenseGame error report",
        "Title: Could not load defense",
        "Message: Try again.",
        "Scene: Defense",
        "Reason: load-error",
        "Error: Failed to load asset: fx_a",
        "Asset key: fx_a",
        "Optional asset: yes",
        "Build: abc123",
        "Seed: 4242",
        "Failed optional assets: fx_a, fx_b",
      ].join("\n"),
    );
  });

  it("handles a plain error without a message, seed or optional keys", () => {
    const report = formatErrorReport({
      title: "Oops",
      error: new Error("boom"),
      scene: "Town",
      buildId: "dev",
      runSeed: null,
      failedOptionalAssets: [],
    });
    expect(report).toContain("Title: Oops\nScene: Town");
    expect(report).not.toContain("Message:");
    expect(report).toContain("Reason: boom");
    expect(report).toContain("Asset key: none");
    expect(report).toContain("Optional asset: no");
    expect(report).toContain("Seed: unknown");
    expect(report).toContain("Failed optional assets: none");
  });

  it("works without an error object", () => {
    const report = formatErrorReport({
      title: "No detail",
      scene: "FakeScene",
      buildId: "dev",
      runSeed: 7,
      failedOptionalAssets: ["sfx_hit"],
    });
    expect(report).toContain("Scene: FakeScene");
    expect(report).not.toContain("Reason:");
    expect(report).not.toContain("Asset key:");
    expect(report).toContain("Failed optional assets: sfx_hit");
  });
});
