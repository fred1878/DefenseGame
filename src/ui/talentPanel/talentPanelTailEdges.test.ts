import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import type {
  TalentCatalog,
  TalentNodeDef,
  TalentTreeDef,
} from "../../talents/talentTypes";
import { asScene, fakeScene } from "../../test/fakeScene";
import { talentFixture } from "../../test/talentFixture";
import { attunementBoxView, drawAttunementBox } from "./attunementBox";
import { layoutTalentBoard } from "./talentPanelLayout";
import { paintSheet } from "./talentSheet";
import type { TalentPanelPaintCtx } from "./talentPanelCtx";

const container = (scene: ReturnType<typeof fakeScene>) =>
  (
    scene.add as unknown as {
      container: (x: number, y: number) => Phaser.GameObjects.Container;
    }
  ).container(0, 0);

describe("drawAttunementBox on a tier with no effects", () => {
  it("leaves the bonus line off the empty tier", () => {
    const catalog = talentFixture();
    catalog.trees[0]!.nodes[0]!.maxRank = 18;
    const tree = catalog.trees[0]!;
    // A tree may list fewer attunement entries than tiers: the missing one has
    // nothing to say, so no bonus line is drawn under it.
    tree.attunement = tree.attunement.slice(0, 2);
    const view = attunementBoxView(catalog, { ranks: {}, earned: 0 }, tree);
    expect(view.tiers[2]?.bonus).toBe("");
    expect(view.tiers[0]?.bonus).not.toBe("");

    const scene = fakeScene();
    const layer = container(scene);
    const before = scene.made("text").length;
    drawAttunementBox(
      asScene(scene),
      layer as unknown as Phaser.GameObjects.Container,
      view,
    );
    // The title, the label, one cost line per tier, then one line per tier
    // that has a bonus: the empty tier adds nothing.
    const bonuses = view.tiers.filter((t) => t.bonus).length;
    expect(bonuses).toBe(2);
    expect(scene.made("text").length - before).toBe(
      2 + view.tiers.length + bonuses,
    );
  });
});

function nodeDef(
  id: string,
  station: number,
  requires: string[] = [],
): TalentNodeDef {
  return {
    id,
    name: id,
    icon: "crossed-swords",
    station,
    maxRank: 1,
    requires: requires.map((node) => ({ node, minRank: 1 })),
    description: "",
    perRank: { modifiers: [], procs: [] },
  };
}

describe("paintSheet description overflow", () => {
  it("drops a description that runs past the card's detail box", () => {
    const catalog = talentFixture();
    const tree = catalog.trees[0]!;
    const made: Array<{ value: string; obj: Record<string, unknown> }> = [];
    let overflow = true;
    const ctx = {
      clear: vi.fn(),
      text: vi.fn((_layer: unknown, _x: number, _y: number, value: string) => {
        const obj: Record<string, unknown> = {
          height: 14,
          width: 80,
          x: 0,
          getBounds: () => ({
            bottom: overflow ? 2000 : 100,
          }),
          setOrigin: () => obj,
          destroy: vi.fn(),
        };
        made.push({ value, obj });
        return obj;
      }),
    } as unknown as TalentPanelPaintCtx;
    const view = {
      catalog,
      talents: { ranks: {}, earned: 0 },
      view: "tree" as const,
      tree,
      selectedNodeId: "a1",
      selectedPactId: "",
      layer: {} as never,
    };
    paintSheet(ctx, view);
    const first = made.find((m) => m.value === "Hit harder.")!;
    expect(first.obj.destroy).toHaveBeenCalledOnce();
    made.length = 0;
    overflow = false;
    paintSheet(ctx, view);
    const second = made.find((m) => m.value === "Hit harder.")!;
    expect(second.obj.destroy).not.toHaveBeenCalled();
  });
});

describe("layoutTalentBoard with a talent past the last row gate", () => {
  it("leaves out a talent no station row can seat", () => {
    // `rowGates` holds two rows, so a third-row talent has no row to stand in.
    // The board drops it rather than seating it on a row it does not own.
    const tree: TalentTreeDef = {
      id: "edge",
      name: "edge",
      icon: "crossed-swords",
      attunement: [],
      nodes: [
        nodeDef("a", 1),
        nodeDef("b", 2),
        nodeDef("e", 2, ["a"]),
        nodeDef("d", 3, ["b"]),
      ],
    };
    const catalog: TalentCatalog = {
      config: { ...talentFixture().config, rowGates: [0, 2] },
      trees: [tree],
      pacts: [],
    };
    const out = layoutTalentBoard(catalog, 420, 700);
    expect(out.stations).toBe(2);
    expect(out.nodes.map((n) => n.id).sort()).toEqual(["a", "b", "e"]);
    expect(out.connectors.some((c) => c.childId === "d")).toBe(false);
  });
});
