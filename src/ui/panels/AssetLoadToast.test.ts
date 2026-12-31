import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { showAssetLoadToast } from "./AssetLoadToast";

describe("showAssetLoadToast", () => {
  it("shows a short non-blocking line above the loading overlay and cleans up", () => {
    const scene = fakeScene();
    showAssetLoadToast(asScene(scene), "sound");

    const text = scene.made("text")[0]!;
    expect(text.args[2]).toBe("Some sounds could not load.");
    expect(text.callsTo("setDepth")).toContainEqual([940]);
    expect(text.callsTo("setScrollFactor")).toEqual([[0, undefined]]);

    const timer = scene.delayed[0]!;
    expect(timer.delay).toBe(2600);
    timer.fn(...timer.args);
    expect(text.destroyed).toBe(true);
  });

  it("says effects when only the effect batch failed", () => {
    const scene = fakeScene();
    showAssetLoadToast(asScene(scene), "effect");
    expect(scene.made("text")[0]!.args[2]).toBe("Some effects could not load.");
  });

  it("merges a second failure into one line and restarts the timer", () => {
    const scene = fakeScene();
    showAssetLoadToast(asScene(scene), "sound");
    showAssetLoadToast(asScene(scene), "effect");

    expect(scene.made("text")).toHaveLength(1);
    const text = scene.made("text")[0]!;
    expect(text.callsTo("setText")).toEqual([
      ["Some sounds and effects could not load."],
    ]);
    // The old timer is stopped and a fresh full-length timer is set.
    const delayedCall = scene.time.delayedCall as unknown as {
      mock: {
        results: Array<{
          value: { callsTo: (method: string) => unknown[][] };
        }>;
      };
    };
    expect(delayedCall.mock.results[0]!.value.callsTo("remove")).toEqual([
      [false],
    ]);
    expect(scene.delayed).toHaveLength(2);
    expect(scene.delayed[1]!.delay).toBe(2600);

    scene.delayed[1]!.fn(...scene.delayed[1]!.args);
    expect(text.destroyed).toBe(true);
  });

  it("keeps one toast per scene", () => {
    const a = fakeScene();
    const b = fakeScene();
    showAssetLoadToast(asScene(a), "sound");
    showAssetLoadToast(asScene(b), "effect");
    expect(a.made("text")).toHaveLength(1);
    expect(b.made("text")).toHaveLength(1);
  });
});
