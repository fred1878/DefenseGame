import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { TownDefenseLoadingOverlay } from "./TownDefenseLoadingOverlay";

describe("TownDefenseLoadingOverlay", () => {
  it("renders a full-screen gate and releases input on destroy", () => {
    const scene = fakeScene();
    const overlay = new TownDefenseLoadingOverlay(asScene(scene));
    expect(scene.made("container").length).toBe(1);
    expect(scene.made("rectangle").length).toBe(1);
    expect(scene.made("text").length).toBe(2);
    // The "Loading…" line animates so a long wait does not look frozen.
    const addEvent = scene.time.addEvent as unknown as {
      mock: {
        calls: unknown[][];
        results: Array<{ value: unknown }>;
      };
    };
    const cfg = addEvent.mock.calls[0]![0] as {
      loop?: boolean;
      callback?: () => void;
    };
    expect(cfg.loop).toBe(true);
    cfg.callback?.();
    cfg.callback?.();
    cfg.callback?.();
    const status = scene.made("text")[1]!;
    expect(status.callsTo("setText").at(-1)).toEqual(["Loading..."]);
    cfg.callback?.();
    expect(status.callsTo("setText").at(-1)).toEqual(["Loading"]);
    overlay.destroy();
    const timer = addEvent.mock.results[0]!.value as {
      callsTo: (m: string) => unknown[][];
    };
    expect(timer.callsTo("remove")).toEqual([[false]]);
    expect(scene.made("container")[0]!.destroyed).toBe(true);
  });
});
