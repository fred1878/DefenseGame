import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { rosterStore } from "../../test/rosterStore";
import { buildEndlessModePanelUi } from "./EndlessModePanelBuild";
import type { EndlessModePanelBuildHandlers } from "./endlessPanelRow";

function handlers(
  over: Partial<EndlessModePanelBuildHandlers> = {},
): EndlessModePanelBuildHandlers {
  return {
    listViewportHitForScroll: () => true,
    rowNameHitTest: () => () => false,
    rowCapHitTest: () => () => false,
    listViewportPointerToScreen: () => ({ screenX: 0, screenY: 0 }),
    onBumpCap: vi.fn(),
    onRowPointerDown: vi.fn(),
    onCapPointerDown: vi.fn(),
    onViewportPointerDown: vi.fn(),
    onGroupLayoutChanged: vi.fn(),
    onToggleInfiniteHp: vi.fn(),
    onStartPressed: vi.fn(),
    onClosePressed: vi.fn(),
    ...over,
  };
}

function build(
  storeIds: string[],
  over: Partial<EndlessModePanelBuildHandlers> = {},
  ids: string[] = storeIds,
) {
  const scene = fakeScene();
  const store = rosterStore(storeIds);
  const ui = buildEndlessModePanelUi(
    asScene(scene),
    store,
    ids,
    new Map<string, number>(),
    handlers(over),
  );
  return { scene, store, ui };
}

describe("buildEndlessModePanelUi fallbacks", () => {
  it("rejects a viewport hit whose object has no screen mapping", () => {
    // The hit layer maps its local point through the viewport object. A
    // viewport with no scene cannot map, and the fallback cannot either, so
    // the hit is dropped instead of scrolling a list it cannot place.
    const { ui } = build(["grunt"], {
      listViewportPointerToScreen: () => null,
    });
    const input = ui.listViewport.input as unknown as {
      hitAreaCallback: (
        hitArea: Phaser.Geom.Rectangle,
        x: number,
        y: number,
        gameObject: unknown,
      ) => boolean;
    };
    const hitArea = new Phaser.Geom.Rectangle(-10, -10, 20, 20);
    expect(input.hitAreaCallback(hitArea, 0, 0, {})).toBe(false);
  });

  it("labels a tier row the catalog does not know with the raw id", () => {
    // The store knows the base only. The tier row is mounted by the idle pump
    // even while the line is collapsed, and must fall back to the raw id.
    const { ui } = build(["grunt"], {}, ["grunt", "grunt_t2"]);
    while (ui.pumpIdleRows()) {
      // Build one deferred row at a time, as the open does.
    }
    const tier = ui.rows.find((row) => row.enemyId === "grunt_t2");
    expect(tier?.label).toBe("grunt_t2");
  });
});
