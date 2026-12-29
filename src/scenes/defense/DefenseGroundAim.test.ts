import { afterAll, describe, expect, it, vi } from "vitest";
import { GAME } from "../../config";
import { scaleUiX } from "../../config/uiScale";
import { VIRTUAL_STICK_DRAG_THRESHOLD_PX } from "../../input/inputTuning";
import { defensePlayAreaLayout } from "../../ui/layout/screenLayout";
import {
  getSpellCatalog,
  setSpellCatalog,
  type SpellDefinition,
} from "../../content/spells";
import {
  INPUT_MODALITY,
  isInputModalityActive,
} from "../../input/inputModality";
import {
  DefenseGroundAim,
  syncDefenseGroundAimModality,
  type DefenseGroundAimHost,
} from "./DefenseGroundAim";
import { groundAimFromWorldPoint } from "./defenseGroundAimInput";
import { buildNavGrid } from "../../pathfinding/grid";
import { playerHasSight } from "./DefenseEnemyTargets";

/** Meteor row owned by this file; ground aiming reads only the range. */
const GROUND_MAX_RANGE_WU = 240;

const METEOR: SpellDefinition = {
  id: "meteor",
  name: "Meteor",
  shortLabel: "Met",
  mechanicType: "blast",
  castableInDefense: true,
  implementationPhase: 4,
  cooldownMs: 20000,
  channelMs: 0,
  castMs: 900,
  baseDamage: 72,
  blastRadiusWu: 100,
  damageType: "fire",
  targetMode: "ground",
  groundTargetMaxRangeWu: GROUND_MAX_RANGE_WU,
  blastKnockbackWu: 0,
  iconFile: "meteor.png",
};

const CATALOG_BEFORE = getSpellCatalog();
setSpellCatalog([METEOR]);
// Shared workers keep modules: put the catalog back for the next file.
afterAll(() => setSpellCatalog(CATALOG_BEFORE));

const safe = { top: 0, right: 0, bottom: 0, left: 0 };

function pointer(id: number, x: number, y: number, isDown = true) {
  return { id, x, y, isDown } as unknown as Phaser.Input.Pointer;
}

function makeHost(
  overrides: Partial<DefenseGroundAimHost> = {},
): DefenseGroundAimHost {
  const getWorldPoint = vi.fn((x: number, y: number) => ({ x, y }));
  const registry = new Map<string, unknown>();
  const scene = {
    scene: { key: "Defense" },
    scale: { width: GAME.width, height: GAME.height },
    cameras: { main: { getWorldPoint } },
    registry: {
      get: (key: string) => registry.get(key),
      set: (key: string, value: unknown) => {
        registry.set(key, value);
      },
    },
    events: { emit: vi.fn() },
  };
  return {
    scene: scene as unknown as DefenseGroundAimHost["scene"],
    player: { sprite: { x: 40, y: 200 } } as DefenseGroundAimHost["player"],
    stick: {
      setExternalBlock: vi.fn(),
    } as unknown as DefenseGroundAimHost["stick"],
    safe,
    groundReticle: {
      updatePosition: vi.fn(),
      showAt: vi.fn(),
      hide: vi.fn(),
    } as unknown as DefenseGroundAimHost["groundReticle"],
    pendingGroundCast: "meteor",
    groundAim: { x: 80, y: 0 },
    wu: (n: number) => n,
    beginSpellCast: vi.fn(),
    ...overrides,
  };
}

