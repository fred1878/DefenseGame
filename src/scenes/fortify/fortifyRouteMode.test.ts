import type Phaser from "phaser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getStructuresConfig } from "../../structures/structuresConfig";
import type { PlacedStructure } from "../../structures/structureTypes";
import { fakeGameObject } from "../../test/fakeScene";
import { useStructuresFixture } from "../../test/structuresFixture";
import {
  cycleFortifyRouteMode,
  FORTIFY_ROUTE_MODE_STORAGE_KEY as KEY,
  readFortifyRouteMode,
  type FortifyRouteMode,
} from "./fortifyRouteMode";
import { paintRoutePreview, renderRoutePreview } from "./fortifyRoutePaint";
import {
  computeFortifyRoutePreview,
  formatRoutePreviewSummary,
  routePreviewHints,
  type FortifyRoutePreview,
} from "./fortifyRoutePreview";

useStructuresFixture();

function newScene(): Pick<Phaser.Scene, "registry"> {
  const data = new Map<string, unknown>();
  return {
    registry: {
      get: (key: string) => data.get(key),
      set: (key: string, value: unknown) => data.set(key, value),
    } as unknown as Phaser.Data.DataManager,
  };
}

let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function fixture(): {
  preview: FortifyRoutePreview;
  structures: PlacedStructure[];
} {
  const structures: PlacedStructure[] = [];
  for (let x = 0; x < 9; x++) {
    structures.push({
      uid: `p${x}`,
      typeId: "palisade",
      tileX: x,
      tileY: 10,
      level: 1,
      hp: 120,
    });
  }
  structures.push(
    {
      uid: "t1",
      typeId: "spike_trap",
      tileX: 4,
      tileY: 11,
      level: 1,
      hp: 0,
      charges: 12,
    },
    {
      uid: "t2",
      typeId: "tar_pit",
      tileX: 5,
      tileY: 12,
      level: 1,
      hp: 0,
      charges: 60,
    },
  );
  return {
    structures,
    preview: computeFortifyRoutePreview({
      cfg: getStructuresConfig(),
      structures,
    }),
  };
}

describe("Fortify route mode preference", () => {
  it("defaults to On for missing or unknown saved values", () => {
    expect(readFortifyRouteMode(newScene())).toBe("on");
    stored.set(KEY, "something else");
    expect(readFortifyRouteMode(newScene())).toBe("on");
  });

  it("cycles On, Off, Targets only and restores the saved choice", () => {
    const scene = newScene();
    expect(readFortifyRouteMode(scene)).toBe("on");
    for (const expected of ["off", "targets", "on"] as const) {
      expect(cycleFortifyRouteMode(scene)).toBe(expected);
      expect(stored.get(KEY)).toBe(expected);
      expect(readFortifyRouteMode(scene)).toBe(expected);
      expect(readFortifyRouteMode(newScene())).toBe(expected);
    }
  });

  it("keeps the choice in memory when storage is blocked or absent", () => {
    const deny = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: deny, setItem: deny });
    const scene = newScene();
    expect(readFortifyRouteMode(scene)).toBe("on");
    expect(cycleFortifyRouteMode(scene)).toBe("off");
    expect(readFortifyRouteMode(scene)).toBe("off");
    expect(cycleFortifyRouteMode(scene)).toBe("targets");

    vi.stubGlobal("localStorage", undefined);
    const absent = newScene();
    expect(readFortifyRouteMode(absent)).toBe("on");
    expect(cycleFortifyRouteMode(absent)).toBe("off");
    expect(readFortifyRouteMode(absent)).toBe("off");
  });
});

