import { describe, expect, it, vi } from "vitest";
import { defenseWorldToScreen } from "../../world/defenseCamera";
import { fakeGameObject, fakeScene } from "../../test/fakeScene";
import {
  defenseSceneE2eCenterCameraOn,
  defenseSceneE2eFlushTangentPosition,
  defenseSceneE2eGetDefenseCameraScroll,
  defenseSceneE2eMaxPlayerObstacleOverlapPx,
  defenseSceneE2eObstacleArcadeBodyAabb,
  defenseSceneE2eObstacleBlockerAabb,
  defenseSceneE2eObstacleBumpProbe,
  defenseSceneE2ePlayerBodyRadius,
  defenseSceneE2eResolvePlayerObstacleOverlap,
  defenseSceneE2eSetPlayerPosition,
  defenseSceneE2eSetShowEnemyPaths,
  defenseSceneE2eWorldPointToScreen,
} from "./DefenseSceneE2EObstacles";
import type { DefenseSceneE2eDelegate } from "./DefenseSceneE2ETypes";

type Body = {
  center: { x: number; y: number };
  halfWidth: number;
  reset(x: number, y: number): void;
  setVelocity: ReturnType<typeof vi.fn>;
  updateCenter: ReturnType<typeof vi.fn>;
};

/** A scene with one 40 x 20 blocker and a 20 px-wide player body. */
function obstacleScene(): {
  scene: DefenseSceneE2eDelegate;
  body: Body;
  collide: ReturnType<typeof vi.fn>;
  centerOn: ReturnType<typeof vi.fn>;
  group: { getChildren: () => unknown[] };
} {
  const base = fakeScene({ width: 540, height: 1200 });
  const body: Body = {
    center: { x: 50, y: 50 },
    halfWidth: 10,
    reset(x, y) {
      body.center = { x, y };
    },
    setVelocity: vi.fn(),
    updateCenter: vi.fn(),
  };
  const sprite = Object.assign(fakeGameObject("sprite", [50, 50]), { body });
  const collide = vi.fn();
  const centerOn = vi.fn();
  const group = { getChildren: () => [] as unknown[] };
  const scene = {
    ...base,
    physics: { world: { collide } },
    cameras: { main: { ...base.cameras.main, centerOn } },
    run: {
      player: { sprite },
      obstacleBlockers: [{ x: 50, y: 50, w: 40, h: 20 }],
      obstacleGroup: group,
    },
  } as unknown as DefenseSceneE2eDelegate;
  return { scene, body, collide, centerOn, group };
}

describe("defenseSceneE2eSetPlayerPosition", () => {
  it("moves the sprite by the body-centre delta and centres the camera", () => {
    const { scene, body, collide, centerOn } = obstacleScene();
    defenseSceneE2eSetPlayerPosition(scene, 60, 70);
    expect(scene.run.player.sprite.x).toBe(60);
    expect(scene.run.player.sprite.y).toBe(70);
    expect(body.center).toEqual({ x: 60, y: 70 });
    expect(body.setVelocity).toHaveBeenCalledWith(0, 0);
    expect(collide).toHaveBeenCalledWith(
      scene.run.player.sprite,
      scene.run.obstacleGroup,
    );
    expect(centerOn).toHaveBeenCalledWith(60, 70);
  });

  it("uses the sprite position when the body is absent", () => {
    const { scene, centerOn } = obstacleScene();
    scene.run.player.sprite.body = null;
    defenseSceneE2eSetPlayerPosition(scene, 10, 20);
    expect(scene.run.player.sprite.x).toBe(10);
    expect(scene.run.player.sprite.y).toBe(20);
    expect(centerOn).toHaveBeenCalledWith(10, 20);
  });
});

