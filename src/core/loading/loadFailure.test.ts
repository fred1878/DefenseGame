import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { AssetLoadError, loadFailureDetails, sceneKeyOf } from "./loadFailure";

describe("sceneKeyOf", () => {
  it("reads the scene key from the scene plugin first", () => {
    expect(sceneKeyOf(asScene(fakeScene()))).toBe("FakeScene");
  });

  it("falls back to sys.settings.key and then to unknown", () => {
    const settingsOnly = {
      sys: { settings: { key: "Defense" } },
    } as unknown as Phaser.Scene;
    expect(sceneKeyOf(settingsOnly)).toBe("Defense");
    const bare = { sys: { settings: {} } } as unknown as Phaser.Scene;
    expect(sceneKeyOf(bare)).toBe("unknown");
  });
});

describe("loadFailureDetails", () => {
  it("reads the file, scene, reason and optional flag from AssetLoadError", () => {
    const optional = new AssetLoadError(
      "Failed to load asset: sfx_hit",
      "sfx_hit",
      "Town",
      "load-error",
      true,
    );
    expect(loadFailureDetails(optional, "Defense")).toEqual({
      assetKey: "sfx_hit",
      scene: "Town",
      reason: "load-error",
      message: "Failed to load asset: sfx_hit",
      optional: true,
    });

    const timeout = new AssetLoadError(
      "Timed out loading assets",
      null,
      null,
      "timeout",
    );
    expect(loadFailureDetails(timeout, "Defense")).toEqual({
      assetKey: null,
      scene: "Defense",
      reason: "timeout",
      message: "Timed out loading assets",
      optional: false,
    });
  });

  it("keeps the message for plain errors and non-error values", () => {
    expect(loadFailureDetails(new Error("offline"), "Town")).toEqual({
      assetKey: null,
      scene: "Town",
      reason: "offline",
      message: "offline",
      optional: false,
    });
    expect(loadFailureDetails("offline", "Town")).toEqual({
      assetKey: null,
      scene: "Town",
      reason: "offline",
      message: "offline",
      optional: false,
    });
  });
});
