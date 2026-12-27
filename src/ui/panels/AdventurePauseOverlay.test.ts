import { afterEach, describe, expect, it, vi } from "vitest";
import { restoreFontLoading, stubFontLoading } from "../../test/fontLoading";
import { openPanel } from "../../test/panelHarness";
import { AdventurePauseOverlay } from "./AdventurePauseOverlay";

afterEach(async () => {
  await restoreFontLoading();
});

function makeOverlay(over: { locationLabel?: string } = {}) {
  const onResume = vi.fn();
  const onAbandon = vi.fn();
  const onSettings = vi.fn();
  const h = openPanel(
    // openPanel's save argument is unused by this overlay.
    {} as never,
    (scene) =>
      new AdventurePauseOverlay(scene, {
        ...over,
        onResume,
        onAbandon,
        onSettings,
      }),
  );
  return { ...h, onResume, onAbandon, onSettings };
}

describe("AdventurePauseOverlay", () => {
  it("lists the pause actions and resumes from Resume or the header close", async () => {
    const fonts = stubFontLoading();
    const h = makeOverlay({ locationLabel: "Morrow Copse" });
    expect(h.ids()).toEqual(
      expect.arrayContaining([
        "adventure-pause-overlay",
        "adventure-pause-close",
        "adventure-resume",
        "adventure-settings",
        "adventure-abandon",
      ]),
    );
    expect(h.texts()).toEqual(
      expect.arrayContaining(["Paused", "Morrow Copse"]),
    );

    h.tap("adventure-resume");
    expect(h.onResume).toHaveBeenCalledTimes(1);
    expect(h.onResume).toHaveBeenCalledWith();
    // A second resume after teardown is a no-op.
    (h.panel as unknown as { resume(): void }).resume();
    expect(h.onResume).toHaveBeenCalledTimes(1);
    await fonts.settle();
  });

  it("opens Settings without closing the pause menu", async () => {
    const fonts = stubFontLoading();
    const h = makeOverlay();
    h.tap("adventure-settings");
    expect(h.onSettings).toHaveBeenCalledTimes(1);
    expect(h.onResume).not.toHaveBeenCalled();
    await fonts.settle();
  });

  it("asks before abandoning, can stay, and abandons on confirm", async () => {
    const fonts = stubFontLoading();
    const h = makeOverlay();
    h.tap("adventure-abandon");
    expect(h.ids()).toEqual(
      expect.arrayContaining([
        "adventure-pause-close",
        "adventure-abandon-stay",
        "adventure-abandon-confirm",
      ]),
    );
    expect(h.ids()).not.toContain("adventure-resume");
    expect(h.texts()).toEqual(
      expect.arrayContaining(["Abandon this outing? No time will be spent."]),
    );

    h.tap("adventure-abandon-stay");
    expect(h.ids()).toEqual(expect.arrayContaining(["adventure-resume"]));
    expect(h.ids()).not.toContain("adventure-abandon-confirm");

    h.tap("adventure-abandon");
    h.tap("adventure-abandon-confirm");
    expect(h.onAbandon).toHaveBeenCalledTimes(1);
    (h.panel as unknown as { abandon(): void }).abandon();
    expect(h.onAbandon).toHaveBeenCalledTimes(1);
    await fonts.settle();
  });

  it("closes from the header close button and destroys once", async () => {
    const fonts = stubFontLoading();
    const h = makeOverlay();
    h.tap("adventure-pause-close");
    expect(h.onResume).toHaveBeenCalledTimes(1);
    (h.panel as unknown as { destroy(): void }).destroy();
    expect(h.onResume).toHaveBeenCalledTimes(1);
    await fonts.settle();
  });

  it("hides its tap targets and restores them while covered by Settings", async () => {
    const fonts = stubFontLoading();
    const h = makeOverlay();
    const panel = h.panel as unknown as {
      setCovered(covered: boolean): void;
      destroy(): void;
      root: { destroy(): void };
    };
    panel.setCovered(true);
    expect(h.ids()).toEqual([]);
    panel.setCovered(false);
    expect(h.ids()).toEqual(
      expect.arrayContaining(["adventure-resume", "adventure-settings"]),
    );
    panel.root.destroy();
    panel.destroy();
    expect(h.ids()).toEqual([]);
    await fonts.settle();
  });
});
