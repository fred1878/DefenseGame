import { describe, expect, it, vi } from "vitest";
import { asScene, type FakeGameObject, fakeScene } from "../../test/fakeScene";
import type { ItemInfoView } from "../../gear/itemInfo";
import { createItemInfoOverlay } from "./itemInfoOverlay";

const fake = (go: unknown) => go as FakeGameObject;

const BLANK: ItemInfoView = {
  title: "",
  subtitle: "",
  color: "#ffffff",
  sections: [],
};

/** The panel the card covers: a root with one live hit area under it. */
function coveredPanel() {
  const zone = { input: { enabled: true }, list: [] as unknown[] };
  return { zone, root: { input: { enabled: true }, list: [zone] } };
}

/** A view long enough to need several pages, plus one oversized section. */
function longView(): ItemInfoView {
  const rows = (n: number, tag: string) =>
    Array.from({ length: n }, (_, i) => ({
      label: `${tag} ${i}`,
      value: `${i}`,
    }));
  return {
    title: "Warbanner",
    subtitle: "Unique banner",
    color: "#ffaa00",
    sections: [
      { title: "Base", fields: rows(20, "base") },
      { title: "Affixes", fields: rows(30, "affix") },
      { title: "Huge", fields: rows(120, "huge") },
    ],
  };
}

function setup() {
  const scene = fakeScene();
  const panel = coveredPanel();
  const overlay = createItemInfoOverlay(asScene(scene), panel.root as never);
  // The card is built on its first open, so build it before reading its parts.
  overlay.open(BLANK);
  overlay.close();
  // The last five rectangles are the tap zones, in creation order.
  const [backdrop, block, close, prev, next] = scene
    .made("rectangle")
    .slice(-5)
    .map(fake);
  const root = fake(scene.made("container")[0]);
  const pageLabel = () =>
    scene
      .made("text")
      .map(fake)
      .find((t) => /^\d+\/\d+$/.test(String(t.last("setText")?.[0] ?? "")));
  return {
    scene,
    overlay,
    panel,
    root,
    backdrop,
    block,
    close,
    prev,
    next,
    pageLabel,
  };
}

const tap = (zone: FakeGameObject | undefined) => {
  const stopPropagation = vi.fn();
  zone!.emit("pointerup", {}, 0, 0, { stopPropagation });
  return stopPropagation;
};

describe("item info overlay", () => {
  it("builds nothing until the first open", () => {
    const scene = fakeScene();
    const overlay = createItemInfoOverlay(
      asScene(scene),
      coveredPanel().root as never,
    );
    // A panel that never shows a card pays for no objects at all.
    expect(scene.created).toHaveLength(0);
    overlay.close();
    overlay.destroy();
    expect(scene.created).toHaveLength(0);
  });

  it("starts hidden with its tap zones disarmed", () => {
    const { root, close } = setup();
    expect(root.visible).toBe(false);
    expect(close!.last("disableInteractive")).toBeDefined();
  });

  it("opens, pages through long views and closes from every close control", () => {
    const { overlay, root, backdrop, block, close, prev, next, pageLabel } =
      setup();
    overlay.open(longView());
    expect(root.visible).toBe(true);
    const first = pageLabel()!.last("setText")![0] as string;
    expect(first).toMatch(/^1\/\d+$/);
    const total = Number(first.split("/")[1]);
    expect(total).toBeGreaterThan(2);

    expect(tap(next)).toHaveBeenCalled();
    expect(pageLabel()!.last("setText")).toEqual([`2/${total}`]);
    tap(prev);
    expect(pageLabel()!.last("setText")).toEqual([`1/${total}`]);
    // Paging past either end clamps.
    tap(prev);
    expect(pageLabel()!.last("setText")).toEqual([`1/${total}`]);
    for (let i = 0; i < total + 2; i++) tap(next);
    expect(pageLabel()!.last("setText")).toEqual([`${total}/${total}`]);

    // A tap on the card itself is swallowed and keeps it open.
    tap(block);
    expect(root.visible).toBe(true);
    tap(close);
    expect(root.visible).toBe(false);

    overlay.open(longView());
    tap(backdrop);
    expect(root.visible).toBe(false);
    // Paging while closed does nothing.
    tap(next);
    expect(root.visible).toBe(false);
  });

  it("holds the panel's hit areas while the card is up", () => {
    // The card's dim still shows the panel, so the panel stays drawn; its
    // buttons must not stay hit candidates behind the card (the touch-debug
    // overlay used to outline them).
    const { overlay, panel } = setup();
    overlay.open(BLANK);
    expect(panel.zone.input.enabled).toBe(false);
    overlay.close();
    expect(panel.zone.input.enabled).toBe(true);
    overlay.destroy();
  });

  it("releases the panel's hit areas when destroyed with the card up", () => {
    // A shop closing or a scene change destroys the overlay while the card is
    // open: the held zones must come back instead of staying unclickable.
    const { overlay, panel } = setup();
    overlay.open(BLANK);
    expect(panel.zone.input.enabled).toBe(false);
    overlay.destroy();
    expect(panel.zone.input.enabled).toBe(true);
  });

  it("shows a short view on one page without page controls", () => {
    const { overlay, root, scene } = setup();
    overlay.open({
      title: "Rusty sword",
      subtitle: "Common sword",
      color: "#ffffff",
      sections: [],
    });
    expect(root.visible).toBe(true);
    const label = scene
      .made("text")
      .map(fake)
      .find((t) => t.last("setText")?.[0] === "1/1");
    expect(label?.last("setVisible")).toEqual([false]);
    overlay.close();
    overlay.destroy();
    expect(root.destroyed).toBe(true);
  });
});
