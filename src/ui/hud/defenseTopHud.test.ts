import { describe, expect, it } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import {
  barRatio,
  campaignHudSubtitle,
  createDefenseTopHud,
  defenseTopHudLayout,
  formatCount,
  formatSpawnProgress,
  splitHudHeader,
} from "./defenseTopHud";

describe("defenseTopHud", () => {
  it("lays out crest row, bars and progress inside the band", () => {
    const L = defenseTopHudLayout(540, 20, 146);
    expect(L.top).toBe(20);
    expect(L.height).toBe(126);
    expect(L.debugX + L.debugW).toBe(540 - L.pad);
    expect(L.settingsX + L.settingsW).toBeLessThan(L.debugX);
    expect(L.enemiesX + L.enemiesW).toBeLessThan(L.settingsX);
    expect(L.settingsH).toBe(L.row1H);
    expect(L.barsY).toBeGreaterThan(L.row1Y + 40);
    expect(L.progressY).toBeGreaterThan(L.barsY + L.barH);
    expect(L.progressY + 14).toBeLessThanOrEqual(L.top + L.height);
    expect(defenseTopHudLayout(540, 0, 10).height).toBe(96);
  });

  it("fits the taller 159 px band: crest row, bars, then the progress row", () => {
    const L = defenseTopHudLayout(540, 0, 159);
    expect(L.row1Y + L.row1H).toBeLessThan(L.barsY);
    expect(L.barsY + L.barH).toBeLessThan(L.progressY);
    expect(L.progressY + 14).toBeLessThanOrEqual(159);
    // Room for the killed count on the left and "17/29 spawned" on the right.
    expect(L.progX).toBeGreaterThan(L.pad + 100);
    expect(L.progX + L.progW).toBeLessThan(540 - L.pad - 100);
    expect(L.debugH).toBe(L.row1H);
  });

  it("adds the reward to the campaign subtitle and formats spawn progress", () => {
    expect(campaignHudSubtitle("Campaign", 85)).toBe("Campaign · 85g reward");
    expect(campaignHudSubtitle("Campaign", 0)).toBe("Campaign");
    expect(formatSpawnProgress(17, 29)).toBe("17/29");
    expect(formatSpawnProgress(4.6, 0)).toBe("4");
  });

  it("formats ratios, spawn progress and headers", () => {
    expect(barRatio(5, 10)).toBe(0.5);
    expect(barRatio(20, 10)).toBe(1);
    expect(barRatio(-1, 10)).toBe(0);
    expect(barRatio(1, 0)).toBe(0);
    expect(formatCount(3)).toBe("3");
    expect(formatCount(12.7)).toBe("12");
    expect(formatCount(-4)).toBe("0");
    expect(splitHudHeader("Night 6", "Campaign")).toEqual({
      title: "Night 6",
      subtitle: "Campaign",
    });
    expect(splitHudHeader("Endless · Ghoul +1", "x")).toEqual({
      title: "Endless",
      subtitle: "Ghoul +1",
    });
  });

  it("updates texts and bar fills, and hides everything", () => {
    const scene = fakeScene();
    const hud = createDefenseTopHud(
      asScene(scene),
      defenseTopHudLayout(540, 0, 126),
    );
    hud.update({
      title: "Night 6",
      subtitle: "Campaign",
      livingEnemies: 12,
      wallHp: 74,
      wallHpMax: 100,
      playerHp: 0,
      playerHpMax: 136,
      heroTag: " ∞",
      spawned: 17,
      slain: 12,
      spawnTotal: 29,
    });
    const texts = hud.roots
      .map((r) => (r as unknown as FakeGameObject).last?.("setText")?.[0])
      .filter(Boolean);
    expect(texts).toEqual(
      expect.arrayContaining([
        "Night 6",
        "Campaign",
        "12",
        "74/100",
        "0/136 ∞",
        "17/29",
        "spawned",
        "12",
        "ENEMIES",
      ]),
    );
    hud.setVisible(false);
    expect(
      hud.roots.every(
        (r) => (r as unknown as FakeGameObject).visible === false,
      ),
    ).toBe(true);
  });

  it("writes text and bar sizes only when the state changes", () => {
    const scene = fakeScene();
    const hud = createDefenseTopHud(
      asScene(scene),
      defenseTopHudLayout(540, 0, 126),
    );
    const total = (method: string) =>
      hud.roots.reduce<number>(
        (n, r) => n + (r as unknown as FakeGameObject).callsTo(method).length,
        0,
      );
    const state = {
      title: "Night 6",
      subtitle: "Campaign",
      livingEnemies: 12,
      wallHp: 74,
      wallHpMax: 100,
      playerHp: 50,
      playerHpMax: 136,
      heroTag: "",
      spawned: 17,
      slain: 12,
      spawnTotal: 29,
    };

    hud.update(state);
    const texts = total("setText");
    const sizes = total("setDisplaySize");
    expect(texts).toBeGreaterThan(0);
    expect(sizes).toBe(4);

    hud.update(state);
    expect(total("setText")).toBe(texts);
    expect(total("setDisplaySize")).toBe(sizes);

    // Slain moves the red fill and the killed count.
    hud.update({ ...state, slain: 13 });
    expect(total("setText")).toBe(texts + 1);
    expect(total("setDisplaySize")).toBe(sizes + 1);

    hud.update({ ...state, slain: 13, wallHp: 50 });
    expect(total("setText")).toBe(texts + 2);
    expect(total("setDisplaySize")).toBe(sizes + 2);

    hud.update({ ...state, slain: 13, wallHp: 50, spawned: 18 });
    expect(total("setText")).toBe(texts + 3);
  });

  it("keeps empty fills hidden when the HUD is shown again", () => {
    const scene = fakeScene();
    const hud = createDefenseTopHud(
      asScene(scene),
      defenseTopHudLayout(540, 0, 126),
    );
    const before = hud.roots.length;
    hud.update({
      title: "Night 1",
      subtitle: "Campaign",
      livingEnemies: 0,
      wallHp: 0,
      wallHpMax: 100,
      playerHp: 0,
      playerHpMax: 100,
      heroTag: "",
      spawned: 0,
      slain: 0,
      spawnTotal: 0,
    });
    const hiddenAfterUpdate = hud.roots.filter(
      (r) => (r as unknown as FakeGameObject).visible === false,
    );
    // Wall, hero, spawned and slain fills are all empty, the eight Nine Lives
    // pips stay hidden until the buffer arms, the heal flash stays hidden,
    // and so does the empty wall tier line.
    expect(hiddenAfterUpdate).toHaveLength(14);
    expect(hud.roots).toHaveLength(before);

    hud.setVisible(false);
    hud.setVisible(true);
    const hiddenAfterShow = hud.roots.filter(
      (r) => (r as unknown as FakeGameObject).visible === false,
    );
    expect(hiddenAfterShow).toEqual(hiddenAfterUpdate);

    // Updating while hidden must not re-show fills either.
    hud.setVisible(false);
    hud.update({
      title: "Night 1",
      subtitle: "Campaign",
      livingEnemies: 1,
      wallHp: 50,
      wallHpMax: 100,
      playerHp: 50,
      playerHpMax: 100,
      heroTag: "",
      spawned: 1,
      slain: 0,
      spawnTotal: 4,
    });
    expect(
      hud.roots.every(
        (r) => (r as unknown as FakeGameObject).visible === false,
      ),
    ).toBe(true);
    hud.setVisible(true);
    // One empty fill stays hidden, plus the eight Nine Lives pips (unarmed),
    // the hero-bar heal flash and the empty wall tier line.
    expect(
      hud.roots.filter(
        (r) => (r as unknown as FakeGameObject).visible === false,
      ),
    ).toHaveLength(11);
  });

  it("shows the active wall tier names under the wall bar", () => {
    const scene = fakeScene();
    const hud = createDefenseTopHud(
      asScene(scene),
      defenseTopHudLayout(540, 0, 126),
    );
    const state = {
      title: "Night 6",
      subtitle: "Campaign",
      livingEnemies: 1,
      wallHp: 100,
      wallHpMax: 100,
      playerHp: 60,
      playerHpMax: 100,
      heroTag: "",
      spawned: 1,
      slain: 0,
      spawnTotal: 4,
    };
    hud.update({ ...state, wallTiers: "Twin Sentries · Gate Scorpions" });
    const tiers = hud.roots.find(
      (r) =>
        (r as unknown as FakeGameObject).last?.("setText")?.[0] ===
        "Twin Sentries · Gate Scorpions",
    ) as unknown as FakeGameObject | undefined;
    expect(tiers).toBeDefined();
    expect(tiers!.visible).toBe(true);
    // Showing the HUD again leaves a filled tier line visible.
    hud.setVisible(false);
    hud.setVisible(true);
    expect(tiers!.visible).toBe(true);
    hud.update({ ...state, wallTiers: "" });
    expect(tiers!.visible).toBe(false);
    // Showing the HUD again leaves an empty tier line hidden.
    hud.setVisible(false);
    hud.setVisible(true);
    expect(tiers!.visible).toBe(false);
  });

  it("flashes the hero bar when a wind heals, then fades", () => {
    const scene = fakeScene();
    const hud = createDefenseTopHud(
      asScene(scene),
      defenseTopHudLayout(540, 0, 126),
    );
    const glow = scene
      .made("rectangle")
      .filter((r) => r.args[4] === 0xfff2c4) as FakeGameObject[];
    expect(glow).toHaveLength(1);
    expect(glow[0]!.visible).toBe(false);
    const state = (now: number) => ({
      title: "Night 6",
      subtitle: "Campaign",
      livingEnemies: 1,
      wallHp: 100,
      wallHpMax: 100,
      playerHp: 60,
      playerHpMax: 100,
      heroTag: "",
      spawned: 1,
      slain: 0,
      spawnTotal: 4,
      now,
    });
    hud.pulseHero(1000);
    expect(glow[0]!.visible).toBe(true);
    expect(glow[0]!.alpha).toBeCloseTo(0.55);
    hud.update(state(1500));
    expect(glow[0]!.visible).toBe(false);
    expect(glow[0]!.alpha).toBe(0);
  });

  it("shows one pip per Nine Lives charge under the hero bar", () => {
    const scene = fakeScene();
    const hud = createDefenseTopHud(
      asScene(scene),
      defenseTopHudLayout(540, 0, 126),
    );
    const pips = scene
      .made("rectangle")
      .filter((r) => r.args[2] === 14 && r.args[3] === 6) as FakeGameObject[];
    expect(pips).toHaveLength(8);
    expect(pips.every((p) => p.visible === false)).toBe(true);
    hud.update({
      title: "Night 6",
      subtitle: "Campaign",
      livingEnemies: 3,
      wallHp: 100,
      wallHpMax: 100,
      playerHp: 1,
      playerHpMax: 100,
      heroTag: "",
      spawned: 1,
      slain: 0,
      spawnTotal: 4,
      nineLives: { armed: true, charges: 5, max: 8 },
    });
    expect(pips.filter((p) => p.visible)).toHaveLength(8);
    // Charges left are gold; spent ones stay as dim sockets.
    expect(pips[4]!.last("setFillStyle")).toEqual([0xe8c46a, 1]);
    expect(pips[5]!.last("setFillStyle")).toEqual([0x4a3f35, 1]);
    hud.update({
      title: "Night 6",
      subtitle: "Campaign",
      livingEnemies: 3,
      wallHp: 100,
      wallHpMax: 100,
      playerHp: 90,
      playerHpMax: 100,
      heroTag: "",
      spawned: 1,
      slain: 0,
      spawnTotal: 4,
    });
    expect(pips.filter((p) => p.visible)).toHaveLength(0);
  });

  it("hides the wall bar on a no-wall street raid", () => {
    const scene = fakeScene();
    const hud = createDefenseTopHud(
      asScene(scene),
      defenseTopHudLayout(540, 0, 126),
      200,
      { showWall: false },
    );
    hud.update({
      title: "Reverse siege",
      subtitle: "Market street",
      livingEnemies: 3,
      wallHp: 100,
      wallHpMax: 100,
      playerHp: 80,
      playerHpMax: 100,
      heroTag: "",
      spawned: 2,
      slain: 1,
      spawnTotal: 15,
      wallTiers: "Sentry",
    });
    const texts = hud.roots
      .map((r) => (r as unknown as FakeGameObject).last?.("setText")?.[0])
      .filter(Boolean);
    expect(texts).toEqual(
      expect.arrayContaining([
        "Reverse siege",
        "Market street",
        "HERO",
        "80/100",
      ]),
    );
    expect(texts).not.toEqual(expect.arrayContaining(["WALL", "100/100"]));
    hud.setVisible(false);
    hud.setVisible(true);
  });
});
