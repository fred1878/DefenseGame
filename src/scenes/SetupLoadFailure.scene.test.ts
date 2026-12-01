import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TownScene } from "./TownScene";
import type { EndlessModeSetupScene } from "./EndlessModeSetupScene";
import type { WavePlannerSetupScene } from "./WavePlannerSetupScene";
import type { StaticServer } from "../test/scene/staticServer";
import { getDataStore } from "../core/registryKeys";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import {
  findText,
  tapText,
  tapTown,
  waitForScene,
} from "../test/scene/sceneFlow";

const ENDLESS = "TownEndlessSetup";
const PLANNER = "TownWavePlannerSetup";
const ROSTER_DATA = /\/data\/enemies\.json/;

/** Roster data fails to load: the setup scenes show the fatal panel, Retry recovers. */
describe("Setup scenes when the roster data fails to load (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let town: TownScene;
  let server: StaticServer;
  let fail: (status?: number) => void = () => {};
  const h = () => boot.h;
  const ready = () =>
    isTownReachableReady(h().game, getDataStore(town.registry));
  const dataRequests = () =>
    server.requests.filter((r) => ROSTER_DATA.test(r)).length;
  const settle = async () => {
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 0));
      h().step(1);
    }
  };

  beforeAll(async () => {
    seedMathRandom(13);
    boot = await bootToTown({
      beforeBoot: (s) => {
        server = s;
        fail = s.hold(ROSTER_DATA);
      },
    });
    town = boot.town;
  });

  afterAll(async () => {
    fail();
    await boot?.teardown();
  });

  it("endless: skeleton, then the fatal panel; Close leaves the setup scene", async () => {
    expect(ready()).toBe(false);
    town.e2eOpenEndlessPanel();
    const setup = await waitForScene<EndlessModeSetupScene>(h(), ENDLESS);
    await h().stepUntil(() => dataRequests() > 0, { timeoutMs: 20_000 });
    fail(404);
    await h().stepUntil(
      () => findText(setup, "Could not load endless roster") !== null,
      { timeoutMs: 20_000 },
    );
    expect(ready()).toBe(false);
    tapText(h(), setup, "Close");
    await settle();
    expect(h().game.scene.isActive(ENDLESS)).toBe(false);
  });

  it("wave planner: fatal panel, then Retry opens it while the prefetch is still unready", async () => {
    // The Town prefetch failed with the same data; the roster retries it.
    fail = server.hold(ROSTER_DATA);
    const before = dataRequests();
    tapTown(h(), town, "town-building-town_special_plague_clinic");
    const setup = await waitForScene<WavePlannerSetupScene>(h(), PLANNER);
    // Fail only once the retried data requests are actually being held.
    await h().stepUntil(() => dataRequests() > before, { timeoutMs: 20_000 });
    fail(404);
    await h().stepUntil(
      () => findText(setup, "Could not load the wave planner") !== null,
      { timeoutMs: 20_000 },
    );
    tapText(h(), setup, "Retry");
    await h().stepUntil(() => setup.e2eIsOpen(), { timeoutMs: 20_000 });
    // Only the roster's own data gates it: the night prefetch is still rejected.
    expect(ready()).toBe(false);
    const close = setup.e2eGetUiTapTargets()["wave-planner-close"];
    if (!close) throw new Error("no wave-planner-close");
    h().tap(close.x, close.y);
    await settle();
    expect(h().game.scene.isActive(PLANNER)).toBe(false);
    if (findText(town, "Retry")) tapText(h(), town, "Retry");
    await settle();
  });
});
