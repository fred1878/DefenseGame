import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import {
  asScene,
  fakeGameObject,
  fakeScene,
  type FakeGameObject,
} from "../../test/fakeScene";
import { textLabel } from "./cardLabelAtlas";
import {
  DgKit,
  fitText,
  fitTextShrinking,
  layoutRuns,
  setTextColor,
  setTextFontStyle,
  setTextGlow,
  statLine,
} from "./dgPanelKit";
import * as touchButton from "../touch/touchButton";
import type { TileView } from "./gearPanelView";

/** Scene whose UI part / icon-strip textures are all loaded. */
function makeKit(textured = true) {
  const scene = fakeScene();
  if (textured) {
    (scene.textures as unknown as { exists: (key: string) => boolean }).exists =
      () => true;
  }
  const root = fake(
    (
      scene.add as unknown as {
        container: (...args: unknown[]) => unknown;
      }
    ).container(0, 0),
  );
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
  );
  return { scene, root, kit };
}

const fake = (go: unknown) => go as unknown as FakeGameObject;

describe("DgKit boxes", () => {
  it("mirrors visibility, alpha and destroy onto the paired nine-slice", () => {
    const { scene, kit } = makeKit();
    const box = kit.box(16, 20, 100, 40, { fill: "#1a1a1a", frame: "ornate" });
    const frame = fake(scene.made("nineslice")[0]);
    const g = box.g as unknown as {
      setAlpha: (a?: number) => unknown;
      setVisible: (v: boolean) => unknown;
      destroy: (fromScene?: boolean) => void;
    };

    g.setAlpha();
    expect(frame.last("setAlpha")).toEqual([1]);

    box.paint({ fill: "#222222" });
    g.setVisible(true);
    expect(frame.last("setVisible")).toEqual([false]);

    g.destroy(true);
    expect(frame.destroyed).toBe(true);
  });

  it("paints nine-slice frames, swaps art and washes a tint", () => {
    const { scene, kit } = makeKit();
    const box = kit.box(16, 20, 100, 40, { fill: "#1a1a1a", frame: "ornate" });
    const frame = fake(scene.made("nineslice")[0]);
    const g = fake(box.g);

    // Same art: the frame is only re-laid-out.
    box.paint({ fill: "#1a1a1a", frame: "ornate" });
    expect(frame.last("setPosition")).toBeDefined();

    // New art swaps the texture; a partial alpha keeps a tint wash over it.
    box.paint({ fill: "#2a2a2a", frame: "dark", fillAlpha: 0.4 });
    expect(frame.last("setTexture")).toBeDefined();
    expect(g.last("fillRect")).toBeDefined();

    box.move(20, 24, 90, 36);
    box.paint({ fill: "#333333" });
    expect(frame.last("setVisible")).toEqual([false]);
    expect(g.last("fillRoundedRect")).toBeDefined();
  });

  it("keeps a cleared frame hidden and follows the box's alpha", () => {
    // The kit re-assigns `g.setVisible` / `g.setAlpha`. The shared fake answers
    // every call with its own method, so this test needs a plain object whose
    // assigned methods are the ones that run.
    const calls: Array<[string, unknown[]]> = [];
    const target: Record<string, unknown> = { visible: true };
    let g: Record<string, unknown>;
    target.setVisible = (v: boolean) => {
      calls.push(["setVisible", [v]]);
      target.visible = v;
      return g;
    };
    target.setAlpha = (a?: number) => {
      calls.push(["setAlpha", [a]]);
      return g;
    };
    target.destroy = (fromScene?: boolean) => {
      calls.push(["destroy", [fromScene]]);
    };
    target.clear = () => g;
    g = new Proxy(target, {
      get(t, prop) {
        if (typeof prop === "symbol") return Reflect.get(t, prop);
        if (prop in t) return t[prop];
        return (...a: unknown[]) => {
          calls.push([prop, a]);
          return g;
        };
      },
      set(t, prop, value) {
        t[prop as string] = value;
        return true;
      },
    });

    const frame = fake(fakeGameObject("nineslice"));
    const scene = {
      add: { graphics: () => g, nineslice: () => frame },
      textures: { exists: () => true },
    };
    const root = fake(fakeGameObject("container"));
    const kit = new DgKit(
      asScene(scene as never),
      root as unknown as Phaser.GameObjects.Container,
    );
    const box = kit.box(16, 20, 100, 40, {
      fill: "#1a1a1a",
      frame: "ornate",
    });
    const show = (v: boolean) => (g.setVisible as (on: boolean) => void)(v);

    // The vector face takes the box back: showing the box keeps the frame hidden.
    box.paint({ fill: "#333333" });
    show(true);
    expect(frame.last("setVisible")).toEqual([false]);

    // Frame art again: the box and its frame hide and show together.
    box.paint({ fill: "#1a1a1a", frame: "ornate" });
    show(false);
    expect(frame.last("setVisible")).toEqual([false]);
    show(true);
    expect(frame.last("setVisible")).toEqual([true]);

    // No argument: the frame goes fully opaque.
    (g.setAlpha as (a?: number) => void)();
    expect(frame.last("setAlpha")).toEqual([1]);
  });

  it("draws the vector box and its stroke without frame art", () => {
    const { kit } = makeKit(false);
    const box = kit.box(16, 20, 100, 40, {
      fill: "#1a1a1a",
      frame: "ornate",
      stroke: "#ffffff",
      strokeWidth: 2,
    });
    expect(fake(box.g).last("strokeRoundedRect")).toBeDefined();
  });
});

