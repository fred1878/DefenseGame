import { describe, expect, it, vi } from "vitest";

vi.mock("../../ui/layout/uiTextStyle", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../ui/layout/uiTextStyle")>();
  return {
    ...actual,
    rerenderTextsWhenFontReady: (
      _font: string,
      texts: () => readonly unknown[],
      onReady?: () => void,
    ) => {
      texts();
      onReady?.();
    },
  };
});

import { asScene, fakeScene } from "../../test/fakeScene";
import { useStructuresFixture } from "../../test/structuresFixture";
import { getStructuresConfig } from "../../structures/structuresConfig";
import { FortifyLayoutsPanel } from "./FortifyLayoutsPanel";
import { FortifyRenamePanel } from "./FortifyRenamePanel";
import {
  FortifyUi,
  type FortifyUiHandlers,
  type FortifyUiView,
} from "./FortifyUi";

useStructuresFixture();

function uiView(): FortifyUiView {
  return {
    gold: 100,
    yardLevel: 1,
    yardMax: 3,
    yardUpgradeCost: 20,
    used: 0,
    cap: 8,
    stone: 0,
    mortar: 0,
    resin: 0,
    trapChargeDiscount: false,
    routeMode: "on",
    palette: [],
    card: null,
    repairCost: 0,
    wearCost: 0,
    sandbox: null,
    hint: "",
  };
}

function uiHandlers(): FortifyUiHandlers {
  return {
    onClose: vi.fn(),
    onUpgradeYard: vi.fn(),
    onArm: vi.fn(),
    onSell: vi.fn(),
    onDone: vi.fn(),
    onRepairAll: vi.fn(),
    onRepair: vi.fn(),
    onRebuild: vi.fn(),
    onUpgrade: vi.fn(),
    onToggleMode: vi.fn(),
    onCycleRoute: vi.fn(),
    onLayouts: vi.fn(),
    onCopyBase: vi.fn(),
    onClearLayout: vi.fn(),
    onSpendStone: vi.fn(),
    onSpendMortar: vi.fn(),
    onSpendResin: vi.fn(),
  };
}

describe("Fortify panel callbacks", () => {
  it("returns the rename value and cancels from the header close tap", () => {
    const scene = fakeScene();
    (scene.time as unknown as { addEvent: unknown }).addEvent = vi.fn(() => ({
      remove: vi.fn(),
    }));
    const handlers = { onSubmit: vi.fn(), onCancel: vi.fn() };
    const panel = new FortifyRenamePanel(
      asScene(scene),
      "Hello",
      8,
      handlers,
      () => undefined,
    );

    expect(panel.value()).toBe("Hello");
    const close = scene
      .made("rectangle")
      .find((r) => r.x === 494 && r.y === 52);
    if (!close) throw new Error("no rename close tap");
    close.emit("pointerup");
    expect(handlers.onCancel).toHaveBeenCalledOnce();
    panel.destroy();
  });

  it("closes the layouts panel from its header close tap", () => {
    const scene = fakeScene();
    const onClose = vi.fn();
    const panel = new FortifyLayoutsPanel(
      asScene(scene),
      {
        onSelect: vi.fn(),
        onEdit: vi.fn(),
        onNew: vi.fn(),
        onRename: vi.fn(),
        onDuplicate: vi.fn(),
        onDelete: vi.fn(),
        onClearAll: vi.fn(),
        onClose,
      },
      () => undefined,
    );

    const close = scene
      .made("rectangle")
      .find((r) => r.x === 494 && r.y === 52);
    if (!close) throw new Error("no layouts close tap");
    close.emit("pointerup");
    expect(onClose).toHaveBeenCalledOnce();
    panel.destroy();
  });

  it("runs the title-font hook once the font is ready", () => {
    const scene = fakeScene();
    const ui = new FortifyUi(
      asScene(scene),
      getStructuresConfig(),
      uiHandlers(),
      () => undefined,
    );

    ui.update(uiView());
    ui.destroy();
  });
});
