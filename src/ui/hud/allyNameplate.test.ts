import { describe, expect, it, vi } from "vitest";
import {
  ALLY_DISPOSITION_ICON,
  ALLY_DISPOSITION_TINT,
  createAllyNameplate,
  resetAllyNameplateIconCache,
  updateAllyNameplate,
} from "./allyNameplate";
import {
  asScene,
  fakeGameObject,
  fakeScene,
  type FakeGameObject,
} from "../../test/fakeScene";

vi.mock("../talentPanel/talentIcons", () => ({
  talentIconFrame: () => ({
    key: "talent_icons_48",
    frame: "footprint",
  }),
  TALENT_ICON_SHEET: { key: "talent_icons_48" },
}));

describe("ally nameplate", () => {
  it("maps the three leash states to talent-strip icons", () => {
    expect(ALLY_DISPOSITION_ICON.attacking).toBe("crossed-swords");
    expect(ALLY_DISPOSITION_ICON.idle_follow).toBe("footprint");
    expect(ALLY_DISPOSITION_ICON.leash_recall).toBe("backward-time");
    expect(ALLY_DISPOSITION_TINT.leash_recall).toBe(0xfbbf24);
  });

  it("draws HP and swaps the disposition icon", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const container = fakeGameObject("container", [10, 20]);
    const gfx = {
      clear: vi.fn(),
      fillStyle: vi.fn().mockReturnThis(),
      fillRect: vi.fn().mockReturnThis(),
      lineStyle: vi.fn().mockReturnThis(),
      strokeRect: vi.fn().mockReturnThis(),
    };
    const hpText = { setText: vi.fn(), setOrigin: vi.fn().mockReturnThis() };
    const nameText = { setText: vi.fn(), setOrigin: vi.fn().mockReturnThis() };
    const text = vi
      .fn()
      .mockReturnValueOnce(nameText)
      .mockReturnValueOnce(hpText);
    (scene as unknown as { add: unknown }).add = {
      container: () => container,
      graphics: () => gfx,
      text,
      image: () => ({
        setOrigin: vi.fn().mockReturnThis(),
        setDisplaySize: vi.fn().mockReturnThis(),
        setTint: vi.fn().mockReturnThis(),
        setVisible: vi.fn().mockReturnThis(),
        setTexture: vi.fn().mockReturnThis(),
      }),
    };
    (container as FakeGameObject).addAt = vi.fn();

    const plate = createAllyNameplate(asScene(scene), 10, 20, "Wraith", 48);
    updateAllyNameplate(
      asScene(scene),
      plate,
      30,
      40,
      48,
      "Wraith",
      { id: "a", hp: 8, maxHp: 10, alive: true, team: "ally" },
      "attacking",
    );
    expect(container.x).toBe(30);
    expect(hpText.setText).toHaveBeenCalledWith("8/10");
    updateAllyNameplate(
      asScene(scene),
      plate,
      30,
      40,
      48,
      "Wraith",
      { id: "a", hp: 8, maxHp: 10, alive: true, team: "ally" },
      "leash_recall",
    );
    expect(plate.icon?.setTint).toHaveBeenCalledWith(0xfbbf24);
    resetAllyNameplateIconCache(plate);
    expect(plate.lastDisposition).toBe("");
    expect(plate.lastIconKey).toBe("");
  });
});
