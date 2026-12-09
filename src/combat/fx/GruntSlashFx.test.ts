import Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import {
  GRUNT_SLASH_ECHO_DELAY_MS,
  GRUNT_SLASH_ECHO_LOOK,
  GRUNT_SLASH_LOOK,
  spawnGruntSlashEcho,
  styleGruntSlash,
} from "./GruntSlashFx";

const UPDATE = Phaser.Animations.Events.ANIMATION_UPDATE;
const START = Phaser.Animations.Events.ANIMATION_START;
const COMPLETE = Phaser.Animations.Events.ANIMATION_COMPLETE;

function sprite(scene: ReturnType<typeof fakeScene>): FakeGameObject {
  return asScene(scene).add.sprite(
    10,
    20,
    "fx_melee_grunt",
  ) as unknown as FakeGameObject;
}

describe("GRUNT_SLASH_LOOK", () => {
  it("covers all five sheet frames and the echo is fainter than the swipe", () => {
    expect(GRUNT_SLASH_LOOK).toHaveLength(5);
    expect(GRUNT_SLASH_ECHO_LOOK).toHaveLength(5);
    GRUNT_SLASH_LOOK.forEach((look, i) => {
      expect(GRUNT_SLASH_ECHO_LOOK[i]!.alpha).toBeLessThan(look.alpha);
      expect(GRUNT_SLASH_ECHO_LOOK[i]!.scale).toBeGreaterThan(look.scale * 0.9);
    });
  });
});

describe("styleGruntSlash", () => {
  it("blends additively and opens at the first frame's size and opacity", () => {
    const scene = fakeScene();
    const s = sprite(scene);
    styleGruntSlash(s as never, 100, 80);
    expect(s.last("setBlendMode")).toEqual([Phaser.BlendModes.ADD]);
    const first = GRUNT_SLASH_LOOK[0]!;
    expect(s.last("setDisplaySize")).toEqual([
      100 * first.scale,
      80 * first.scale,
    ]);
    expect(s.alpha).toBe(first.alpha);
  });

  it("resizes and fades per sheet frame as the clip advances", () => {
    const scene = fakeScene();
    const s = sprite(scene);
    styleGruntSlash(s as never, 100, 80);
    for (let frame = 0; frame < GRUNT_SLASH_LOOK.length; frame++) {
      s.emit(UPDATE, {}, { textureFrame: frame }, s);
      const look = GRUNT_SLASH_LOOK[frame]!;
      expect(s.last("setDisplaySize")).toEqual([
        100 * look.scale,
        80 * look.scale,
      ]);
      expect(s.alpha).toBe(look.alpha);
    }
  });

  it("ignores frames outside the table", () => {
    const scene = fakeScene();
    const s = sprite(scene);
    styleGruntSlash(s as never, 100, 80);
    const sizes = s.callsTo("setDisplaySize").length;
    s.emit(UPDATE, {}, { textureFrame: 9 }, s);
    expect(s.callsTo("setDisplaySize")).toHaveLength(sizes);
  });
});

describe("spawnGruntSlashEcho", () => {
  function main(scene: ReturnType<typeof fakeScene>) {
    const m = sprite(scene);
    m.rotation = 1.25;
    m.flipX = true;
    m.depth = 8;
    return m;
  }

  it("copies the pose, hides until the delayed clip starts, then follows its own look", () => {
    const scene = fakeScene();
    const m = main(scene);
    const echo = spawnGruntSlashEcho(
      asScene(scene),
      m as never,
      "melee_fx_grunt",
      1.4,
      100,
      80,
    ) as unknown as FakeGameObject;
    expect(echo.last("setRotation")).toEqual([1.25]);
    expect(echo.last("setFlipX")).toEqual([true]);
    expect(echo.last("setDepth")![0]).toBeLessThan(8);
    expect(echo.last("setBlendMode")).toEqual([Phaser.BlendModes.ADD]);
    expect(echo.last("setVisible")).toEqual([false]);
    expect(echo.last("playAfterDelay")).toEqual([
      "melee_fx_grunt",
      GRUNT_SLASH_ECHO_DELAY_MS / 1.4,
    ]);
    expect((echo.anims as { timeScale: number }).timeScale).toBe(1.4);

    echo.emit(START, {}, {}, echo);
    expect(echo.last("setVisible")).toEqual([true]);
    echo.emit(UPDATE, {}, { textureFrame: 2 }, echo);
    const look = GRUNT_SLASH_ECHO_LOOK[2]!;
    expect(echo.last("setDisplaySize")).toEqual([
      100 * look.scale,
      80 * look.scale,
    ]);
    expect(echo.alpha).toBe(look.alpha);
  });

  it("returns the echo sprite to the pool when its clip completes", () => {
    const scene = fakeScene();
    const echo = spawnGruntSlashEcho(
      asScene(scene),
      main(scene) as never,
      "melee_fx_grunt",
      1,
      100,
      80,
    ) as unknown as FakeGameObject;
    echo.emit(COMPLETE);
    expect(echo.destroyed).toBe(false);
    expect(echo.active).toBe(false);
    expect(echo.visible).toBe(false);
  });
});