describe("DgKit controls", () => {
  it("builds a skinned header, tabs and pager", () => {
    const { kit } = makeKit();
    const onClose = vi.fn();
    const header = kit.header("Trader", onClose);
    header.title.setText("Trader");
    fake(header.close.zone).emit("pointerup");
    expect(onClose).toHaveBeenCalledTimes(1);

    const onGear = vi.fn();
    const onStats = vi.fn();
    const tabs = kit.tabs([
      { label: "Gear", icon: "helm", onTap: onGear },
      { label: "Stats", icon: "star", onTap: onStats },
    ]);
    tabs.set(1, ["4", ""]);
    fake(tabs.taps[0]!.zone).emit("pointerup");
    fake(tabs.taps[1]!.zone).emit("pointerup");
    expect(onGear).toHaveBeenCalledTimes(1);
    expect(onStats).toHaveBeenCalledTimes(1);

    const onPage = vi.fn();
    const pager = kit.pager(100, 440, 500, onPage);
    pager.set(0, 1);
    pager.set(1, 3);
    fake(pager.prev.zone).emit("pointerup");
    fake(pager.next.zone).emit("pointerup");
    expect(onPage.mock.calls).toEqual([[-1], [1]]);
  });

  it("sizes a tap zone that starts with no width, as a chip does", () => {
    const { kit } = makeKit();
    const onTap = vi.fn();
    // A chip's width comes from its label, so it is armed before it has one.
    // Phaser builds no hit area from a zero-sided shape, hence the one pixel.
    const tap = kit.tap(16, 186, 0, 30, onTap);
    const zone = fake(tap.zone);
    const hit = () =>
      (zone.input as { hitArea: { width: number; height: number } }).hitArea;
    expect([zone.width, zone.height]).toEqual([1, 30]);
    expect([hit().width, hit().height]).toEqual([1, 30]);
    zone.emit("pointerup");
    expect(onTap).toHaveBeenCalledTimes(1);

    // The first paint moves and widens it; the hit area has to follow.
    tap.move(16, 186, 88, 30);
    expect([zone.x, zone.y]).toEqual([60, 201]);
    expect([zone.width, zone.height]).toEqual([88, 30]);
    expect([hit().width, hit().height]).toEqual([88, 30]);

    // A chip that grows a character keeps taking taps on its new width.
    tap.move(16, 186, 96, 30);
    expect(hit().width).toBe(96);
  });

  it("uses the zone position when it has no parent container", () => {
    vi.spyOn(touchButton, "interactiveObjectScreenRect").mockReturnValue(null);
    const { scene, root } = makeKit();
    const kit = new DgKit(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
      undefined,
      { screenSpaceTapCenter: true },
    );
    const tap = kit.tap(12, 34, 8, 8, () => {});
    (tap.zone as unknown as { parentContainer: null }).parentContainer = null;
    expect(tap.center()).toEqual({ x: tap.zone.x, y: tap.zone.y });
  });

  it("sums nested container offsets when the world matrix is unavailable", () => {
    vi.spyOn(touchButton, "interactiveObjectScreenRect").mockReturnValue(null);
    const { scene, root } = makeKit();
    root.y = 400;
    const inner = fake(
      (
        scene.add as unknown as {
          container: (...args: unknown[]) => unknown;
        }
      ).container(0, 120),
    );
    (root as unknown as { add: (child: unknown) => void }).add(inner);
    (inner as unknown as { parentContainer: unknown }).parentContainer = root;
    const kit = new DgKit(
      asScene(scene),
      inner as unknown as Phaser.GameObjects.Container,
      undefined,
      { screenSpaceTapCenter: true },
    );
    const tap = kit.tap(0, 0, 12, 12, () => {});
    expect(tap.center()).toEqual({ x: tap.zone.x, y: tap.zone.y + 120 + 400 });
  });

  it("walks every parent container when the screen rect is missing", () => {
    vi.spyOn(touchButton, "interactiveObjectScreenRect").mockReturnValue(null);
    const { scene, root } = makeKit();
    root.y = 100;
    const mid = fake(
      (
        scene.add as unknown as {
          container: (...args: unknown[]) => unknown;
        }
      ).container(0, 200),
    );
    const inner = fake(
      (
        scene.add as unknown as {
          container: (...args: unknown[]) => unknown;
        }
      ).container(0, 50),
    );
    (root as unknown as { add: (child: unknown) => void }).add(mid);
    (mid as unknown as { add: (child: unknown) => void }).add(inner);
    (mid as unknown as { parentContainer: unknown }).parentContainer = root;
    (inner as unknown as { parentContainer: unknown }).parentContainer = mid;
    const kit = new DgKit(
      asScene(scene),
      inner as unknown as Phaser.GameObjects.Container,
      undefined,
      { screenSpaceTapCenter: true },
    );
    const tap = kit.tap(0, 0, 12, 12, () => {});
    expect(tap.center()).toEqual({
      x: tap.zone.x,
      y: tap.zone.y + 50 + 200 + 100,
    });
  });

  it("uses stacked zone Y for interior shop taps", () => {
    vi.spyOn(touchButton, "interactiveObjectScreenRect").mockReturnValue({
      x: 10,
      y: 450,
      width: 20,
      height: 20,
    });
    const { scene, root } = makeKit();
    root.y = 400;
    const kit = new DgKit(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
      undefined,
      { screenSpaceTapCenter: true },
    );
    const tap = kit.tap(0, 0, 12, 12, () => {});
    expect(tap.center()).toEqual({ x: 20, y: 460 });
  });

  it("uses screen-space tap centres when the shop interior band is offset", () => {
    vi.spyOn(touchButton, "interactiveObjectScreenRect").mockReturnValue({
      x: 10,
      y: 20,
      width: 30,
      height: 40,
    });
    const { scene, root } = makeKit();
    root.y = 400;
    const kit = new DgKit(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
      undefined,
      { screenSpaceTapCenter: true },
    );
    const tap = kit.tap(0, 0, 12, 12, () => {});
    expect(tap.center()).toEqual({ x: 25, y: 40 });
    vi.mocked(touchButton.interactiveObjectScreenRect).mockReturnValue(null);
    expect(tap.center()).toEqual({ x: tap.zone.x, y: tap.zone.y + 400 });
  });

  it("ignores button taps while disabled or hidden", () => {
    const onTap = vi.fn();
    const { kit } = makeKit();
    const btn = kit.button(100, 200, 120, 44, "Buy", "buy", null, onTap);
    const zone = fake(btn.tap.zone);

    zone.emit("pointerup");
    expect(onTap).toHaveBeenCalledTimes(1);

    btn.set({
      label: "Sold out",
      style: "sell",
      icon: "coins",
      x: 120,
      w: 100,
      enabled: false,
      visible: false,
    });
    zone.emit("pointerup");
    expect(onTap).toHaveBeenCalledTimes(1);

    btn.set({ enabled: true, visible: true, icon: null });
    zone.emit("pointerup");
    expect(onTap).toHaveBeenCalledTimes(2);
  });

  it("draws item tiles with rarity, badge, glow and selection", () => {
    const onTile = vi.fn();
    const { kit } = makeKit();
    const tile = kit.tile(40, 300, 64, onTile);
    const view: TileView = {
      icon: "sword",
      color: "#ff8800",
      badge: "3",
      glow: true,
    };

    tile.show(view, { selected: true });
    fake(tile.tap!.zone).emit("pointerup");
    expect(onTile).toHaveBeenCalledTimes(1);
    expect(fake(tile.badge!.obj).last("setText")).toEqual(["3"]);

    tile.show(null, { emptyIcon: "lock", dim: true });
    tile.setVisible(false);
    tile.setVisible(true);
    expect(fake(tile.badge!.obj).last("setText")).toEqual([""]);
  });

  it("builds a tile's level and info badges only when a view needs one", () => {
    const { kit, scene } = makeKit();
    const tile = kit.tile(40, 300, 64, null, { onInfo: () => undefined });
    const glyphs = () => scene.made("text").filter((t) => t.args[2] === "i");
    // An empty tile draws no level badge and no info badge.
    expect(tile.badge).toBeNull();
    expect(glyphs()).toHaveLength(0);
    tile.show({ icon: "sword", color: "#ff8800", badge: "" });
    expect(tile.badge).toBeNull();
    expect(glyphs()).toHaveLength(0);
    // A badge is built when one is actually drawn, and so is the info glyph.
    tile.show({ icon: "sword", color: "#ff8800", badge: "3" }, { info: true });
    expect(fake(tile.badge!.obj).last("setText")).toEqual(["3"]);
    expect(glyphs()).toHaveLength(1);
  });

  it("never resurrects the badge an empty view hid", () => {
    const { kit } = makeKit();
    const tile = kit.tile(40, 300, 64, null);
    tile.show({ icon: "sword", color: "#ff8800", badge: "3" });
    tile.show(null);
    expect(tile.badge!.obj.visible).toBe(false);
    // `setVisible` only touches a badge the current view draws.
    tile.setVisible(false);
    tile.setVisible(true);
    expect(tile.badge!.obj.visible).toBe(false);
  });

  it("keeps lazily built badges under the objects created after the tile", () => {
    const { kit, scene } = makeKit();
    const tile = kit.tile(40, 300, 64, null, { onInfo: () => undefined });
    // Stands in for the panel chrome (the detail card) built after the grid.
    const marker = kit.box(0, 0, 1, 1, { fill: "#000000" });
    tile.show({ icon: "sword", color: "#ff8800", badge: "3" }, { info: true });
    const info = scene.made("text").find((t) => t.args[2] === "i")!;
    const end = kit.root.getIndex(marker.g);
    expect(kit.root.getIndex(tile.badge!.obj)).toBeLessThan(end);
    expect(
      kit.root.getIndex(info as unknown as Phaser.GameObjects.GameObject),
    ).toBeLessThan(end);
  });

  it("falls back to vector art when the panel textures are missing", () => {
    const onClose = vi.fn();
    const { kit } = makeKit(false);
    const header = kit.header("Trader", onClose);
    fake(header.close.zone).emit("pointerup");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(kit.icon(0, 0, "coins", 20)).toBeNull();
  });
});

