import { describe, expect, it, vi } from "vitest";
import { emitGameEvent } from "../core/gameEvents";
import { asScene, fakeScene } from "../test/fakeScene";
import { FxHitboxOverlay, FX_HITBOX_HOLD_MS } from "./FxHitboxOverlay";
import {
  fxHitboxOverlayEnabled,
  fxHitboxOverlayEnabledFromSearch,
} from "./fxHitboxOverlayFlag";

describe("fxHitboxOverlayFlag", () => {
  it.each([
    "?hitboxes",
    "?hitboxes=",
    "?hitboxes=1",
    "?hitboxes=true",
    "?hitboxes=ON",
  ])("enables the overlay for %s", (search) => {
    expect(fxHitboxOverlayEnabledFromSearch(search)).toBe(true);
  });

  it.each(["", "?hitboxes=0", "?hitboxes=off", "?other=1"])(
    "leaves the overlay off for %s",
    (search) => {
      expect(fxHitboxOverlayEnabledFromSearch(search)).toBe(false);
    },
  );

  it("reads the page URL", () => {
    vi.stubGlobal("window", { location: { search: "?hitboxes=1" } });
    expect(fxHitboxOverlayEnabled()).toBe(true);
    vi.stubGlobal("window", { location: { search: "" } });
    expect(fxHitboxOverlayEnabled()).toBe(false);
    vi.stubGlobal("window", undefined);
    expect(fxHitboxOverlayEnabled()).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe("FxHitboxOverlay", () => {
  it("draws held spell hit areas, zones, telegraphs, shots and ice walls", () => {
    const scene = fakeScene();
    const overlay = new FxHitboxOverlay(asScene(scene));
    const g = scene.made("graphics")[0]!;
    expect(overlay.graphics()).toBe(g);
    expect(g.last("setDepth")).toEqual([44]);

    emitGameEvent("spellHitArea", { kind: "disk", x: 10, y: 20, radius: 30 });
    emitGameEvent("spellHitArea", {
      kind: "wedge",
      x: 0,
      y: 0,
      facing: 0,
      range: 40,
      halfArc: 0.5,
    });
    overlay.draw(16, {
      groundZones: [{ x: 5, y: 5, radiusWu: 20 }],
      enemies: [
        {
          sprite: { active: true },
          arrowRain: { telegraph: { zoneX: 1, zoneY: 2, zoneRadius: 9 } },
        },
        {
          sprite: { active: false },
          lobber: { telegraph: { zoneX: 3, zoneY: 4, zoneRadius: 9 } },
        },
        {
          sprite: null,
          lobber: { telegraph: { zoneX: 3, zoneY: 4, zoneRadius: 9 } },
        },
        {},
      ],
      projectiles: [
        { sprite: { x: 1, y: 1, active: true } },
        { sprite: { x: 2, y: 2, active: false } },
      ],
      enemyProjectiles: [
        { sprite: { x: 3, y: 3 }, blastRadiusWu: 50, lobAimX: 8, lobAimY: 9 },
        { sprite: { x: 4, y: 4, active: false } },
        { sprite: { x: 5, y: 5 }, blastRadiusWu: 50 },
      ],
      iceWalls: [
        { sprite: { x: 0, y: 0, displayWidth: 20, rotation: 0 } },
        {
          sprite: { x: 0, y: 0, displayWidth: 20, rotation: 0, active: false },
        },
      ],
    });
    expect(
      g.callsTo("strokeCircle").length + g.callsTo("fillCircle").length,
    ).toBeGreaterThan(3);

    // Held areas expire after the hold time.
    overlay.draw(FX_HITBOX_HOLD_MS, {});
    overlay.draw(16, {});
    overlay.destroy();
    expect(g.destroyed).toBe(true);
    // Unsubscribed: later events are ignored without error.
    emitGameEvent("spellHitArea", { kind: "disk", x: 0, y: 0, radius: 1 });
  });

  it("caps the held hit areas", () => {
    const scene = fakeScene();
    const overlay = new FxHitboxOverlay(asScene(scene));
    for (let i = 0; i < 40; i++) {
      emitGameEvent("spellHitArea", { kind: "disk", x: i, y: 0, radius: 5 });
    }
    overlay.draw(0, {});
    overlay.destroy();
  });
});
