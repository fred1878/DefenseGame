import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  SLOW_LOAD_NOTICE_MS,
  TownDefenseLoadingOverlay,
} from "./TownDefenseLoadingOverlay";

describe("TownDefenseLoadingOverlay", () => {
  it("renders a full-screen gate and releases input on destroy", () => {
    const scene = fakeScene();
    const overlay = new TownDefenseLoadingOverlay(asScene(scene));
    expect(scene.made("container").length).toBe(1);
    expect(scene.made("rectangle").length).toBe(1);
    expect(scene.made("text").length).toBe(3);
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

  it("hides the slow-load hint until the delay fires, then reveals it", () => {
    const scene = fakeScene();
    new TownDefenseLoadingOverlay(asScene(scene));
    const hint = scene.made("text")[2]!;
    expect(hint.args[2]).toBe(
      "This is taking longer than usual. Check your connection.",
    );
    expect(hint.callsTo("setVisible")).toContainEqual([false]);
    expect(hint.visible).toBe(false);

    const call = scene.delayed[0]!;
    expect(call.delay).toBe(SLOW_LOAD_NOTICE_MS);
    call.fn(...call.args);
    expect(hint.callsTo("setVisible")).toContainEqual([true]);
    expect(hint.visible).toBe(true);
  });

  it("cancels the delayed hint when destroyed before it fires", () => {
    const scene = fakeScene();
    const overlay = new TownDefenseLoadingOverlay(asScene(scene));
    const hint = scene.made("text")[2]!;
    const delayedCall = scene.time.delayedCall as unknown as {
      mock: { results: Array<{ value: unknown }> };
    };
    const timer = delayedCall.mock.results[0]!.value as {
      callsTo: (m: string) => unknown[][];
    };

    overlay.destroy();
    expect(timer.callsTo("remove")).toEqual([[false]]);
    expect(hint.callsTo("setVisible")).not.toContainEqual([true]);
    expect(hint.visible).toBe(false);
  });
});