describe("DgKit helpers", () => {
  it("swaps icon frames, labels sections and toggles text glow", () => {
    const { scene, kit } = makeKit();
    kit.whenTitleFontReady(() => undefined);
    const img = kit.icon(10, 10, "coins", 20);
    expect(img).not.toBeNull();
    kit.setIcon(null, "coins", 20);
    kit.setIcon(img, "star", 20);
    expect(fake(img).last("setTexture")).toBeDefined();

    const section = kit.section(320);
    section.left.setText("GEAR");

    const text = fake(scene.made("text")[0]);
    setTextGlow(text as unknown as Phaser.GameObjects.Text, "#ffffff", true);
    expect(text.last("setShadow")).toEqual([0, 0, "#ffffff", 10, false, true]);
    setTextGlow(text as unknown as Phaser.GameObjects.Text, "#ffffff", false);
    expect(text.last("setShadow")).toEqual([0, 0, "#000000", 0, false, false]);
  });

  it("lays runs out to the right edge and hides the leftovers", () => {
    const scene = fakeScene();
    const addText = (
      scene.add as unknown as {
        text: (...args: unknown[]) => unknown;
      }
    ).text.bind(scene.add);
    const runs = [0, 1, 2].map(() => fake(addText(0, 0, "", {})));
    for (const [i, t] of runs.entries()) t.text = ["20 dmg", " · ", "extra"][i];
    layoutRuns(
      runs.map((t) => textLabel(t as unknown as Phaser.GameObjects.Text)),
      [{ text: "20 dmg" }, { text: " · " }],
      0,
      0,
      200,
      "#ffffff",
    );
    expect(runs[2]!.visible).toBe(false);
    fitText(runs[0] as unknown as Phaser.GameObjects.Text, "20 dmg", 200);
    expect(runs[0]!.last("setText")).toEqual(["20 dmg"]);
  });
});