describe("obstacle AABBs and overlap", () => {
  it("converts the blocker centre and size to a world AABB", () => {
    const { scene } = obstacleScene();
    expect(defenseSceneE2eObstacleBlockerAabb(scene, 0)).toEqual({
      left: 30,
      top: 40,
      right: 70,
      bottom: 60,
      w: 40,
      h: 20,
      cx: 50,
      cy: 50,
    });
    expect(() => defenseSceneE2eObstacleBlockerAabb(scene, 4)).toThrow(
      /out of range/,
    );
  });

  it("reads an Arcade static body's world bounds", () => {
    const { scene, group } = obstacleScene();
    group.getChildren = () => [
      {
        body: {
          width: 40,
          height: 20,
          getBounds(b: Record<string, number>) {
            Object.assign(b, { x: 10, y: 20, right: 50, bottom: 40 });
            return b;
          },
        },
      },
    ];
    expect(defenseSceneE2eObstacleArcadeBodyAabb(scene, 0)).toEqual({
      left: 10,
      top: 20,
      right: 50,
      bottom: 40,
      w: 40,
      h: 20,
      cx: 30,
      cy: 30,
    });
    group.getChildren = () => [];
    expect(() => defenseSceneE2eObstacleArcadeBodyAabb(scene, 0)).toThrow(
      /missing/,
    );
  });

  it("reports the body radius and the deepest overlap", () => {
    const { scene } = obstacleScene();
    expect(defenseSceneE2ePlayerBodyRadius(scene)).toBe(10);
    expect(defenseSceneE2eMaxPlayerObstacleOverlapPx(scene)).toBeGreaterThan(0);
    (scene.run.player.sprite.body as unknown as Body).center = {
      x: 500,
      y: 500,
    };
    expect(defenseSceneE2eMaxPlayerObstacleOverlapPx(scene)).toBe(0);
    expect(defenseSceneE2eMaxPlayerObstacleOverlapPx(scene, 9)).toBe(0);
    (scene.run.obstacleBlockers as unknown[]).push(undefined);
    expect(defenseSceneE2eMaxPlayerObstacleOverlapPx(scene)).toBe(0);
    scene.run.player.sprite.body = null;
    expect(defenseSceneE2eMaxPlayerObstacleOverlapPx(scene)).toBe(0);
    expect(defenseSceneE2ePlayerBodyRadius(scene)).toBe(0);
  });
});

describe("defenseSceneE2eObstacleBumpProbe", () => {
  it("computes the edge error and side for each approach", () => {
    const { scene, body } = obstacleScene();
    const probe = (
      x: number,
      y: number,
      approach: "north" | "south" | "east" | "west",
    ) => {
      body.center = { x, y };
      return defenseSceneE2eObstacleBumpProbe(scene, 0, approach);
    };
    expect(probe(50, 72, "north")).toMatchObject({
      edgeErrPx: 2,
      pastCenter: false,
    });
    expect(probe(50, 28, "south")).toMatchObject({
      edgeErrPx: 2,
      pastCenter: false,
    });
    expect(probe(18, 50, "east")).toMatchObject({
      edgeErrPx: 2,
      pastCenter: true,
    });
    expect(probe(82, 50, "west")).toMatchObject({
      edgeErrPx: 2,
      pastCenter: true,
    });
    expect(() => defenseSceneE2eObstacleBumpProbe(scene, 3, "north")).toThrow(
      /out of range/,
    );
    expect(
      defenseSceneE2eObstacleBumpProbe(scene, 0, "bogus" as unknown as "north"),
    ).toMatchObject({
      surfaceGapPx: expect.any(Number),
      edgeErrPx: expect.any(Number),
    });
  });
});

describe("camera and tangent helpers", () => {
  it("places the player on the tangent line beyond each face", () => {
    const { scene } = obstacleScene();
    expect(defenseSceneE2eFlushTangentPosition(scene, 0, "north", 2)).toEqual({
      x: 50,
      y: 72,
    });
    expect(defenseSceneE2eFlushTangentPosition(scene, 0, "south", 2)).toEqual({
      x: 50,
      y: 28,
    });
    expect(defenseSceneE2eFlushTangentPosition(scene, 0, "east", 2)).toEqual({
      x: 18,
      y: 50,
    });
    expect(defenseSceneE2eFlushTangentPosition(scene, 0, "west", 2)).toEqual({
      x: 82,
      y: 50,
    });
  });

  it("centres the camera, reads its scroll and maps a world point", () => {
    const { scene } = obstacleScene();
    defenseSceneE2eCenterCameraOn(scene, 120, 240);
    expect(scene.cameras.main.centerOn).toHaveBeenCalledWith(120, 240);
    expect(defenseSceneE2eGetDefenseCameraScroll(scene)).toEqual({
      x: 0,
      y: 0,
    });
    expect(defenseSceneE2eWorldPointToScreen(scene, 10, 20)).toEqual(
      defenseWorldToScreen(scene.cameras.main, 10, 20),
    );
  });

  it("resolves overlap and toggles the path overlay without throwing", () => {
    const { scene, collide } = obstacleScene();
    defenseSceneE2eResolvePlayerObstacleOverlap(scene);
    expect(collide).toHaveBeenCalled();
    defenseSceneE2eSetShowEnemyPaths(scene, true);
    defenseSceneE2eSetShowEnemyPaths(scene, false);
  });
});