describe("DefenseGroundAim press-drag placement", () => {
  const scene = {
    scale: { width: GAME.width, height: GAME.height },
  } as Parameters<typeof defensePlayAreaLayout>[0];
  const play = defensePlayAreaLayout(scene, safe);
  const barX = play.x + play.width / 2;
  const barY = play.y + play.height + 20;
  const fieldX = play.x + play.width / 2;
  const fieldY = play.y + play.height / 2;
  const dragPx = scaleUiX(VIRTUAL_STICK_DRAG_THRESHOLD_PX) + 2;
  const expectedAim = (host: DefenseGroundAimHost, x: number, y: number) =>
    groundAimFromWorldPoint(
      host.player.sprite.x,
      host.player.sprite.y,
      x,
      y,
      host.wu(GROUND_MAX_RANGE_WU),
    );

  it("treats a short press on the bar as a tap, not a place", () => {
    const host = makeHost();
    const aim = new DefenseGroundAim(host);
    const down = pointer(1, barX, barY);
    aim.onPointerDown(down);
    expect(aim.resolveRelease(pointer(1, barX, barY, false))).toBe("ignore");
    expect(host.beginSpellCast).not.toHaveBeenCalled();
  });

  it("places the spell at pointer release after a drag into the play area", () => {
    const host = makeHost();
    const aim = new DefenseGroundAim(host);
    aim.onPointerDown(pointer(1, barX, barY));
    aim.onPointerMove(pointer(1, fieldX, fieldY));
    expect(aim.resolveRelease(pointer(1, fieldX, fieldY, false))).toBe(
      "confirm",
    );
    aim.confirm(pointer(1, fieldX, fieldY, false));
    expect(host.beginSpellCast).toHaveBeenCalledWith("meteor");
    expect(host.pendingGroundCast).toBeNull();
    expect(host.groundAim).toEqual(expectedAim(host, fieldX, fieldY));
  });

  it("places on empty ground with no enemy involved", () => {
    const host = makeHost();
    const aim = new DefenseGroundAim(host);
    aim.onPointerDown(pointer(1, barX, barY));
    aim.onPointerMove(pointer(1, fieldX, fieldY));
    aim.confirm(pointer(1, fieldX, fieldY, false));
    expect(host.beginSpellCast).toHaveBeenCalledWith("meteor");
    expect(host.groundAim).toEqual(expectedAim(host, fieldX, fieldY));
  });

  it("cancels when a drag is released back on the bar", () => {
    const host = makeHost();
    const aim = new DefenseGroundAim(host);
    aim.onPointerDown(pointer(1, barX, barY));
    aim.onPointerMove(pointer(1, barX + dragPx, barY));
    expect(aim.resolveRelease(pointer(1, barX, barY, false))).toBe("cancel");
    expect(host.beginSpellCast).not.toHaveBeenCalled();
  });

  it("does not follow the pointer until the drag threshold is crossed", () => {
    const host = makeHost({ groundAim: { x: 80, y: 0 } });
    const aim = new DefenseGroundAim(host);
    const preview = host.groundAim;
    aim.onPointerDown(pointer(1, barX, barY));
    aim.onPointerMove(pointer(1, barX + 2, barY - 2));
    expect(host.groundAim).toEqual(preview);
    expect(host.groundReticle.updatePosition).not.toHaveBeenCalled();
  });

  it("blocks the stick while the press sits on the UI band", () => {
    const host = makeHost();
    const aim = new DefenseGroundAim(host);
    aim.onPointerDown(pointer(1, barX, barY));
    expect(host.stick!.setExternalBlock).toHaveBeenCalledWith(
      expect.any(Function),
    );
    expect(host.groundReticle.updatePosition).not.toHaveBeenCalled();
  });

  it("blocks the stick while the pending cast is still armed", () => {
    const host = makeHost();
    const aim = new DefenseGroundAim(host);
    aim.onPointerDown(pointer(1, barX, barY));
    const setBlock = host.stick!.setExternalBlock as ReturnType<typeof vi.fn>;
    const block = setBlock.mock.calls.at(-1)?.[0] as () => boolean;
    expect(block()).toBe(true);
    host.pendingGroundCast = null;
    expect(block()).toBe(false);
  });

  it("leaves the stick alone when the scene has none", () => {
    const host = makeHost({ stick: undefined });
    const aim = new DefenseGroundAim(host);
    aim.onPointerDown(pointer(1, barX, barY));
    expect(host.beginSpellCast).not.toHaveBeenCalled();
  });

  it("ignores a second pointer that did not arm the gesture", () => {
    const host = makeHost();
    const aim = new DefenseGroundAim(host);
    aim.onPointerDown(pointer(1, fieldX, fieldY));
    const preview = host.groundAim;
    aim.onPointerMove(pointer(2, fieldX + dragPx, fieldY));
    expect(host.groundAim).toEqual(preview);
  });

  it("ignores a pointer for a spell the catalog does not hold", () => {
    const host = makeHost({ pendingGroundCast: "no_such_spell" });
    const aim = new DefenseGroundAim(host);
    const preview = host.groundAim;
    aim.onPointerDown(pointer(1, fieldX, fieldY));
    expect(host.groundAim).toEqual(preview);
    expect(host.groundReticle.updatePosition).not.toHaveBeenCalled();
  });

  it("confirm does nothing when no ground cast is armed", () => {
    const host = makeHost({ pendingGroundCast: null });
    const aim = new DefenseGroundAim(host);
    expect(aim.confirm(pointer(1, fieldX, fieldY, false))).toBe(false);
    expect(host.beginSpellCast).not.toHaveBeenCalled();
  });

  it("ignores a press when no ground cast is armed", () => {
    const host = makeHost({ pendingGroundCast: null });
    const aim = new DefenseGroundAim(host);
    aim.onPointerDown(pointer(1, fieldX, fieldY));
    expect(host.groundReticle.updatePosition).not.toHaveBeenCalled();
    expect(host.stick!.setExternalBlock).not.toHaveBeenCalled();
  });

  it("ignores a move from a pointer that is already up", () => {
    const host = makeHost();
    const aim = new DefenseGroundAim(host);
    aim.onPointerDown(pointer(1, fieldX, fieldY));
    const preview = host.groundAim;
    aim.onPointerMove(pointer(1, fieldX + dragPx, fieldY, false));
    expect(host.groundAim).toEqual(preview);
  });

  it("keeps following once the drag threshold has been crossed", () => {
    const host = makeHost();
    const aim = new DefenseGroundAim(host);
    aim.onPointerDown(pointer(1, barX, barY));
    aim.onPointerMove(pointer(1, fieldX, fieldY));
    aim.onPointerMove(pointer(1, fieldX + dragPx, fieldY));
    expect(host.groundAim).toEqual(expectedAim(host, fieldX + dragPx, fieldY));
  });

  it("clamps an aim behind a solid structure to the player's sight line", () => {
    // Solid block over x 145..175, y 170..230; player at (40, 200).
    const grid = buildNavGrid(
      [{ x: 160, y: 200, w: 30, h: 60 }],
      16,
      0,
      undefined,
      undefined,
      { minX: 0, minY: 0, maxX: 400, maxY: 400 },
    );
    const host = makeHost({ sightGrid: () => grid });
    const aim = new DefenseGroundAim(host);
    (
      aim as unknown as { updateFromPointer(p: unknown): void }
    ).updateFromPointer({ x: 280, y: 200 });

    const placed = host.groundAim!;
    expect(placed.x).toBeGreaterThan(80);
    expect(placed.x).toBeLessThan(145);
    expect(playerHasSight(grid, 40, 200, placed.x, placed.y)).toBe(true);
    expect(host.groundReticle.updatePosition).toHaveBeenCalledWith(
      placed.x,
      placed.y,
    );
  });

  it("pushes the ground-aim modality while armed and pops it after", () => {
    const host = makeHost();
    syncDefenseGroundAimModality(host.scene, "meteor");
    syncDefenseGroundAimModality(host.scene, "meteor");
    expect(
      isInputModalityActive(host.scene, INPUT_MODALITY.defenseGroundAim.id),
    ).toBe(true);
    syncDefenseGroundAimModality(host.scene, null);
    syncDefenseGroundAimModality(host.scene, null);
    expect(
      isInputModalityActive(host.scene, INPUT_MODALITY.defenseGroundAim.id),
    ).toBe(false);
  });
});
