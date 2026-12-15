import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { createTownPlate } from "./townBuildingPlate";

const parts = [
  "uipart_da-plate-gold",
  "uipart_da-plate-grey",
  "uipart_da-gem-gold",
  "uipart_da-gem-grey",
];

describe("town plate font refresh", () => {
  it("reports font renders and re-lays out when the font loads", async () => {
    const g = globalThis as { document?: unknown };
    const before = g.document;
    g.document = {
      fonts: { load: () => Promise.resolve([]), check: () => false },
    };
    try {
      const scene = fakeScene({ textures: parts });
      const plate = createTownPlate(
        asScene(scene),
        200,
        300,
        { name: "Witchlight Beacon", action: "Wall" },
        20,
      );
      const texts = scene.made("text");
      for (const t of texts) t.style = { update: vi.fn() };

      await Promise.resolve();
      await Promise.resolve();

      expect(plate.bakeKey()).toContain("#1");
      expect(
        texts.every(
          (t) =>
            (t.style as { update: ReturnType<typeof vi.fn> }).update.mock.calls
              .length === 1,
        ),
      ).toBe(true);
    } finally {
      if (before === undefined) delete g.document;
      else g.document = before;
    }
  });
});