/** Text stand-in for the lazy stat line (6 px per character). */
function statText(str: string) {
  return {
    text: str,
    visible: true,
    width: str.length * 6,
    x: 0,
    y: 0,
    setPosition(x: number, y: number) {
      this.x = x;
      this.y = y;
      return this;
    },
    setColor() {
      return this;
    },
    setFontStyle() {
      return this;
    },
    setVisible(v: boolean) {
      this.visible = v;
      return this;
    },
    setText(s: string) {
      this.text = s;
      this.width = s.length * 6;
      return this;
    },
  };
}

function statKit() {
  return {
    // No scene: `createCardLabel` falls back to this canvas stand-in.
    scene: {},
    text: (_x: number, _y: number, str: string) => statText(str),
  } as unknown as DgKit;
}

describe("statLine", () => {
  it("creates one run per part, however many a unique needs", () => {
    const line = statLine(statKit());
    const parts = Array.from({ length: 13 }, (_, i) => ({ text: `s${i} ` }));
    line.layout(parts, 0, 0, 10_000, "#ffffff");
    expect(line.runs).toHaveLength(13);
    expect(line.runs.every((r) => r.obj.visible)).toBe(true);
    expect(line.runs.map((r) => r.text)).toEqual(parts.map((p) => p.text));
  });

  it("keeps the readable head of the stat it ran out of room for", () => {
    const line = statLine(statKit());
    const parts = [
      { text: "+5 Armour" },
      { text: " · " },
      { text: "+10 Max HP" },
    ];
    // 54 px of armour, 18 of separator, then 48 px of the next stat.
    line.layout(parts, 0, 0, 120, "#ffffff");
    expect(line.runs[0]!.text).toBe("+5 Armour");
    expect(line.runs[1]!.text).toBe(" · ");
    // Its value and whole first word, cut before the tail of the stat.
    expect(line.runs[2]!.text).toBe("+10 Max…");
  });

  it("leaves only the ellipsis when the head of the stat would not read", () => {
    const line = statLine(statKit());
    const parts = [
      { text: "+5 Armour" },
      { text: " · " },
      { text: "+10 Max HP" },
    ];
    // 42 px of "+10 Max HP" trims to "+10 Ma…": half a word says nothing.
    line.layout(parts, 0, 0, 114, "#ffffff");
    expect(line.runs[2]!.text).toBe("…");
    expect(line.runs[2]!.obj.visible).toBe(true);
    // The marker takes the separator's place, so the line cannot read "· …".
    expect(line.runs[1]!.obj.visible).toBe(false);
    expect(line.runs[2]!.obj.x).toBe(line.runs[1]!.obj.x);
  });

  it("marks a full line with a spaced ellipsis when the next stat has no room", () => {
    const line = statLine(statKit());
    line.layout([{ text: "aaaa" }, { text: "bbbb" }], 0, 0, 24, "#ffffff");
    // "aaaa" fills the line exactly, so "bbbb" never starts: its slot says so,
    // with the space a separator would have taken so it cannot read as "aaaa…".
    expect(line.runs[1]!.text).toBe(" …");
    expect(line.runs[1]!.obj.visible).toBe(true);
    expect(line.runs[1]!.obj.x).toBe(24);
  });

  it("drops the dot in front of a bare ellipsis", () => {
    const line = statLine(statKit());
    const parts = [
      { text: "+5 Armour" },
      { text: " · " },
      { text: "+10 Max HP" },
    ];
    line.layout(parts, 0, 0, 114, "#ffffff");
    expect(line.runs[1]!.obj.visible).toBe(false);
    expect(line.runs[2]!.obj.visible).toBe(true);
  });

  it("never ends the line on a separator", () => {
    const line = statLine(statKit());
    line.layout(
      [{ text: "aaaa" }, { text: " · " }, { text: "bbbb" }],
      0,
      0,
      30,
      "#ffffff",
    );
    const last = line.runs.filter((r) => r.obj.visible).at(-1)!;
    expect(last.text).not.toMatch(/^[\s·]+$/);
  });

  it("hides every run when the line is cleared", () => {
    const line = statLine(statKit());
    line.layout([{ text: "aaaa" }], 0, 0, 100, "#ffffff");
    line.hide();
    expect(line.runs.every((r) => !r.obj.visible)).toBe(true);
  });
});

