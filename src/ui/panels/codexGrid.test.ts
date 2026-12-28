/**
 * The Uniques codex grid's chip row: every chip on one centred line, the same
 * ink room on both sides, a row laid out again after the font arrives, and a
 * tap target a finger can hit. The cards and the pager keep their own tests.
 */
import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { CODEX_GROUPS } from "../../gear/uniqueCodex";
import {
  asScene,
  fakeScene,
  type FakeGameObject,
  type FakeScene,
} from "../../test/fakeScene";
import type { CodexCardView, CodexPageView } from "../gearPanel/codexView";
import { DgKit } from "../gearPanel/dgPanelKit";
import { CHIP_INK } from "./chipRow";
import { CodexGrid } from "./codexGrid";

const PANEL_X = 16;
const PANEL_RIGHT = 524;

const fake = (go: unknown) => go as unknown as FakeGameObject;

function makeGrid() {
  const scene = fakeScene();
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
  const grid = new CodexGrid(kit, {
    page: vi.fn(),
    info: vi.fn(),
    group: vi.fn(),
  });
  return { scene, grid };
}

/** One page with every chip; the test sets the widths the atlas would give. */
function pageView(): CodexPageView {
  return {
    cards: [],
    page: 0,
    pages: 1,
    found: 0,
    total: 0,
    chips: CODEX_GROUPS.map((id) => ({
      id,
      label: id,
      count: "0/0",
      active: id === "all",
    })),
    sets: null,
  };
}

/**
 * Measured advances at 10 px, in chip order: a young save with short counts,
 * then every count at its full value. The atlas measures Pixelify Sans so.
 */
const YOUNG = [34, 40, 38, 38, 34, 38, 38] as const;
const FULL = [48, 60, 54, 52, 45, 47, 50] as const;

/** The chip band: above the card rows (200) and under the tabs (146). */
const inBand = (y: unknown): boolean =>
  typeof y === "number" && y > 150 && y < 190;

/**
 * Set each chip label's measured advance. A headless scene draws canvas Texts
 * with no canvas to measure, so the test supplies the widths the atlas gives.
 */
function setChipWidths(scene: FakeScene, widths: readonly number[]): void {
  const labels = chipLabels(scene);
  expect(labels).toHaveLength(widths.length);
  labels.forEach((t, i) => {
    t.width = widths[i]!;
  });
}

/** The chip labels, in row order. */
function chipLabels(scene: FakeScene): FakeGameObject[] {
  return scene.made("text").filter((t) => inBand(t.y));
}

type Face = { x: number; y: number; w: number; h: number };

/** The chip boxes, in row order, from their latest paint. */
function chipBoxes(scene: FakeScene): Face[] {
  return scene
    .made("graphics")
    .map((g) => g.last("fillRoundedRect") as unknown as number[] | undefined)
    .filter((args) => inBand(args?.[1]))
    .map((args) => ({
      x: args![0]!,
      y: args![1]!,
      w: args![2]!,
      h: args![3]!,
    }));
}

/** The clear space between each pair of chips, left to right. */
function gaps(boxes: readonly Face[]): number[] {
  return boxes.slice(1).map((box, i) => box.x - (boxes[i]!.x + boxes[i]!.w));
}

function card(over: Partial<CodexCardView> = {}): CodexCardView {
  return {
    id: "emberbrand",
    found: true,
    tile: { icon: "sparkles", color: "#fff", badge: "" },
    name: "Emberbrand",
    meta: "LEGENDARY · Melee",
    night: "Night 3",
    isNew: false,
    ownership: "worn",
    line: "Burns",
    sets: [],
    info: {} as never,
    ...over,
  };
}

const shownTexts = (scene: FakeScene) =>
  scene.made("text").map((t) => ({
    text:
      (t.last("setText")?.[0] as string | undefined) ?? String(t.args[2] ?? ""),
    visible: t.visible,
  }));

