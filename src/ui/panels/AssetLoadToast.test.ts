import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { showAssetLoadToast } from "./AssetLoadToast";

describe("showAssetLoadToast", () => {
  it("shows a short non-blocking line above the loading overlay and cleans up", () => {
    const scene = fakeScene();
    showAssetLoadToast(asScene(scene), "Some sounds could not load.");

    const text = scene.made("text")[0]!;
    expect(text.args[2]).toBe("Some sounds could not load.");
    expect(text.callsTo("setDepth")).toContainEqual([940]);
    expect(text.callsTo("setScrollFactor")).toEqual([[0, undefined]]);

    const timer = scene.delayed[0]!;
    expect(timer.delay).toBe(2600);
    timer.fn(...timer.args);
    expect(text.destroyed).toBe(true);
  });
});
