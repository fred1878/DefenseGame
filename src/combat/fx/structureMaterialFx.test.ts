import { afterEach, describe, expect, it, vi } from "vitest";
import { asScene, finishTween, fakeScene } from "../../test/fakeScene";
import {
  destroyStructureMaterialFx,
  spawnStructureDestroyFx,
  spawnStructureHitDebris,
  structureMaterialFxLiveCount,
  STRUCTURE_FX_HIT_INTERVAL_MS,
  STRUCTURE_FX_MAX_PER_STRUCTURE,
} from "./structureMaterialFx";

type TweenCfg = Parameters<typeof finishTween>[0];

function tweens(scene: ReturnType<typeof fakeScene>): TweenCfg[] {
  return scene.tweens.add.mock.calls.map((c) => c[0] as TweenCfg);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("structure material fx", () => {
  it("sprays a few small pieces per debris kind", () => {
    const scene = fakeScene();
    expect(spawnStructureHitDebris(asScene(scene), "a", 10, 20, "chips")).toBe(
      5,
    );
    expect(
      spawnStructureHitDebris(asScene(scene), "b", 10, 20, "splinters"),
    ).toBe(4);
    expect(spawnStructureHitDebris(asScene(scene), "c", 10, 20, "sparks")).toBe(
      5,
    );
    expect(structureMaterialFxLiveCount(asScene(scene))).toBe(14);
  });

  it("throttles repeat hits on one structure and caps its live pieces", () => {
    const scene = fakeScene();
    const s = asScene(scene);
    expect(spawnStructureHitDebris(s, "a", 0, 0, "chips")).toBe(5);
    expect(spawnStructureHitDebris(s, "a", 0, 0, "chips")).toBe(0);
    scene.time.now = STRUCTURE_FX_HIT_INTERVAL_MS;
    expect(spawnStructureHitDebris(s, "a", 0, 0, "chips")).toBe(
      STRUCTURE_FX_MAX_PER_STRUCTURE - 5,
    );
    scene.time.now = STRUCTURE_FX_HIT_INTERVAL_MS * 2;
    expect(spawnStructureHitDebris(s, "a", 0, 0, "chips")).toBe(0);
    for (const t of tweens(scene)) finishTween(t);
    expect(structureMaterialFxLiveCount(s)).toBe(0);
    // Finished pieces are reused rather than allocated again.
    const made = scene.made("rectangle").length;
    scene.time.now = STRUCTURE_FX_HIT_INTERVAL_MS * 3;
    spawnStructureHitDebris(s, "a", 0, 0, "splinters");
    expect(scene.made("rectangle").length).toBe(made);
  });

  it("caps live pieces globally", () => {
    const scene = fakeScene();
    const s = asScene(scene);
    let total = 0;
    for (let i = 0; i < 30; i++) {
      total += spawnStructureDestroyFx(s, 0, 0, "rubble");
    }
    expect(total).toBe(72);
    expect(spawnStructureHitDebris(s, "z", 0, 0, "chips")).toBe(0);
  });

  it("breaks structures apart by style and leaves the keg alone", () => {
    const scene = fakeScene();
    const s = asScene(scene);
    expect(spawnStructureDestroyFx(s, 0, 0, "rubble")).toBe(15);
    expect(spawnStructureDestroyFx(s, 0, 0, "planks")).toBe(10);
    expect(spawnStructureDestroyFx(s, 0, 0, "splinters")).toBe(13);
    expect(spawnStructureDestroyFx(s, 0, 0, "plates")).toBe(12);
    expect(spawnStructureDestroyFx(s, 0, 0, "none")).toBe(0);
  });

  it("draws fewer, shorter pieces with reduced motion", () => {
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: true }),
    });
    const scene = fakeScene();
    const s = asScene(scene);
    expect(spawnStructureHitDebris(s, "a", 0, 0, "chips")).toBe(2);
    expect(spawnStructureDestroyFx(s, 0, 0, "planks")).toBe(2);
  });

  it("releases destruction pieces and frees a structure's slots one by one", () => {
    const scene = fakeScene();
    const s = asScene(scene);
    spawnStructureDestroyFx(s, 0, 0, "planks");
    spawnStructureHitDebris(s, "a", 0, 0, "splinters");
    const all = tweens(scene);
    // One hit piece ends while the others stay live.
    finishTween(all[all.length - 1]!);
    expect(structureMaterialFxLiveCount(s)).toBe(all.length - 1);
    for (const t of all.slice(0, -1)) finishTween(t);
    expect(structureMaterialFxLiveCount(s)).toBe(0);
  });

  it("treats a scene without a clock as time 0", () => {
    const scene = fakeScene();
    (scene as unknown as { time?: unknown }).time = undefined;
    const s = asScene(scene);
    expect(spawnStructureHitDebris(s, "a", 0, 0, "chips")).toBe(5);
    expect(spawnStructureHitDebris(s, "a", 0, 0, "chips")).toBe(0);
  });

  it("registers pieces with the world and cleans up on shutdown", () => {
    const scene = fakeScene();
    const s = asScene(scene);
    const register = vi.fn();
    spawnStructureHitDebris(s, "a", 0, 0, "sparks", register);
    expect(register).toHaveBeenCalledTimes(5);
    scene.events.emit("shutdown");
    expect(structureMaterialFxLiveCount(s)).toBe(0);
    destroyStructureMaterialFx(s);
  });
});