/**
 * Text stand-in with Phaser's measuring surface: half the font size per
 * character, so a width change is visible in the recorded writes.
 */
function styledText(str: string) {
  const t = {
    text: str,
    width: str.length * 6,
    style: {
      color: "#ffffff",
      fontStyle: "normal",
      fontSize: "12px",
      fontFamily: "Test",
      strokeThickness: 0,
      shadowColor: "#000000",
      shadowBlur: 0,
      shadowStroke: false,
      shadowFill: true,
    },
    letterSpacing: 0,
    padding: null as null,
    context: {
      font: "",
      measureCalls: 0,
      measureText(this: { font: string; measureCalls: number }, s: string) {
        const px = Number(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1]) || 12;
        this.measureCalls++;
        return { width: s.length * px * 0.5 };
      },
    },
    setTextCalls: [] as string[],
    colorWrites: 0,
    weightWrites: 0,
    shadowWrites: 0,
    setText(s: string) {
      // Phaser returns early on the same string, so only a change re-renders.
      if (s === this.text) return this;
      this.setTextCalls.push(s);
      this.text = s;
      this.width = s.length * 6;
      return this;
    },
    setColor(c: string) {
      this.colorWrites++;
      this.style.color = c;
      return this;
    },
    setFontStyle(s: string) {
      this.weightWrites++;
      this.style.fontStyle = s;
      return this;
    },
    setFontSize(px: number) {
      this.style.fontSize = `${px}px`;
      return this;
    },
    setShadow(
      _x: number,
      _y: number,
      color: string,
      blur: number,
      stroke: boolean,
      fill: boolean,
    ) {
      this.shadowWrites++;
      this.style.shadowColor = color;
      this.style.shadowBlur = blur;
      this.style.shadowStroke = stroke;
      this.style.shadowFill = fill;
      return this;
    },
  };
  return t;
}

