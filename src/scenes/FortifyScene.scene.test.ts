import type Phaser from "phaser";
import type { SaveGame } from "../core/save/saveTypes";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FortifyScene } from "./FortifyScene";
import type { TownScene } from "./TownScene";
import { getDataStore, peekSave } from "../core/registryKeys";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import { fortifyCardView } from "./fortify/fortifySceneView";
import { defenseFieldTiles } from "../config/defense";
import { rockReservedTiles, tileKey } from "../structures/placement";
import { applyDefenseMapFixture } from "../test/defenseMapFixture";
import { getStructuresConfig } from "../structures/structuresConfig";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { tapTown, waitForScene } from "../test/scene/sceneFlow";

const YARD_ID = "town-building-town_special_gravewright_yard";

function freeTileOnRow(row: number, skip: number[] = []): number {
  const reserved = rockReservedTiles();
  for (let x = 0; x < defenseFieldTiles().cols; x++) {
    if (!skip.includes(x) && !reserved.has(tileKey(x, row))) return x;
  }
  throw new Error("no free tile");
}

describe("FortifyScene (real Phaser)", () => {
  let boot: TownBoot;
  let town: TownScene;
  let fortify: FortifyScene;
  const h = () => boot.h;

  beforeAll(async () => {
    seedMathRandom(4);
    const night = getStructuresConfig().yardUnlockNight;
    boot = await bootToTown({
      save: (s) => ({
        ...s,
        night,
        gold: 200,
        materials: { stone: 1, mortar: 1, resin: 1 },
        buildings: { ...s.buildings, yard: 0 },
      }),
    });
    town = boot.town;
    await h().stepUntil(
      () => isTownReachableReady(h().game, getDataStore(town.registry)),
      { maxFrames: 3000 },
    );
    // The shipped default map is open; these placement checks need the rocky
    // fixture layout (rocks at 4,2 and 4,8). Apply it after the prefetch has
    // loaded and applied the shipped data, so it is not overwritten.
    applyDefenseMapFixture();
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("the plot builds the Yard on tap, then opens Fortify", async () => {
    tapTown(h(), town, YARD_ID);
    h().step(2);
    expect(peekSave(town.registry)?.buildings.yard).toBe(1);
    const yardCost = getDataStore(town.registry).buildings.yard!
      .costByLevel[0]!;
    expect(peekSave(town.registry)?.gold).toBe(200 - yardCost);
    tapTown(h(), town, YARD_ID);
    fortify = await waitForScene<FortifyScene>(h(), "TownFortify");
    await h().stepUntil(() => fortify.e2eIsOpen(), { maxFrames: 600 });
    expect(fortify.e2eState().yardLevel).toBe(1);
    expect(town.scene.isPaused()).toBe(true);
  });

  it("builds a palisade with a real pointer tap and spends gold", () => {
    const tapTargets = fortify.e2eGetUiTapTargets();
    expect(Object.keys(tapTargets)).toEqual(
      expect.arrayContaining(["close", "palette:palisade"]),
    );
    const t = tapTargets["palette:palisade"]!;
    h().tap(t.x, t.y);
    expect(fortify.e2eState().armed).toBe("palisade");

    const tx = freeTileOnRow(6);
    const p = fortify.e2eTileScreenPoint(tx, 6);
    h().tap(p.x, p.y);
    const s = fortify.e2eState();
    expect(s.structures).toHaveLength(1);
    expect(s.structures[0]).toMatchObject({
      typeId: "palisade",
      tileX: tx,
      tileY: 6,
    });
    const cost = getStructuresConfig().types.palisade.levels[0]!.cost;
    const yardCost = getDataStore(town.registry).buildings.yard!
      .costByLevel[0]!;
    expect(s.gold).toBe(200 - yardCost - cost);
    // Persisted through Town's registry save.
    expect(peekSave(town.registry)?.defense.structures).toHaveLength(1);
  });

  it("marks unbuildable tiles and shows a red ghost with the reason over them", () => {
    // Palisade still armed from the previous test.
    expect(fortify.e2eState().armed).toBe("palisade");
    expect(fortify.e2eState().blockedTiles).toBeGreaterThan(0);
    const rock = [...rockReservedTiles()].find((k) => {
      const y = Math.floor(k / 1000);
      return y >= 2 && y <= 9;
    })!;
    fortify.e2eHoverTile(rock % 1000, Math.floor(rock / 1000));
    expect(fortify.e2eState().ghost).toMatchObject({
      problem: "rock",
      label: "Blocked by a rock",
    });
    const free = freeTileOnRow(6, [fortify.e2eState().structures[0]!.tileX]);
    fortify.e2eHoverTile(free, 6);
    expect(fortify.e2eState().ghost).toMatchObject({
      tileX: free,
      tileY: 6,
      problem: null,
      label: null,
    });
    // A refused tap keeps the ghost on the tile it aimed at (touch has no hover).
    fortify.e2eTapTile(rock % 1000, Math.floor(rock / 1000));
    expect(fortify.e2eState().ghost?.problem).toBe("rock");
  });

  it("refuses a tile outside the band and keeps gold", () => {
    const before = fortify.e2eState().gold;
    fortify.e2eTapTile(
      freeTileOnRow(6, [fortify.e2eState().structures[0]!.tileX]),
      0,
    );
    expect(fortify.e2eState().gold).toBe(before);
    expect(fortify.e2eState().structures).toHaveLength(1);
    expect(fortify.e2eState().hint).toMatch(/edge/i);
  });

  it("selects, moves and sells", () => {
    const first = fortify.e2eState().structures[0]!;
    fortify.e2eArm(null);
    fortify.e2eTapTile(first.tileX, first.tileY);
    expect(fortify.e2eState().selected).toBe(first.uid);
    const targets = fortify.e2eGetUiTapTargets();
    const goldBefore = fortify.e2eState().gold;
    h().tap(targets.sell!.x, targets.sell!.y);
    expect(fortify.e2eState().structures).toHaveLength(0);
    expect(fortify.e2eState().gold).toBeGreaterThan(goldBefore);
  });

  it("the Sandbox has everything unlocked and free, and never touches the base", () => {
    expect(fortify.e2eGetUiTapTargets()["palette:ballista"]).toBeUndefined(); // Yard 1
    const goldBefore = fortify.e2eState().gold;
    const mode = fortify.e2eGetUiTapTargets().mode!;
    h().tap(mode.x, mode.y);
    expect(fortify.e2eSandbox().open).toBe(true);
    expect(fortify.e2eGetUiTapTargets()["palette:ballista"]).toBeDefined();
    fortify.e2eArm("ballista");
    fortify.e2eTapTile(6, 12);
    expect(fortify.e2eState().structures).toHaveLength(1);
    const sb = fortify.e2eSandbox();
    expect(sb.layouts).toHaveLength(1);
    expect(sb.layouts[0]?.structures).toEqual([
      { typeId: "ballista", tileX: 6, tileY: 12, level: 1 },
    ]);
    expect(sb.baseStructures).toHaveLength(0);
    expect(peekSave(town.registry)?.defense.structures).toHaveLength(0);
    expect(peekSave(town.registry)?.gold).toBe(goldBefore);

    // Back to the base: its (empty) layout, Yard 1 palette again.
    const back = fortify.e2eGetUiTapTargets().mode!;
    h().tap(back.x, back.y);
    expect(fortify.e2eSandbox().open).toBe(false);
    expect(fortify.e2eState().structures).toHaveLength(0);
    expect(fortify.e2eGetUiTapTargets()["palette:ballista"]).toBeUndefined();
    expect(peekSave(town.registry)?.defense.layouts).toHaveLength(1);
  });

  it("the layouts manager: new, copy, rename, select, edit, delete and clear all", () => {
    const tap = (name: string) => {
      const t = fortify.e2eGetUiTapTargets()[name];
      expect(t, name).toBeDefined();
      h().tap(t!.x, t!.y);
      h().step(2);
    };
    const layouts = () => fortify.e2eSandbox().layouts;
    const call = (name: string) => tap(`layouts:${name}`);
    const typeName = (name: string) => {
      tap("rename:clear");
      for (const ch of name) tap(`rename:key:${ch.toLowerCase()}`);
    };
    {
      tap("mode");
      expect(fortify.e2eSandbox().open).toBe(true);
      tap("copy-base"); // the open layout takes the (empty) base
      tap("clear");
      expect(layouts()[0]?.structures).toHaveLength(0);

      tap("layouts");
      expect(fortify.e2eSandbox().panelOpen).toBe(true);
      expect(fortify.e2eGetUiTapTargets()["layouts:row:l1"]).toBeDefined();
      call("new");
      expect(layouts()).toHaveLength(2);
      call("copy");
      expect(layouts()).toHaveLength(3);
      // Rename types into the in-game keyboard.
      tap(`layouts:row:${layouts()[2]!.id}`);
      call("rename");
      expect(Object.keys(fortify.e2eGetUiTapTargets())).toContain("rename:ok");
      typeName("Maze");
      tap("rename:ok");
      expect(layouts().some((l) => l.name === "Maze")).toBe(true);
      // Hardware keys type, delete, save and cancel too.
      tap(`layouts:row:${layouts()[2]!.id}`);
      call("rename");
      const keys = fortify.input.keyboard!;
      const press = (key: string) => keys.emit("keydown", { key });
      tap("rename:clear");
      press("a");
      press("b");
      press("Backspace");
      press("Shift");
      press("Enter");
      expect(layouts().some((l) => l.name === "a")).toBe(true);
      call("rename");
      press("Escape");
      tap(`layouts:row:${layouts()[2]!.id}`);
      call("rename");
      tap("rename:clear");
      for (let i = 0; i < 40; i++) press("z"); // clamped to the name limit
      press("Enter");
      expect(Math.max(...layouts().map((l) => l.name.length))).toBe(
        getStructuresConfig().layoutNameMaxLen,
      );
      tap(`layouts:row:${layouts()[2]!.id}`);
      call("rename");
      tap("rename:clear");
      for (const ch of "Maze") press(ch);
      press("Enter");
      expect(layouts().some((l) => l.name === "Maze")).toBe(true);
      // Cancel keeps the name.
      call("rename");
      typeName("Nope");
      tap("rename:back");
      tap("rename:space");
      tap("rename:shift");
      tap("rename:cancel");
      expect(layouts().some((l) => l.name.startsWith("Nope"))).toBe(false);
      expect(layouts()).toHaveLength(3);

      // B9: leaving the Sandbox and coming back reopens the picked layout.
      const third = layouts()[2]!.id;
      tap(`layouts:row:${third}`);
      call("edit");
      expect(fortify.e2eSandbox().layoutId).toBe(third);
      tap("mode");
      expect(fortify.e2eSandbox().open).toBe(false);
      tap("mode");
      expect(fortify.e2eSandbox().layoutId).toBe(third);
      tap("layouts");

      // Select the first row and edit it: the editor switches to that layout.
      const first = layouts()[0]!.id;
      tap(`layouts:row:${first}`);
      call("edit");
      expect(fortify.e2eSandbox().layoutId).toBe(first);
      expect(fortify.e2eSandbox().panelOpen).toBe(false);

      // Delete and Clear all need a second press.
      tap("layouts");
      call("delete");
      expect(layouts()).toHaveLength(3);
      call("delete");
      expect(layouts()).toHaveLength(2);
      call("clear-all");
      expect(layouts()).toHaveLength(2);
      call("clear-all");
      expect(layouts()).toHaveLength(0);
      expect(fortify.e2eSandbox().open).toBe(false);
      expect(peekSave(town.registry)?.defense.structures).toHaveLength(0);
    }
  });

  it("a panel closing on release never presses the control underneath", () => {
    const tap = (name: string) => {
      const t = fortify.e2eGetUiTapTargets()[name];
      expect(t, name).toBeDefined();
      h().tap(t!.x, t!.y);
      h().step(2);
    };
    tap("mode");
    fortify.e2eArm("palisade");
    fortify.e2eTapTile(freeTileOnRow(6), 6);
    fortify.e2eArm(null);
    const count = () => fortify.e2eState().structures.length;
    const uiRoot = (
      fortify as unknown as { ui: { root: { visible: boolean } } }
    ).ui.root;
    const before = count();
    expect(before).toBeGreaterThan(0);
    tap("layouts");
    expect(uiRoot.visible).toBe(false);
    // Closing, and Rename's Cancel, share their spot with Clear / controls below.
    tap("layouts:close");
    expect(uiRoot.visible).toBe(true);
    expect(count()).toBe(before);
    tap("layouts");
    expect(uiRoot.visible).toBe(false);
    tap(`layouts:row:${fortify.e2eSandbox().layouts[0]!.id}`);
    tap("layouts:rename");
    tap("rename:cancel");
    expect(fortify.e2eSandbox().panelOpen).toBe(true);
    expect(uiRoot.visible).toBe(false);
    tap("layouts:close");
    expect(uiRoot.visible).toBe(true);
    expect(count()).toBe(before);
    tap("mode");
  });

  it("ignores main controls while the layouts panel is on top", () => {
    const ui = (
      fortify as unknown as {
        ui: {
          routeBtn: {
            label: { text: string };
            tap: { zone: { emit(event: string): void } };
          };
        };
      }
    ).ui;
    const tap = (name: string) => {
      const t = fortify.e2eGetUiTapTargets()[name];
      expect(t, name).toBeDefined();
      h().tap(t!.x, t!.y);
      h().step(2);
    };
    tap("mode");
    const label = ui.routeBtn.label.text;
    tap("layouts");
    ui.routeBtn.tap.zone.emit("pointerup");
    expect(ui.routeBtn.label.text).toBe(label);
    tap("layouts:close");
    expect(fortify.e2eSandbox().panelOpen).toBe(false);
    tap("mode");
  });

  it("upgrades a structure's tier, gated by the Yard level", () => {
    type Inner = {
      ctl: { save: SaveGame; replaceSave(s: SaveGame): void };
      refresh(): void;
    };
    const inner = fortify as unknown as Inner;
    const tx = freeTileOnRow(6);
    // The wall type needs Yard L2 to build; drop back to L1 to test tier gating.
    let targets = fortify.e2eGetUiTapTargets();
    h().tap(targets.yard!.x, targets.yard!.y);
    expect(fortify.e2eState().yardLevel).toBe(2);
    fortify.e2eArm("wall");
    fortify.e2eTapTile(tx, 6);
    fortify.e2eArm(null);
    inner.ctl.replaceSave({
      ...inner.ctl.save,
      buildings: { ...inner.ctl.save.buildings, yard: 1 },
    });
    inner.refresh();
    fortify.e2eTapTile(tx, 6);
    targets = fortify.e2eGetUiTapTargets();
    expect(targets.upgrade).toBeDefined();
    h().tap(targets.upgrade!.x, targets.upgrade!.y);
    expect(fortify.e2eState().hint).toMatch(/Yard L2/);
    expect(
      fortify.e2eState().structures.find((s) => s.tileX === tx && s.tileY === 6)
        ?.level,
    ).toBe(1);

    h().tap(targets.yard!.x, targets.yard!.y);
    expect(fortify.e2eState().yardLevel).toBe(2);
    targets = fortify.e2eGetUiTapTargets();
    const gold = fortify.e2eState().gold;
    h().tap(targets.upgrade!.x, targets.upgrade!.y);
    expect(fortify.e2eState().structures[0]?.level).toBe(2);
    expect(fortify.e2eState().gold).toBe(
      gold - getStructuresConfig().types.wall.levels[1]!.cost,
    );
  });

  it("a drag moves a structure to a valid tile only, and the card buttons act", () => {
    type P = Phaser.Input.Pointer;
    type Inner = {
      ctl: { save: SaveGame; replaceSave(s: SaveGame): void };
      refresh(): void;
      onDown(p: P): void;
      onMove(p: P): void;
      onUp(p: P): void;
      downLayer: string;
    };
    const inner = fortify as unknown as Inner;
    const press = (name: string) => {
      const t = fortify.e2eGetUiTapTargets()[name];
      expect(t, name).toBeDefined();
      h().tap(t!.x, t!.y);
    };
    const first = () => fortify.e2eState().structures[0]!;
    const ptr = fortify.input.activePointer;
    const drag = (from: [number, number], to: [number, number]): void => {
      const a = fortify.e2eTileScreenPoint(from[0], from[1]);
      const b = fortify.e2eTileScreenPoint(to[0], to[1]);
      ptr.x = a.x;
      ptr.y = a.y;
      Object.defineProperty(ptr, "isDown", { value: true, configurable: true });
      inner.onDown(ptr);
      ptr.x = b.x;
      ptr.y = b.y;
      inner.onMove(ptr);
      inner.onUp(ptr);
      Object.defineProperty(ptr, "isDown", {
        value: false,
        configurable: true,
      });
    };
    inner.downLayer = "main";
    expect(fortify.e2eState().selected).toBe(first().uid);

    // Dragging the structure onto a free tile moves it there (no Move button).
    expect(fortify.e2eGetUiTapTargets().move).toBeUndefined();
    const gold = fortify.e2eState().gold;
    const to = freeTileOnRow(7);
    drag([first().tileX, 6], [to, 7]);
    expect(first().tileX).toBe(to);
    expect(first().tileY).toBe(7);
    expect(fortify.e2eState().gold).toBe(gold);

    // A drop outside the build band is refused: it stays on its tile.
    drag([to, 7], [to, 0]);
    expect(first().tileX).toBe(to);
    expect(first().tileY).toBe(7);
    expect(fortify.e2eState().hint).toMatch(/edge/i);
    press("done");
    expect(fortify.e2eState().selected).toBeNull();

    // Repair one: wear it down, select it, then the card's own Repair button.
    const max = getStructuresConfig().types.wall.levels[1]!.hp;
    const wearTo = (hp: number): void => {
      const s = inner.ctl.save;
      inner.ctl.replaceSave({
        ...s,
        gold: 500,
        defense: {
          ...s.defense,
          structures: s.defense.structures.map((st) => ({ ...st, hp })),
        },
      });
      inner.refresh();
    };
    wearTo(10);
    fortify.e2eTapTile(to, 7);
    const goldBefore = fortify.e2eState().gold;
    press("repair-one");
    expect(first().hp).toBe(max);
    expect(fortify.e2eState().gold).toBeLessThan(goldBefore);

    // A short purse greys the same button out: a tap leaves HP and gold alone.
    press("done");
    wearTo(10);
    const short = inner.ctl.save;
    inner.ctl.replaceSave({ ...short, gold: 1 });
    inner.refresh();
    fortify.e2eTapTile(to, 7);
    press("repair-one");
    expect(first().hp).toBe(10);
    expect(fortify.e2eState().gold).toBe(1);

    // Repair all: wear it down again, then the header button restores it.
    press("done");
    wearTo(10);
    press("repair");
    expect(first().hp).toBe(max);

    // Rebuild a ruin, then sell it.
    const ruined = inner.ctl.save;
    inner.ctl.replaceSave({
      ...ruined,
      gold: 500,
      defense: {
        ...ruined.defense,
        structures: ruined.defense.structures.map((st) => ({
          ...st,
          hp: 0,
          ruined: true,
        })),
      },
    });
    inner.refresh();
    fortify.e2eTapTile(to, 7);
    press("rebuild");
    expect(first().ruined).not.toBe(true);
    expect(first().hp).toBeGreaterThan(0);
    press("sell");
    expect(fortify.e2eState().structures).toHaveLength(0);

    // A wide structure grabbed off its anchor keeps the grab offset: the ghost
    // is anchored where it was grabbed, and releasing back on that tile is a
    // no-op instead of shifting it by the corner it was held by.
    const open = inner.ctl.save;
    inner.ctl.replaceSave({
      ...open,
      gold: 500,
      buildings: { ...open.buildings, yard: 3 },
    });
    inner.refresh();
    fortify.e2eArm("ballista");
    let spot: [number, number] | null = null;
    for (let y = 2; y <= 4 && !spot; y++) {
      for (let x = 0; x < defenseFieldTiles().cols - 1 && !spot; x++) {
        fortify.e2eTapTile(x, y);
        if (fortify.e2eState().structures.length === 1) spot = [x, y];
      }
    }
    expect(spot).not.toBeNull();
    fortify.e2eArm(null);
    const [sx, sy] = spot!;
    const held = fortify.e2eTileScreenPoint(sx + 1, sy + 1);
    const away = fortify.e2eTileScreenPoint(sx + 3, sy + 1);
    ptr.x = held.x;
    ptr.y = held.y;
    Object.defineProperty(ptr, "isDown", { value: true, configurable: true });
    inner.onDown(ptr);
    ptr.x = away.x;
    ptr.y = away.y;
    inner.onMove(ptr);
    expect(fortify.e2eState().ghost).toMatchObject({
      tileX: sx + 2,
      tileY: sy,
    });
    ptr.x = held.x;
    ptr.y = held.y;
    inner.onMove(ptr);
    inner.onUp(ptr);
    Object.defineProperty(ptr, "isDown", {
      value: false,
      configurable: true,
    });
    expect(first()).toMatchObject({ tileX: sx, tileY: sy });
    press("sell");
    expect(fortify.e2eState().structures).toHaveLength(0);
  });

  it("shows trap and turret cards, follows hover and pans on drag", () => {
    type P = Phaser.Input.Pointer;
    type Inner = {
      ctl: Parameters<typeof fortifyCardView>[0];
      onDown(p: P): void;
      onMove(p: P): void;
      onUp(p: P): void;
      previewTile: { tileX: number; tileY: number } | null;
      dragging: boolean;
      worldCam: Phaser.Cameras.Scene2D.Camera;
    };
    const inner = fortify as unknown as Inner;
    const place = (type: "spike_trap" | "arrow_turret", row: number) => {
      const before = fortify.e2eState().structures.length;
      const tx = freeTileOnRow(row);
      fortify.e2eArm(type);
      fortify.e2eTapTile(tx, row);
      fortify.e2eArm(null);
      const list = fortify.e2eState().structures;
      expect(list, type).toHaveLength(before + 1);
      return list[list.length - 1]!;
    };
    // Spike traps are wall-mounted: stand a palisade just above the trap tile.
    const spikeX = freeTileOnRow(8);
    fortify.e2eArm("palisade");
    fortify.e2eTapTile(spikeX, 7);
    fortify.e2eArm(null);
    const trap = place("spike_trap", 8);
    const turret = place("arrow_turret", 9);
    expect(fortifyCardView(inner.ctl, trap, false).detail).toMatch(
      /Uses \d+\/\d+/,
    );
    expect(fortifyCardView(inner.ctl, turret, false).detail).toMatch(
      /dmg · \d+ dps/,
    );

    // Hover with an armed type moves the range preview.
    fortify.e2eArm("arrow_turret");
    const ptr = fortify.input.activePointer;
    const at = fortify.e2eTileScreenPoint(2, 7);
    ptr.x = at.x;
    ptr.y = at.y;
    Object.defineProperty(ptr, "isDown", { value: false, configurable: true });
    inner.onMove(ptr);
    expect(inner.previewTile).toEqual({ tileX: 2, tileY: 7 });
    fortify.e2eArm(null);

    // A drag pans instead of tapping; a tap off the field is ignored.
    const n = fortify.e2eState().structures.length;
    Object.defineProperty(ptr, "isDown", { value: true, configurable: true });
    inner.onMove(ptr); // no drag started yet
    inner.onDown(ptr);
    const y0 = inner.worldCam.midPoint.y;
    ptr.y += 120;
    inner.onMove(ptr);
    expect(inner.dragging).toBe(true);
    expect(inner.worldCam.midPoint.y).not.toBe(y0);
    inner.onUp(ptr);
    expect(fortify.e2eState().structures).toHaveLength(n);
    fortify.e2eTapTile(-1, 3);
    fortify.e2eTapTile(0, 9999);
    expect(fortify.e2eState().structures).toHaveLength(n);
    Object.defineProperty(ptr, "isDown", { value: false, configurable: true });
  });

  it("a release outside the field ends a structure drag where it is", () => {
    type P = Phaser.Input.Pointer;
    type Inner = {
      ctl: { movingUid: string | null };
      downLayer: string;
      onDown(p: P): void;
      onMove(p: P): void;
    };
    const inner = fortify as unknown as Inner;
    inner.downLayer = "main";
    // Build on row 5, which no other test uses, at the first free tile.
    const before = fortify.e2eState().structures.length;
    fortify.e2eArm("palisade");
    for (let x = 0; x < defenseFieldTiles().cols; x++) {
      fortify.e2eTapTile(x, 5);
      if (fortify.e2eState().structures.length > before) break;
    }
    fortify.e2eArm(null);
    const list = fortify.e2eState().structures;
    expect(list).toHaveLength(before + 1);
    const made = list[list.length - 1]!;
    expect(made).toMatchObject({ tileX: made.tileX, tileY: 5 });

    // Grab it and drag it to the next row: the structure joins the move.
    fortify.e2eTapTile(made.tileX, 5);
    const ptr = fortify.input.activePointer;
    const a = fortify.e2eTileScreenPoint(made.tileX, 5);
    ptr.x = a.x;
    ptr.y = a.y;
    Object.defineProperty(ptr, "isDown", { value: true, configurable: true });
    inner.onDown(ptr);
    const b = fortify.e2eTileScreenPoint(made.tileX, 6);
    ptr.x = b.x;
    ptr.y = b.y;
    inner.onMove(ptr);
    expect(inner.ctl.movingUid).toBe(made.uid);

    // The window swallowed the release: pointerupoutside puts it back.
    const zone = fortify.children.list.find((o) => o.type === "Zone")!;
    zone.emit("pointerupoutside");
    expect(inner.ctl.movingUid).toBeNull();
    expect(
      fortify.e2eState().structures.find((s) => s.uid === made.uid),
    ).toMatchObject({ tileX: made.tileX, tileY: 5 });
    Object.defineProperty(ptr, "isDown", {
      value: false,
      configurable: true,
    });
  });

  it("spends stone, mortar and resin to raise caps and set the trap discount", () => {
    const targets = fortify.e2eGetUiTapTargets();
    expect(targets.stone).toBeDefined();
    expect(targets.mortar).toBeDefined();
    expect(targets.resin).toBeDefined();
    h().tap(targets.stone!.x, targets.stone!.y);
    expect(peekSave(town.registry)?.materials?.stone).toBe(0);
    expect(peekSave(town.registry)?.caps?.structureSlots).toBe(1);
    expect(fortify.e2eState().hint).toContain("stone");
    const afterStone = fortify.e2eGetUiTapTargets();
    expect(afterStone.stone).toBeUndefined();
    h().tap(afterStone.mortar!.x, afterStone.mortar!.y);
    expect(peekSave(town.registry)?.materials?.mortar).toBe(0);
    expect(peekSave(town.registry)?.caps?.buildBandRows).toBe(1);
    const afterMortar = fortify.e2eGetUiTapTargets();
    expect(afterMortar.mortar).toBeUndefined();
    h().tap(afterMortar.resin!.x, afterMortar.resin!.y);
    expect(peekSave(town.registry)?.materials?.resin).toBe(0);
    expect(peekSave(town.registry)?.caps?.trapChargeDiscount).toBe(true);
    expect(fortify.e2eState().hint).toContain("discount");
    expect(fortify.e2eGetUiTapTargets().resin).toBeUndefined();
    // A direct call with an empty stack refuses without changing the save.
    const inner = fortify as unknown as {
      raiseStoneCap(): void;
      spendResin(): void;
    };
    inner.raiseStoneCap();
    expect(fortify.e2eState().hint).toContain("Need 1 stone");
    inner.spendResin();
    expect(fortify.e2eState().hint).toContain("Need 1 resin");
  });

  it("cycles the route preview with real taps and keeps placement feedback", () => {
    type Inner = {
      routeMode: string;
      lastRoute: { lanes: unknown[] };
      worldCam: Phaser.Cameras.Scene2D.Camera;
      worldLayer: Phaser.GameObjects.Layer;
      overlay: Phaser.GameObjects.Graphics;
      ui: {
        root: Phaser.GameObjects.Container;
        hintText: Phaser.GameObjects.Text;
        routeBtn: {
          label: { text: string };
          box: { g: Phaser.GameObjects.Graphics };
        };
      };
    };
    const inner = fortify as unknown as Inner;
    fortify.e2eArm(null);
    const before = fortify.e2eState();
    expect(inner.routeMode).toBe("on");
    expect(inner.lastRoute.lanes.length).toBeGreaterThan(0);
    const rock = [...rockReservedTiles()].find((k) => {
      const y = Math.floor(k / 1000);
      return y >= 2 && y <= 9;
    })!;

    try {
      for (const [mode, label] of [
        ["off", "Routes: Off"],
        ["targets", "Targets only"],
        ["on", "Routes: On"],
      ] as const) {
        fortify.e2eArm(null);
        const t = fortify.e2eGetUiTapTargets().route!;
        h().tap(t.x, t.y);
        expect(inner.routeMode).toBe(mode);
        expect(inner.ui.routeBtn.label.text).toBe(label);
        expect(
          window.localStorage.getItem("defensegame.fortifyRoutePreview"),
        ).toBe(mode);
        expect(fortify.e2eState().structures).toEqual(before.structures);
        expect(fortify.e2eState().gold).toBe(before.gold);

        expect(inner.worldLayer.list).toContain(inner.overlay);
        expect(inner.worldLayer.list).not.toContain(inner.ui.root);
        expect(inner.ui.root.cameraFilter & inner.worldCam.id).not.toBe(0);

        fortify.e2eArm("palisade");
        fortify.e2eHoverTile(
          freeTileOnRow(
            6,
            before.structures.filter((s) => s.tileY === 6).map((s) => s.tileX),
          ),
          6,
        );
        if (mode === "off") {
          expect(inner.lastRoute.lanes).toHaveLength(0);
        } else {
          expect(inner.lastRoute.lanes.length).toBeGreaterThan(0);
        }
        expect(/^(Route|Preview):/.test(inner.ui.hintText.text)).toBe(
          mode === "on",
        );

        fortify.e2eTapTile(rock % 1000, Math.floor(rock / 1000));
        expect(fortify.e2eState().ghost?.problem).toBe("rock");
        expect(fortify.e2eState().structures).toEqual(before.structures);
        expect(fortify.e2eState().gold).toBe(before.gold);
        expect(inner.ui.hintText.text).toBe(fortify.e2eState().hint);
      }
      // Leave a non-default choice to check that reopening restores it.
      const t = fortify.e2eGetUiTapTargets().route!;
      h().tap(t.x, t.y);
      expect(inner.routeMode).toBe("off");
    } finally {
      fortify.e2eArm(null);
    }
  });

  it("Close returns to an interactive Town", async () => {
    const close = fortify.e2eGetUiTapTargets().close!;
    h().tap(close.x, close.y);
    await h().stepUntil(() => !h().game.scene.isActive("TownFortify"), {
      maxFrames: 300,
    });
    expect(town.scene.isPaused()).toBe(false);
  });
  it("restores the saved route preview mode when Fortify reopens", async () => {
    tapTown(h(), town, YARD_ID);
    fortify = await waitForScene<FortifyScene>(h(), "TownFortify");
    await h().stepUntil(() => fortify.e2eIsOpen(), { maxFrames: 600 });
    const inner = fortify as unknown as {
      routeMode: string;
      lastRoute: { lanes: unknown[] };
    };
    expect(inner.routeMode).toBe("off");
    expect(inner.lastRoute.lanes).toHaveLength(0);
    for (let i = 0; i < 2; i++) {
      const t = fortify.e2eGetUiTapTargets().route!;
      h().tap(t.x, t.y);
    }
    expect(inner.routeMode).toBe("on");
    expect(inner.lastRoute.lanes.length).toBeGreaterThan(0);
    window.localStorage.removeItem("defensegame.fortifyRoutePreview");
  });
});
