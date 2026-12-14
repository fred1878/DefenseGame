import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { rosterStore } from "../../test/rosterStore";
import {
  buildWavePlannerPanelUi,
  type WavePlannerPanelBuildHandlers,
} from "./WavePlannerPanelBuild";

function handlers(): WavePlannerPanelBuildHandlers {
  return {
    onBumpField: vi.fn(),
    onGroupLayoutChanged: vi.fn(),
    wireListViewport: vi.fn(),
    onStartPressed: vi.fn(),
    onClosePressed: vi.fn(),
  };
}

describe("buildWavePlannerPanelUi fallbacks", () => {
  it("labels a tier row the catalog does not know with the raw id", () => {
    const scene = fakeScene();
    const store = rosterStore(["grunt"]);
    const ui = buildWavePlannerPanelUi(
      asScene(scene),
      store,
      ["grunt", "grunt_t2"],
      {
        counts: new Map<string, number>(),
        atMs: new Map<string, number>(),
        intervalMs: new Map<string, number>(),
      },
      handlers(),
    );
    while (ui.pumpIdleRows()) {
      // Build one deferred row at a time, as the open does.
    }
    const tier = ui.rows.find((row) => row.enemyId === "grunt_t2");
    expect(tier).toBeDefined();
    expect(
      scene.created.some((o) => o.kind === "text" && o.args[2] === "grunt_t2"),
    ).toBe(true);
  });
});