describe("CodexGrid cards", () => {
  it("shows the ownership suffix and a NEW badge on a fresh find", () => {
    const { scene, grid } = makeGrid();
    grid.show({ ...pageView(), cards: [card({ isNew: true })] });
    const texts = shownTexts(scene);
    expect(texts).toContainEqual({ text: "Night 3 · Worn", visible: true });
    expect(texts).toContainEqual({ text: "NEW", visible: true });
  });

  it("hides the badge on an old find and repaints when ownership changes", () => {
    const { scene, grid } = makeGrid();
    grid.show({ ...pageView(), cards: [card({ ownership: "bag" })] });
    expect(shownTexts(scene)).toContainEqual({
      text: "Night 3 · In bag",
      visible: true,
    });
    expect(shownTexts(scene)).toContainEqual({ text: "NEW", visible: false });
    grid.show({ ...pageView(), cards: [card({ ownership: "gone" })] });
    expect(shownTexts(scene)).toContainEqual({
      text: "Night 3 · Not owned",
      visible: true,
    });
  });
});

describe("CodexGrid chips", () => {
  it.each([
    ["a young save", YOUNG],
    ["every count full", FULL],
  ])("keeps %s on one centred row", (_, widths) => {
    const { scene, grid } = makeGrid();
    setChipWidths(scene, widths);
    grid.show(pageView());

    const boxes = chipBoxes(scene);
    const last = boxes.at(-1)!;
    expect(boxes).toHaveLength(CODEX_GROUPS.length);
    expect(new Set(boxes.map((box) => box.y)).size).toBe(1);
    // One gap for the whole row: a chip never crowds its neighbour.
    expect(new Set(gaps(boxes)).size).toBe(1);
    expect(boxes[0]!.x).toBeGreaterThanOrEqual(PANEL_X);
    expect(last.x + last.w).toBeLessThanOrEqual(PANEL_RIGHT);
    // Centred: the two ends keep the same room.
    const left = boxes[0]!.x - PANEL_X;
    const right = PANEL_RIGHT - (last.x + last.w);
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
  });

  it("gives up chip padding before a full row overflows", () => {
    const { scene, grid } = makeGrid();
    setChipWidths(
      scene,
      FULL.map((w) => w + 1),
    );
    grid.show(pageView());
    const last = chipBoxes(scene).at(-1)!;
    expect(last.x + last.w).toBeLessThanOrEqual(PANEL_RIGHT);
  });

  it("keeps the same ink room on both sides of a chip", () => {
    const { scene, grid } = makeGrid();
    setChipWidths(scene, YOUNG);
    grid.show(pageView());

    const boxes = chipBoxes(scene);
    chipLabels(scene).forEach((label, i) => {
      const box = boxes[i]!;
      const advance = YOUNG[i]!;
      // The last glyph spills CHIP_INK past its advance: the reserve comes off
      // both sides, so the two rooms read the same.
      expect(label.x - box.x).toBe(
        box.x + box.w - (label.x + advance) - CHIP_INK,
      );
    });
  });

  it("lays the chips out again after the font arrives", () => {
    const { scene, grid } = makeGrid();
    setChipWidths(scene, YOUNG);
    grid.show(pageView());
    const before = chipBoxes(scene)[0]!.w;

    // The face arrives and every label measures wider. A settled page paints
    // nothing, so the row keeps its old boxes until the panel says otherwise.
    setChipWidths(scene, FULL);
    grid.show(pageView());
    expect(chipBoxes(scene)[0]!.w).toBe(before);

    grid.relayout();
    grid.show(pageView());
    expect(chipBoxes(scene)[0]!.w).toBeGreaterThan(before);
  });

  it("makes each chip a tall, full-width tap target", () => {
    const { scene, grid } = makeGrid();
    setChipWidths(scene, YOUNG);
    grid.show(pageView());

    // The only taps above the cards are the chips: the pager sits at 1072.
    const zones = scene.made("rectangle").filter((r) => r.y < 190);
    expect(zones).toHaveLength(CODEX_GROUPS.length);
    const height = zones[0]!.height;
    // Taller than the 36 px pager, and every chip gets the whole row's height.
    expect(zones.every((zone) => zone.height === height)).toBe(true);
    expect(height).toBeGreaterThan(36);
    // The whole box is tappable, in the same row order.
    expect(zones.map((zone) => Number(zone.width))).toEqual(
      chipBoxes(scene).map((box) => box.w),
    );
  });
});
