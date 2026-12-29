import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";

const mocks = vi.hoisted(() => ({
  launchAdventureScene: vi.fn(),
  launchReverseSiegeDefense: vi.fn(),
}));

vi.mock("./adventureLaunch", () => ({
  launchAdventureScene: mocks.launchAdventureScene,
}));
vi.mock("./defenseLaunch", () => ({
  launchReverseSiegeDefense: mocks.launchReverseSiegeDefense,
}));

import { launchDayActivity } from "./dayActivityLaunch";

describe("launchDayActivity", () => {
  it("starts reverse siege for a defense outing", () => {
    const scene = fakeScene();
    launchDayActivity(asScene(scene), "reverse_siege");
    expect(mocks.launchReverseSiegeDefense).toHaveBeenCalledWith(
      asScene(scene),
      "reverse_siege",
    );
    expect(mocks.launchAdventureScene).not.toHaveBeenCalled();
  });

  it("starts reverse siege for the street press outing", () => {
    const scene = fakeScene();
    launchDayActivity(asScene(scene), "reverse_siege_press");
    expect(mocks.launchReverseSiegeDefense).toHaveBeenCalledWith(
      asScene(scene),
      "reverse_siege_press",
    );
    expect(mocks.launchAdventureScene).not.toHaveBeenCalled();
  });

  it("starts adventure for every other outing", () => {
    const scene = fakeScene();
    launchDayActivity(asScene(scene), "mist_hunt");
    expect(mocks.launchAdventureScene).toHaveBeenCalledWith(asScene(scene));
    expect(mocks.launchReverseSiegeDefense).not.toHaveBeenCalled();
  });
});
