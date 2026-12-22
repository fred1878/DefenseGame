import { describe, expect, it, vi } from "vitest";
import { interactiveObjectScreenRect } from "../../ui/touch/touchButton";
import { adventureSceneE2eTapTargets } from "./adventureSceneE2E";

vi.mock("../../ui/touch/touchButton", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../ui/touch/touchButton")>();
  return {
    ...actual,
    interactiveObjectScreenRect: vi.fn(actual.interactiveObjectScreenRect),
  };
});

describe("adventureSceneE2eTapTargets", () => {
  it("skips targets whose screen rect cannot be resolved", () => {
    const scene = {
      cameras: { main: {} },
      children: {
        list: [{ getData: () => "adventure-hidden", list: undefined }],
      },
    } as unknown as Phaser.Scene;
    vi.mocked(interactiveObjectScreenRect).mockReturnValueOnce(null);
    expect(adventureSceneE2eTapTargets(scene)).toEqual({});
  });
});