const asText = (t: unknown) => t as unknown as Phaser.GameObjects.Text;

describe("fitText", () => {
  it("trims by measuring, so an unchanged label is written once", () => {
    const t = styledText("aaaaaaaaaaaa");
    fitText(asText(t), t.text, 40);
    // 5 letters + "…" = 36 px; the old loop wrote seven strings getting there.
    expect(t.text).toBe("aaaaa…");
    expect(t.setTextCalls).toEqual(["aaaaa…"]);

    // Same label again: the fit result is already on screen, nothing to write.
    fitText(asText(t), "aaaaaaaaaaaa", 40);
    expect(t.setTextCalls).toEqual(["aaaaa…"]);
  });

  it("measures nothing when the same label is fitted again", () => {
    const t = styledText("");
    fitText(asText(t), "aaaaaaaaaaaa", 40);
    expect(t.text).toBe("aaaaa…");
    const measured = t.context.measureCalls;
    expect(measured).toBeGreaterThan(0);

    fitText(asText(t), "aaaaaaaaaaaa", 40);
    expect(t.context.measureCalls).toBe(measured);

    // Text changed behind its back: the memo must not trust itself.
    t.setText("other");
    fitText(asText(t), "aaaaaaaaaaaa", 40);
    expect(t.text).toBe("aaaaa…");
    expect(t.context.measureCalls).toBeGreaterThan(measured);
  });

  it("counts letter spacing when measuring", () => {
    const t = styledText("");
    t.letterSpacing = 4;
    fitText(asText(t), "abcd", 30);
    // (k + 1) glyphs at 6 px plus k gaps at 4 px: 10k + 6 ≤ 30 → two letters.
    expect(t.text).toBe("ab…");
  });

  it("leaves a label that fits untouched in content", () => {
    const t = styledText("");
    fitText(asText(t), "short", 100);
    expect(t.text).toBe("short");
    expect(t.setTextCalls).toEqual(["short"]);
  });

  it("shrinks the font by measuring before trimming", () => {
    const t = styledText("");
    fitTextShrinking(asText(t), "abcdefghij", 40, 10);
    expect(t.style.fontSize).toBe("10px");
    expect(t.text).toBe("abcdefg…");
    t.setTextCalls.length = 0;
    fitTextShrinking(asText(t), "abcdefghij", 40, 10);
    expect(t.setTextCalls).toEqual([]);
  });
});