describe("Fortify route mode painting", () => {
  const registry = {
    get: () => undefined,
  } as unknown as Phaser.Data.DataManager;

  function paint(mode?: FortifyRouteMode) {
    const f = fixture();
    const g = fakeGameObject("graphics");
    paintRoutePreview(g as unknown as Phaser.GameObjects.Graphics, {
      registry,
      preview: { ...f.preview, trapsOnRoute: new Set(["t2"]) },
      structures: f.structures,
      ...(mode ? { mode } : {}),
    });
    return { g, f };
  }

  it("paints the full preview by default and in On mode", () => {
    const full = paint("on");
    expect(full.g.callsTo("strokeCircle")).toHaveLength(3);
    expect(full.g.callsTo("strokeRect")).toHaveLength(2);
    expect(paint().g.calls).toEqual(full.g.calls);
  });

  it("paints only breach markers in Targets only mode", () => {
    const { g, f } = paint("targets");
    const breaches = f.preview.lanes.flatMap((l) =>
      l.breach ? [l.breach] : [],
    );
    expect(breaches).toHaveLength(3);
    const circles = breaches.map((b) => [b.worldX, b.worldY, 18]);
    expect(g.callsTo("strokeCircle")).toEqual(circles);
    expect(g.callsTo("fillCircle")).toEqual(circles);
    expect(g.callsTo("strokeRect")).toEqual([]);
    expect(g.callsTo("lineBetween")).toHaveLength(breaches.length * 2);

    const skipped = fakeGameObject("graphics");
    paintRoutePreview(skipped as unknown as Phaser.GameObjects.Graphics, {
      registry,
      structures: [],
      preview: {
        ...f.preview,
        lanes: f.preview.lanes.map((l) => ({ ...l, path: [] })),
      },
      mode: "targets",
    });
    expect(skipped.calls).toEqual([]);
  });

  it("paints nothing in Off mode", () => {
    expect(paint("off").g.calls).toEqual([]);
  });

  it("skips route computation only when Off", () => {
    const f = fixture();
    const cfg = getStructuresConfig();
    const ghost = {
      typeId: "palisade" as const,
      level: 1,
      tileX: 8,
      tileY: 10,
    };
    const structures = f.structures.slice(0, 8);
    const offGraphics = fakeGameObject("graphics");
    const off = renderRoutePreview(
      offGraphics as unknown as Phaser.GameObjects.Graphics,
      {
        registry,
        get cfg(): typeof cfg {
          throw new Error("Off mode must not compute routes");
        },
        structures,
        ghost,
      },
      "off",
    );
    expect(off).toEqual({
      lanes: [],
      detourPct: 0,
      breachCount: 0,
      isGhostPreview: false,
      trapsOnRoute: new Set(),
    });
    expect(offGraphics.calls).toEqual([]);

    for (const mode of ["on", "targets"] as const) {
      const g = fakeGameObject("graphics");
      const result = renderRoutePreview(
        g as unknown as Phaser.GameObjects.Graphics,
        { cfg, registry, structures, ghost },
        mode,
      );
      expect(result).toEqual(
        computeFortifyRoutePreview({ cfg, registry, structures, ghost }),
      );
      expect(result.isGhostPreview).toBe(true);
      expect(g.callsTo("strokeCircle").length).toBeGreaterThan(0);
    }
  });

  it("shows route summaries only in On mode and preserves placement feedback", () => {
    const { preview } = fixture();
    const ghost = { ...preview, isGhostPreview: true };
    const summary = formatRoutePreviewSummary(preview);
    expect(routePreviewHints(preview, "on", "", true)).toEqual({
      hint: "",
      routeHint: summary,
    });
    expect(routePreviewHints(preview, "on", "Sold", true)).toEqual({
      hint: "Sold",
      routeHint: summary,
    });
    expect(routePreviewHints(ghost, "on", "8g", true).hint).toBe("");
    expect(
      routePreviewHints(ghost, "on", "Blocked by a rock", false).hint,
    ).toBe("Blocked by a rock");
    for (const mode of ["off", "targets"] as const) {
      expect(routePreviewHints(ghost, mode, "8g", true)).toEqual({
        hint: "8g",
        routeHint: "",
      });
      expect(
        routePreviewHints(preview, mode, "Blocked by a rock", false),
      ).toEqual({ hint: "Blocked by a rock", routeHint: "" });
    }
  });
});
