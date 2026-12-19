import { afterEach, describe, expect, it, vi } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import {
  BUFF_TILE_GAP,
  BUFF_TILE_PX,
  buffCapText,
  buffDurationText,
  buffEndingSoon,
  buffSeconds,
  buffStackText,
  buffStatusText,
  createTalentBuffBar,
  prewarmTalentBuffIcons,
  sortedBuffEntries,
  talentBuffBarLayout,
  talentBuffIconArt,
  type TalentBuffEntry,
} from "./talentBuffBar";

const entry = (
  id: string,
  patch: Partial<TalentBuffEntry> = {},
): TalentBuffEntry => ({
  id,
  label: id,
  icon: { sheet: "talent", name: "spears" },
  detail: `${id} detail`,
  ...patch,
});

/** Text objects whose latest `setText` wrote `value` and that are visible. */
const shownText = (scene: ReturnType<typeof fakeScene>, value: string) =>
  (scene.made("text") as FakeGameObject[]).filter(
    (t) => t.visible && t.last("setText")?.[0] === value,
  );

describe("talentBuffBar", () => {
  it("lays bare 33 px tiles out with an 8 px gap", () => {
    const layout = talentBuffBarLayout({ left: 20, top: 100 });
    expect(layout.tile).toBe(BUFF_TILE_PX);
    expect(layout.gap).toBe(BUFF_TILE_GAP);
    expect(layout.maxCells).toBe(8);
    // The duration line sits under the tile, so the strip is taller than one tile.
    expect(layout.height).toBeGreaterThan(BUFF_TILE_PX);
    // A row of tiles plus its duration line, then a gap before the next row.
    expect(layout.rowStride).toBeGreaterThan(layout.height);
  });

  it("sorts persistent buffs first, then the timed ones soonest-first", () => {
    expect(
      sortedBuffEntries([
        entry("ward", { remainingMs: 4000 }),
        entry("holdTheLine"),
        entry("grit", { remainingMs: 6000 }),
        entry("thunderousRebuke"),
        entry("armourStacks", { remainingMs: 2000 }),
      ]).map((e) => e.id),
    ).toEqual([
      "holdTheLine",
      "thunderousRebuke",
      "armourStacks",
      "ward",
      "grit",
    ]);
  });

  it("gives the current stack, never a fraction of the maximum", () => {
    expect(buffStackText(entry("a", { stacks: 3, stacksMax: 4 }))).toBe("3");
    expect(buffStackText(entry("b", { counter: { current: 2, max: 5 } }))).toBe(
      "2",
    );
    // Adaptive Armor stacks can land between ranks; one decimal still reads as
    // a count and never as "1.5/4".
    expect(buffStackText(entry("c", { stacks: 1.5, stacksMax: 3 }))).toBe(
      "1.5",
    );
    expect(buffStackText(entry("d"))).toBe("");
  });

  it("writes the duration as a bare number of whole seconds", () => {
    expect(buffDurationText(entry("a"))).toBe("");
    expect(buffDurationText(entry("b", { remainingMs: 4200 }))).toBe("5");
    expect(buffDurationText(entry("c", { remainingMs: 0 }))).toBe("");
  });

  it("draws 33 px tiles at the top-left without a separate plate object", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    expect(bar.layout).toMatchObject({ left: 20, top: 100, tile: 33 });
    bar.update([entry("holdTheLine"), entry("grit", { remainingMs: 6000 })]);

    // The black rounded backing is baked into the icon texture, not a chip
    // object behind the art.
    expect(
      (scene.made("graphics") as FakeGameObject[]).flatMap((g) =>
        g.callsTo("fillRoundedRect"),
      ),
    ).toEqual([]);
    const images = scene.made("image") as FakeGameObject[];
    expect(images).toHaveLength(2);
    expect(images[0]!.last("setDisplaySize")).toEqual([33, 33]);
    // Art is centred in its tile: 20 + 16.5, and 100 + 16.5.
    expect(images[0]!.last("setPosition")).toEqual([36.5, 116.5]);
    // The second tile sits one 33 px tile plus an 8 px gap to the right.
    expect(images[1]!.last("setPosition")).toEqual([77.5, 116.5]);
  });

  it("puts the stacks in the tile corner and the seconds underneath", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    bar.update([
      entry("armourStacks", {
        stacks: 3,
        stacksMax: 3,
        remainingMs: 5000,
      }),
    ]);
    const stack = shownText(scene, "3")[0]!;
    // Bottom-right, inside the art (origin 1,1 in the corner minus 1 px).
    expect(stack.last("setPosition")).toEqual([52, 132]);
    // The icon is created after the label, so the label must be lifted above
    // it or an opaque spell icon would hide the stack.
    const image = (scene.made("image") as FakeGameObject[])[0]!;
    expect(Number(stack.last("setDepth")?.[0])).toBeGreaterThan(
      Number(image.last("setDepth")?.[0]),
    );
    const seconds = shownText(scene, "5")[0]!;
    // Centred under the tile, in the gap below it.
    expect(seconds.last("setPosition")).toEqual([36.5, 136]);

    // A persistent buff has nothing to count down.
    const hold = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    hold.update([entry("holdTheLine", { stacks: 2 })]);
    expect(shownText(scene, "2")).toHaveLength(1);
  });

  it("uses spell art as it is and tints the gold silhouettes", () => {
    const scene = fakeScene({
      textures: ["talent_icons_48", "spell_icon_rend"],
    });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 0,
      top: 0,
    }));
    bar.update([
      entry("grit", { icon: { sheet: "spell", key: "spell_icon_rend" } }),
      entry("ward", {
        icon: { sheet: "talent", name: "templar-shield", tint: 0xf2c96b },
      }),
    ]);
    const images = scene.made("image") as FakeGameObject[];
    const keys = images.map((i) => i.args[2]);
    expect(keys).toContain("spell_icon_rend");
    expect(keys).toContain("talent_icons_48");
    const tints = images.map((i) => i.last("setTint")?.[0]);
    // The spell art keeps its own colour; the shield is gold.
    expect(tints).toContain(0xf2c96b);
  });

  it("writes the live numbers as count over maximum, then the seconds", () => {
    expect(buffStatusText(entry("a"))).toBe("");
    expect(buffStatusText(entry("b", { stacks: 3, stacksMax: 8 }))).toBe("3/8");
    expect(
      buffStatusText(entry("c", { counter: { current: 2, max: 5 } })),
    ).toBe("2/5");
    expect(
      buffStatusText(
        entry("d", { stacks: 1.5, stacksMax: 3, remainingMs: 4200 }),
      ),
    ).toBe("1.5/3 · 5s");
    expect(buffStatusText(entry("e", { remainingMs: 4200 }))).toBe("5s");
  });

  it("keeps two buffs in place while they are within half a second", () => {
    const order = (a: number, b: number) =>
      sortedBuffEntries([
        entry("grit", { remainingMs: a }),
        entry("ward", { remainingMs: b }),
      ]).map((e) => e.id);
    // A 200 ms gap is not worth moving a tile out from under a finger for…
    expect(order(2900, 2700)).toEqual(["grit", "ward"]);
    // …but once they are a bucket apart the more urgent buff takes the slot.
    expect(order(2900, 2300)).toEqual(["ward", "grit"]);
  });

  it("puts higher-priority buffs first, then uses urgency", () => {
    expect(
      sortedBuffEntries([
        entry("low", { priority: 0, remainingMs: 1000 }),
        entry("high", { priority: 5, remainingMs: 9000 }),
        entry("normal", { priority: 0, remainingMs: 2000 }),
      ]).map((e) => e.id),
    ).toEqual(["high", "low", "normal"]);
  });

  it("wraps onto a second row instead of hiding buffs behind an overflow tile", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    bar.update(
      Array.from({ length: 9 }, (_, i) =>
        entry(`b${i}`, { label: `Buff ${i}` }),
      ),
    );
    const images = scene.made("image") as FakeGameObject[];
    expect(images).toHaveLength(9);
    // The ninth buff starts a second row under the first tile.
    expect(images[8]!.last("setPosition")).toEqual([
      36.5,
      100 + bar.layout.rowStride + 16.5,
    ]);
    // No stand-in tile replaced a real buff.
    expect(shownText(scene, "+")).toHaveLength(0);
  });

  it("keeps wrapping into more rows when many buffs are live", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    bar.update(
      Array.from({ length: 17 }, (_, i) =>
        entry(`b${i}`, { label: `Buff ${i}` }),
      ),
    );
    const images = scene.made("image") as FakeGameObject[];
    expect(images).toHaveLength(17);
    expect(images[16]!.last("setPosition")).toEqual([
      36.5,
      100 + bar.layout.rowStride * 2 + 16.5,
    ]);
  });

  it("opens a second-row tile's tooltip and keeps it open on a tap in that row", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    bar.update(
      Array.from({ length: 9 }, (_, i) =>
        entry(`b${i}`, { label: `Buff ${i}` }),
      ),
    );
    const zones = (scene.made("zone") as FakeGameObject[]).filter(
      (z) => z.args[2] === BUFF_TILE_PX,
    );
    zones[8]!.emit("pointerdown");
    expect(shownText(scene, "Buff 8")).toHaveLength(1);
    scene.input.emit("pointerdown", {
      x: 60,
      y: 100 + bar.layout.rowStride + 10,
    });
    expect(shownText(scene, "Buff 8")).toHaveLength(1);
  });

  it("pulses a flagged tile in its last seconds and stops when the window passes", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    const flagged = (remainingMs: number) =>
      entry("ward", {
        label: "Ward",
        pulse: true,
        remainingMs,
        durationMs: 20_000,
      });
    // Still far from the end: no tween.
    bar.update([flagged(9000)]);
    expect(scene.tweenConfigs).toHaveLength(0);
    // Last three seconds: the tile pulses until it lapses.
    bar.update([flagged(2500)]);
    expect(scene.tweenConfigs).toHaveLength(1);
    expect(scene.tweenConfigs[0]).toMatchObject({
      alpha: 0.35,
      duration: 280,
      yoyo: true,
      repeat: -1,
    });
    const image = scene.made("image")[0]!;
    expect(scene.tweenConfigs[0]!.targets).toBe(image);
    // The pulse stops when the tile no longer needs it.
    bar.update([entry("grit", { remainingMs: 200, durationMs: 6000 })]);
    expect(scene.tweens.killTweensOf).toHaveBeenCalledWith(image);
    expect(image.last("setAlpha")).toEqual([1]);
    // A buff without the flag never pulses, however close the end is.
    bar.update([entry("grit", { remainingMs: 100, durationMs: 6000 })]);
    expect(scene.tweenConfigs).toHaveLength(1);
  });

  it("colours segmented detail numbers, or leaves them in the status gold", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    const segments = (text: string) => [
      { text: "Takes " },
      { text, value: true },
      { text: " more damage." },
    ];
    bar.update([
      entry("cursed", {
        label: "Cursed",
        detailSegments: segments("30%"),
        detailValueColor: "#ff4d4d",
      }),
      // A debuff with segments but no colour of its own falls back to gold.
      entry("grievous", { label: "Grievous", detailSegments: segments("50%") }),
    ]);
    const zones = scene.made("zone") as FakeGameObject[];
    const valueColour = (value: string) =>
      (scene.made("text") as FakeGameObject[])
        .filter((t) => t.visible && t.last("setText")?.[0] === value)
        .map((t) => t.last("setColor")?.[0]);

    zones[0]!.emit("pointerdown");
    // The plate's own zone is the one made after the strip's eight tiles.
    zones[8]!.emit("pointerdown");
    expect(valueColour("30%")).toEqual(["#ff4d4d"]);

    zones[1]!.emit("pointerdown");
    zones[8]!.emit("pointerdown");
    expect(valueColour("50%")).toEqual(["#f2c96b"]);
  });

  it("opens a buff's tooltip on its tile and dismisses it on a tap elsewhere", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    bar.update([
      entry("holdTheLine", { label: "Hold the Line", stacks: 2 }),
      entry("grit", { label: "Grit", stacks: 1, remainingMs: 6000 }),
    ]);
    const zones = scene.made("zone") as FakeGameObject[];
    const textShown = (value: string) =>
      (scene.made("text") as FakeGameObject[]).some(
        (t) => t.visible && t.last("setText")?.[0] === value,
      );

    zones[0]!.emit("pointerdown");
    expect(textShown("Hold the Line")).toBe(true);
    // The description is behind the expand chip, not in the first view.
    expect(textShown("holdTheLine detail")).toBe(false);

    // A tap on the strip itself keeps it up (and switches buffs).
    scene.input.emit("pointerdown", { x: 60, y: 110 });
    expect(textShown("Hold the Line")).toBe(true);
    zones[1]!.emit("pointerdown");
    expect(textShown("Grit")).toBe(true);

    // A tap on the plate body is not "elsewhere" either.
    scene.input.emit("pointerdown", { x: 70, y: 160 });
    expect(textShown("Grit")).toBe(true);

    // Anywhere else closes it.
    scene.input.emit("pointerdown", { x: 400, y: 700 });
    expect(textShown("Grit")).toBe(false);
  });

  it("moves the plate with its buff when the strip re-sorts", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    const plateX = () =>
      (scene.made("graphics") as FakeGameObject[])
        .find((g) => g.callsTo("fillRoundedRect").length > 0)!
        .last("fillRoundedRect")?.[0];
    // Soonest first: ward (4 s) then grit (9 s).
    bar.update([
      entry("grit", { label: "Grit", remainingMs: 9000 }),
      entry("ward", { label: "Ward", remainingMs: 4000 }),
    ]);
    (scene.made("zone") as FakeGameObject[])[1]!.emit("pointerdown");
    expect(plateX()).toBe(61);
    // Grit becomes the more urgent buff, so it takes the first tile.
    bar.update([
      entry("grit", { label: "Grit", remainingMs: 3000 }),
      entry("ward", { label: "Ward", remainingMs: 4000 }),
    ]);
    expect(plateX()).toBe(20);
  });

  it("re-reads the label when the buff changes in place", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    bar.update([entry("coin", { label: "Coin: heads", remainingMs: 8000 })]);
    (scene.made("zone") as FakeGameObject[])[0]!.emit("pointerdown");
    bar.update([entry("coin", { label: "Coin: tails", remainingMs: 8000 })]);
    const shown = (value: string) =>
      (scene.made("text") as FakeGameObject[]).some(
        (t) => t.visible && t.last("setText")?.[0] === value,
      );
    expect(shown("Coin: tails")).toBe(true);
    expect(shown("Coin: heads")).toBe(false);
  });

  it("taps only land on slots that hold a buff", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    // The plate hangs off the same scene; the strip's own tiles are the first
    // eight zones it makes.
    const zones = (scene.made("zone") as FakeGameObject[]).slice(0, 8);
    // No buffs yet: no invisible hand-cursor hotspot over the play area.
    expect(zones.every((z) => !z.visible)).toBe(true);
    bar.update([entry("grit", { remainingMs: 6000 })]);
    expect(zones.map((z) => z.visible)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    // Hiding and re-showing the HUD must not resurrect the empty slots.
    bar.setVisible(false);
    bar.setVisible(true);
    expect(zones[0]!.visible).toBe(true);
    expect(zones[1]!.visible).toBe(false);
  });

  it("closes the tooltip when the buff it names lapses", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    bar.update([entry("grit", { label: "Grit", remainingMs: 6000 })]);
    (scene.made("zone") as FakeGameObject[])[0]!.emit("pointerdown");
    const shown = () =>
      (scene.made("text") as FakeGameObject[]).some(
        (t) => t.visible && t.last("setText")?.[0] === "Grit",
      );
    expect(shown()).toBe(true);
    bar.update([]);
    expect(shown()).toBe(false);
  });

  it("resolves spell art only when the texture exists", () => {
    const scene = asScene(fakeScene({ textures: ["spell_icon_rend"] }));
    expect(
      talentBuffIconArt(scene, { sheet: "spell", key: "spell_icon_rend" }),
    ).toEqual({ key: "spell_icon_rend" });
    expect(
      talentBuffIconArt(scene, { sheet: "spell", key: "spell_icon_missing" }),
    ).toBeNull();
  });

  it("prewarms rounded art one icon per postrender", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const emits: Record<string, Array<() => void>> = {};
    const phaserScene = asScene({
      ...scene,
      events: {
        on: (ev: string, fn: () => void) => {
          if (!emits[ev]) emits[ev] = [];
          emits[ev]!.push(fn);
        },
        off: (ev: string, fn: () => void) => {
          const list = emits[ev];
          if (!list) return;
          const at = list.indexOf(fn);
          if (at >= 0) list.splice(at, 1);
        },
      },
    } as never);
    const stop = prewarmTalentBuffIcons(phaserScene, [
      { sheet: "talent", name: "armadillo" },
      { sheet: "talent", name: "spears" },
    ]);
    expect(emits.postrender).toHaveLength(1);
    const tick = () => emits.postrender![0]!();
    tick();
    tick();
    tick();
    expect(emits.postrender).toHaveLength(0);
    stop();
    // An empty warm list registers no frame hook at all.
    prewarmTalentBuffIcons(phaserScene, []);
    expect(emits.postrender).toHaveLength(0);
  });

  it("bakes a rounded black tile behind the art, so no mask filter is needed", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const frame = { width: 48, cutX: 48, cutY: 0, source: { image: {} } };
    const baked = new Set<string>();
    const addCanvas = vi.fn((key: string) => {
      baked.add(key);
      return { setFilter: vi.fn() };
    });
    Object.assign(scene.textures, {
      exists: (key: string) => key === "talent_icons_48" || baked.has(key),
      get: () => ({
        get: () => frame,
        has: () => true,
        add: () => undefined,
        setFilter: () => undefined,
      }),
      addCanvas,
    });
    const ctx = {
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      fillStyle: "",
      drawImage: vi.fn(),
    };
    const canvas = { width: 0, height: 0, getContext: () => ctx };
    vi.stubGlobal("document", { createElement: () => canvas });

    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 0,
      top: 0,
    }));
    bar.update([
      entry("ward", {
        icon: { sheet: "talent", name: "templar-shield", tint: 0xf2c96b },
      }),
    ]);
    // One 48 px bake with the tile's 6-in-33 corner share, drawn from the
    // atlas cell and cached under its own key.
    expect(addCanvas).toHaveBeenCalledWith(
      "buff_round_talent_icons_48:templar-shield",
      canvas,
    );
    expect(canvas.width).toBe(48);
    expect(ctx.fill).toHaveBeenCalledOnce();
    expect(ctx.fillStyle).toBe("#0c0a09");
    expect(ctx.drawImage).toHaveBeenCalledWith({}, 48, 0, 48, 48, 0, 0, 48, 48);
    const image = (scene.made("image") as FakeGameObject[])[0]!;
    expect(image.args[2]).toBe("buff_round_talent_icons_48:templar-shield");

    // The next update reuses the baked texture instead of baking again.
    bar.update([
      entry("ward", {
        icon: { sheet: "talent", name: "templar-shield", tint: 0xf2c96b },
        remainingMs: 3000,
      }),
    ]);
    expect(addCanvas).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("falls back to a letter until the art has loaded", () => {
    const scene = fakeScene();
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 0,
      top: 0,
    }));
    bar.update([entry("ward", { label: "Ward" })]);
    // An unchanged list keeps re-checking for the art; still no image yet.
    bar.update([entry("ward", { label: "Ward" })]);
    const glyphs = shownText(scene, "W");
    expect(glyphs).toHaveLength(1);
    expect(scene.made("image")).toHaveLength(0);
  });

  it("hides every tile when there is nothing to show or the HUD closes", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 0,
      top: 0,
    }));
    bar.update([entry("grit", { stacks: 2, remainingMs: 6000 })]);
    expect(shownText(scene, "2")).toHaveLength(1);
    bar.update([]);
    expect(
      (scene.made("text") as FakeGameObject[]).filter((t) => t.visible),
    ).toEqual([]);
    bar.update([entry("grit", { stacks: 2 })]);
    bar.setVisible(false);
    expect(
      (bar.roots as unknown as FakeGameObject[]).filter((r) => r.visible),
    ).toEqual([]);
    // An update while hidden rebuilds tiles but draws no ring.
    bar.update([
      entry("grit", { stacks: 2, remainingMs: 5000, durationMs: 10_000 }),
    ]);
    expect(
      (scene.made("graphics") as FakeGameObject[]).flatMap((g) =>
        g.callsTo("strokeCircle"),
      ),
    ).toEqual([]);
  });

  it("registers every object, including icons created after the build", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const registered: unknown[] = [];
    const bar = createTalentBuffBar(
      asScene(scene),
      () => ({ left: 0, top: 0 }),
      200,
      (go) => registered.push(go),
    );
    expect(registered).toEqual(expect.arrayContaining(bar.roots));
    expect(new Set(registered).size).toBe(registered.length);
    const before = registered.length;
    bar.update([entry("holdTheLine")]);
    expect(registered.length).toBeGreaterThan(before);
    expect(registered).toEqual(expect.arrayContaining(bar.roots));
    expect(
      (bar.roots as unknown as FakeGameObject[]).some(
        (r) => r.kind === "image",
      ),
    ).toBe(true);
  });
});

