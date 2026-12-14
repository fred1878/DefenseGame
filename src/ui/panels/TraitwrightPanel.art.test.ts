import { afterEach, describe, expect, it } from "vitest";
import { TOWN_PANEL_TEXTURE } from "../../content/townIsoAssets";
import { owned, panelCatalog, panelSave } from "../../test/gearPanelFixture";
import { restoreFontLoading } from "../../test/fontLoading";
import { openPanel } from "../../test/panelHarness";
import { TraitwrightPanel } from "./TraitwrightPanel";

/** The workshop art arrives after the panel opens, on a texture event. */
function openWithoutArt() {
  const waiters: Array<() => void> = [];
  const h = openPanel(
    panelSave(1, 5000, [owned(1, "iron_sword")]),
    (scene, get, change, dismiss) => {
      (
        scene.textures as unknown as {
          once: (event: string, cb: () => void) => void;
        }
      ).once = (_event, cb) => waiters.push(cb);
      return new TraitwrightPanel(scene, get, change, dismiss, panelCatalog);
    },
  );
  return { h, waiters };
}

describe("TraitwrightPanel workshop art", () => {
  afterEach(async () => {
    await restoreFontLoading();
  });

  it("shows the card without art until the texture event lands", () => {
    const { h, waiters } = openWithoutArt();
    expect(waiters).toHaveLength(1);
    const key = TOWN_PANEL_TEXTURE.traitwrightWorkshop;
    const art = h.scene.made("image").find((i) => i.args[2] === key)!;
    // No art yet, so the empty card stays hidden.
    expect(art.last("setVisible")).toEqual([false]);
    // The event lands: the art is shown and the panel repaints.
    waiters[0]!();
    expect(art.last("setVisible")).toEqual([true]);
    // A pick then covers the card, so the empty art hides again.
    h.tap("tw-item-0");
    expect(art.last("setVisible")).toEqual([false]);
    expect(h.texts().join("\n")).toMatch(/Salvage/);
    h.panel.destroy();
  });

  it("ignores the texture event after the panel is torn down", () => {
    const { h, waiters } = openWithoutArt();
    h.panel.destroy();
    expect(() => waiters[0]!()).not.toThrow();
  });
});