describe("text style cache", () => {
  it("skips identical writes and writes again after a direct one", () => {
    const t = styledText("x");
    setTextColor(asText(t), "#ffffff");
    setTextColor(asText(t), "#ffffff");
    expect(t.colorWrites).toBe(1);
    // Something else paints this Text without going through the helper.
    t.style.color = "#000000";
    setTextColor(asText(t), "#ffffff");
    expect(t.colorWrites).toBe(2);
  });

  it("re-weights and re-glows after a direct write", () => {
    const t = styledText("x");
    setTextFontStyle(asText(t), "bold");
    setTextFontStyle(asText(t), "bold");
    expect(t.weightWrites).toBe(1);
    t.style.fontStyle = "normal";
    setTextFontStyle(asText(t), "bold");
    expect(t.weightWrites).toBe(2);

    setTextGlow(asText(t), "#ff0000", true);
    setTextGlow(asText(t), "#ff0000", true);
    expect(t.shadowWrites).toBe(1);
    // A direct `setShadow` (different colour) leaves the cache stale.
    t.style.shadowColor = "#00ff00";
    setTextGlow(asText(t), "#ff0000", true);
    expect(t.shadowWrites).toBe(2);
    expect(t.style.shadowColor).toBe("#ff0000");

    // ...and a direct glow cleared is put back on.
    t.style.shadowBlur = 0;
    setTextGlow(asText(t), "#ff0000", true);
    expect(t.shadowWrites).toBe(3);
  });
});
