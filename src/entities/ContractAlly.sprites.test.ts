import { describe, expect, it } from "vitest";
import { contractAllyClipTexture } from "../content/contractAllySprites";
import {
  asScene,
  fakeGameObject,
  fakeScene,
  type FakeGameObject,
} from "../test/fakeScene";
import {
  beginContractAllySupportAction,
  createContractAlly,
  faceContractAlly,
  retireContractAlly,
  syncContractAllyPresentation,
  type ContractAllySpec,
} from "./ContractAlly";

const SPEC: ContractAllySpec = {
  allyId: "militia-captain",
  displayName: "Captain Thess",
  textureKey: "enemy_bruiser",
  maxHp: 100,
  damage: 8,
  damageType: "slashing",
  moveSpeedWu: 50,
  bodyRadiusWu: 12,
  windupMs: 100,
  activeMs: 80,
  recoveryMs: 120,
  rangeWu: 40,
  arcDeg: 90,
  role: "tank",
  kit: { interceptRangeWu: 300 },
};

function fakeSprite(ally: { sprite: unknown }): FakeGameObject {
  return ally.sprite as unknown as FakeGameObject;
}

function sceneWithSheets(keys: string[]) {
  const scene = fakeScene({ textures: keys });
  const sprite = (x: number, y: number, key: string) => {
    const go = fakeGameObject("physics.sprite", [x, y, key]);
    go.scene = scene;
    const body = go.body as Record<string, unknown>;
    body.setCircle = () => go.body;
    return go;
  };
  (scene as unknown as { physics: unknown }).physics = { add: { sprite } };
  return scene;
}

describe("ContractAlly sprites", () => {
  it("spawns the idle sheet at hero scale when the texture is loaded", () => {
    const idle = contractAllyClipTexture("militia-captain", "idle");
    const scene = sceneWithSheets([idle]);
    const ally = createContractAlly(asScene(scene), {
      id: "a1",
      spec: SPEC,
      x: 10,
      y: 20,
    });
    expect(ally.sprite.texture.key).toBe(idle);
    expect(fakeSprite(ally).last("setFlipX")?.[0]).toBe(false);
    expect(ally.supportActionMs).toBe(0);
    expect(ally.moving).toBe(false);
  });

  it("keeps the combat template when the sheet is missing", () => {
    const scene = sceneWithSheets([]);
    const ally = createContractAlly(asScene(scene), {
      id: "a1",
      spec: SPEC,
      x: 10,
      y: 20,
    });
    expect(ally.sprite.texture.key).not.toBe(
      contractAllyClipTexture("militia-captain", "idle"),
    );
  });

  it("faces eight directions on a loaded sheet and still flips placeholder art", () => {
    const idle = contractAllyClipTexture("militia-captain", "idle");
    const loaded = createContractAlly(asScene(sceneWithSheets([idle])), {
      id: "a1",
      spec: SPEC,
      x: 0,
      y: 0,
    });
    faceContractAlly(loaded, -4, 0);
    expect(loaded.facing).toBeCloseTo(Math.PI);
    expect(fakeSprite(loaded).last("setFlipX")?.[0]).toBe(false);

    const fallback = createContractAlly(asScene(sceneWithSheets([])), {
      id: "a2",
      spec: SPEC,
      x: 0,
      y: 0,
    });
    faceContractAlly(fallback, -4, 0);
    expect(fakeSprite(fallback).last("setFlipX")?.[0]).toBe(true);
  });

  it("plays walk while moving and attack during a support action", () => {
    const idle = contractAllyClipTexture("militia-captain", "idle");
    const walk = contractAllyClipTexture("militia-captain", "walk");
    const attack = contractAllyClipTexture("militia-captain", "attack");
    const scene = sceneWithSheets([idle, walk, attack]);
    scene.anims.create({
      key: `${walk}_e`,
    });
    scene.anims.create({
      key: `${attack}_s`,
    });
    const ally = createContractAlly(asScene(scene), {
      id: "a1",
      spec: SPEC,
      x: 0,
      y: 0,
    });
    ally.facing = 0;
    ally.moving = true;
    syncContractAllyPresentation(ally);
    expect(fakeSprite(ally).last("play")?.[0]).toBe(`${walk}_e`);

    beginContractAllySupportAction(ally, 0, 10);
    expect(ally.supportActionMs).toBe(800);
    expect(ally.facing).toBeCloseTo(Math.PI / 2);
    syncContractAllyPresentation(ally);
    expect(fakeSprite(ally).last("play")?.[0]).toBe(`${attack}_s`);
  });

  it("skips presentation when the sheet is not loaded", () => {
    const ally = createContractAlly(asScene(sceneWithSheets([])), {
      id: "a1",
      spec: SPEC,
      x: 0,
      y: 0,
    });
    syncContractAllyPresentation(ally);
    expect(fakeSprite(ally).last("play")).toBeUndefined();
  });

  it("uses a measured attack duration when the sheet reports frames", () => {
    const idle = contractAllyClipTexture("militia-captain", "idle");
    const attack = contractAllyClipTexture("militia-captain", "attack");
    const scene = sceneWithSheets([idle, attack]);
    (
      scene.textures as unknown as {
        get: (key: string) => { getSourceImage: () => { width: number } };
      }
    ).get = (key: string) => ({
      getSourceImage: () => ({ width: key === attack ? 96 * 6 : 96 * 4 }),
    });
    const ally = createContractAlly(asScene(scene), {
      id: "a1",
      spec: SPEC,
      x: 0,
      y: 0,
    });
    beginContractAllySupportAction(ally, 4, 0);
    expect(ally.supportActionMs).toBe(600);
  });

  it("tints and fades a death, and destroys immediately without tweens", () => {
    const scene = sceneWithSheets([]);
    const ally = createContractAlly(asScene(scene), {
      id: "a1",
      spec: SPEC,
      x: 0,
      y: 0,
    });
    retireContractAlly(ally, true);
    expect(fakeSprite(ally).last("setTint")?.[0]).toBe(0x6d5c5c);
    expect(fakeSprite(ally).destroyed).toBe(false);
    const fade = scene.tweenConfigs.at(-1);
    (fade?.onComplete as (() => void) | undefined)?.();
    expect(fakeSprite(ally).destroyed).toBe(true);

    const bare = createContractAlly(asScene(sceneWithSheets([])), {
      id: "a2",
      spec: SPEC,
      x: 0,
      y: 0,
    });
    (bare.sprite as unknown as { scene: { tweens?: unknown } }).scene = {};
    retireContractAlly(bare, true);
    expect(fakeSprite(bare).destroyed).toBe(true);

    const cleared = createContractAlly(asScene(sceneWithSheets([])), {
      id: "a3",
      spec: SPEC,
      x: 0,
      y: 0,
    });
    retireContractAlly(cleared);
    expect(fakeSprite(cleared).destroyed).toBe(true);
  });
});