describe("buff text helpers", () => {
  it("rounds live seconds up and clamps a finished buff to zero", () => {
    expect(buffSeconds(undefined)).toBeUndefined();
    expect(buffSeconds(0)).toBe(0);
    expect(buffSeconds(-250)).toBe(0);
    expect(buffSeconds(1200)).toBe(2);
    expect(buffSeconds(1001)).toBe(2);
  });

  it("writes no duration for a buff that has no time left", () => {
    expect(buffDurationText(entry("a", { remainingMs: 0 }))).toBe("");
    expect(buffDurationText(entry("a"))).toBe("");
    expect(buffDurationText(entry("a", { remainingMs: 2500 }))).toBe("3");
  });

  it("writes no stack text when there are no stacks", () => {
    expect(buffStackText(entry("a"))).toBe("");
    expect(buffStackText(entry("a", { stacks: 0 }))).toBe("");
    expect(buffStackText(entry("a", { stacks: 2.5 }))).toBe("2.5");
    expect(buffStackText(entry("a", { counter: { current: 3, max: 8 } }))).toBe(
      "3",
    );
  });

  it("writes a bare count when the buff has no maximum", () => {
    expect(buffStatusText(entry("a", { stacks: 3 }))).toBe("3");
    expect(buffStatusText(entry("a", { stacks: 3, remainingMs: 4000 }))).toBe(
      "3 · 4s",
    );
    expect(buffStatusText(entry("a", { stacks: 0 }))).toBe("");
  });

  it("writes how many stacks or hits remain until the cap", () => {
    expect(buffCapText(entry("a"))).toBe("");
    expect(buffCapText(entry("a", { stacks: 3, stacksMax: 8 }))).toBe(
      "5 stacks to cap",
    );
    expect(buffCapText(entry("a", { stacks: 1.5, stacksMax: 3 }))).toBe(
      "1.5 stacks to cap",
    );
    expect(buffCapText(entry("a", { stacks: 2, stacksMax: 3 }))).toBe(
      "1 stack to cap",
    );
    expect(buffCapText(entry("a", { stacks: 3, stacksMax: 3 }))).toBe("at cap");
    expect(buffCapText(entry("a", { counter: { current: 2, max: 5 } }))).toBe(
      "3 hits to cap",
    );
    expect(
      buffCapText(entry("a", { stacks: 1, stacksMax: 3, unit: "charge" })),
    ).toBe("2 charges to cap");
    expect(
      buffCapText(entry("a", { stacks: 2, stacksMax: 3, unit: "charge" })),
    ).toBe("1 charge to cap");
  });

  it("marks harmful tiles with a coloured edge", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    bar.update([
      entry("grit", { category: "buff" }),
      entry("chilled", { category: "debuff" }),
      entry("stunned", { category: "affliction" }),
    ]);
    const styles = (scene.made("graphics") as FakeGameObject[]).flatMap((g) =>
      g.callsTo("lineStyle"),
    );
    // Buffs keep the plain tile; debuffs get red and afflictions violet.
    expect(styles.some((call) => call[1] === 0xe05a4a)).toBe(true);
    expect(styles.some((call) => call[1] === 0xb894ff)).toBe(true);
    const edges = (scene.made("graphics") as FakeGameObject[]).flatMap((g) =>
      g.callsTo("strokeRoundedRect"),
    );
    expect(edges).toHaveLength(2);
  });

  it("drains a thin ring around a timed tile every frame", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    bar.update([
      entry("ward", { remainingMs: 3000, durationMs: 10_000 }),
      entry("persistent"),
    ]);
    const graphs = scene.made("graphics") as FakeGameObject[];
    const tracks = () => graphs.flatMap((g) => g.callsTo("strokeCircle"));
    const arcs = () => graphs.flatMap((g) => g.callsTo("arc"));
    expect(tracks()).toHaveLength(1);
    // A tile with no full window has no ring at all. The timed tile is the
    // second one (the persistent entry sorts first).
    const [x, y, r] = tracks()[0]!;
    expect(x).toBeCloseTo(20 + (BUFF_TILE_PX + 8) * 1 + BUFF_TILE_PX / 2, 5);
    expect(y).toBeCloseTo(100 + BUFF_TILE_PX / 2, 5);
    expect(r).toBeGreaterThan(BUFF_TILE_PX / 2);
    expect(arcs()).toHaveLength(1);
    expect(arcs()[0]?.[0]).toBe(x);
    expect(arcs()[0]?.[1]).toBe(y);
    expect(arcs()[0]?.[2]).toBe(r);
    expect(arcs()[0]?.[4]).toBeCloseTo(-Math.PI / 2 + Math.PI * 2 * 0.3, 6);

    // The whole-second label is unchanged, but the ring still redraws.
    bar.update([
      entry("ward", { remainingMs: 2000, durationMs: 10_000 }),
      entry("persistent"),
    ]);
    expect(tracks()).toHaveLength(2);
    expect(arcs()).toHaveLength(2);
    expect(arcs()[1]?.[4]).toBeCloseTo(-Math.PI / 2 + Math.PI * 2 * 0.2, 6);

    // Zero remaining time keeps the track but draws no filled arc.
    bar.update([
      entry("ward", { remainingMs: 0, durationMs: 10_000 }),
      entry("persistent"),
    ]);
    expect(tracks()).toHaveLength(3);
    expect(arcs()).toHaveLength(2);
  });

  it("draws no ring without a positive full duration", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 0,
      top: 0,
    }));
    bar.update([
      entry("no-duration", { remainingMs: 5000 }),
      entry("zero-duration", { remainingMs: 5000, durationMs: 0 }),
    ]);
    const tracks = (scene.made("graphics") as FakeGameObject[]).flatMap((g) =>
      g.callsTo("strokeCircle"),
    );
    expect(tracks).toEqual([]);
  });

  it("shows the stacks to cap in the expanded tooltip", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 20,
      top: 100,
    }));
    bar.update([
      entry("loadedDeck", {
        label: "Loaded Deck",
        detail: "Each kill loads a card",
        stacks: 3,
        stacksMax: 52,
      }),
    ]);
    const zones = scene.made("zone") as FakeGameObject[];
    zones[0]!.emit("pointerdown");
    zones[8]!.emit("pointerdown");
    expect(
      shownText(scene, "Each kill loads a card · 49 stacks to cap"),
    ).toHaveLength(1);
  });

  it("flags ending soon only for flagged buffs near their end", () => {
    expect(buffEndingSoon(entry("a", { remainingMs: 500 }))).toBe(false);
    expect(buffEndingSoon(entry("a", { pulse: true, remainingMs: 9000 }))).toBe(
      false,
    );
    // A 20 s window pulses in its last 3 s.
    expect(
      buffEndingSoon(
        entry("a", { pulse: true, remainingMs: 2500, durationMs: 20_000 }),
      ),
    ).toBe(true);
    // A short 3 s window scales to its last 0.75 s.
    expect(
      buffEndingSoon(
        entry("a", { pulse: true, remainingMs: 1000, durationMs: 3000 }),
      ),
    ).toBe(false);
    expect(
      buffEndingSoon(
        entry("a", { pulse: true, remainingMs: 600, durationMs: 3000 }),
      ),
    ).toBe(true);
    // No duration at all falls back to the 3 s window.
    expect(buffEndingSoon(entry("a", { pulse: true, remainingMs: 2500 }))).toBe(
      true,
    );
    expect(
      buffEndingSoon(
        entry("a", { pulse: true, remainingMs: 2500, durationMs: 0 }),
      ),
    ).toBe(true);
    // A lapsed or zero-time buff has nothing to pulse.
    expect(buffEndingSoon(entry("a", { pulse: true, remainingMs: 0 }))).toBe(
      false,
    );
  });
});
