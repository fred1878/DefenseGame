import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { TALENT_ICON_SHEET } from "../../ui/talentPanel/talentIcons";
import { DefenseAllyNameplates } from "./DefenseAllyNameplates";

describe("DefenseAllyNameplates cache and clear", () => {
  it("clears every plate when the roster is gone", () => {
    const scene = fakeScene();
    const once = vi.fn();
    (scene.textures as unknown as { once: typeof once }).once = once;
    const manager = new DefenseAllyNameplates();
    const ally = {
      id: "a1",
      kind: "zombie",
      sprite: { x: 10, y: 20 },
      damageable: {
        hp: 10,
        maxHp: 20,
        alive: true,
        team: "ally",
      },
    };
    const allies = {
      livingAllies: () => [ally],
      dispositionFor: () => "idle_follow",
    };

    manager.sync({
      scene: asScene(scene),
      allies: allies as never,
    });

    expect(once).toHaveBeenCalledWith(
      `addtexture-${TALENT_ICON_SHEET.key}`,
      expect.any(Function),
    );
    const refreshIcons = once.mock.calls[0]?.[1] as () => void;
    const plates = (
      manager as unknown as {
        plates: Map<
          string,
          {
            container: { destroyed?: boolean };
            lastDisposition: string;
            lastIconKey: string;
          }
        >;
      }
    ).plates;
    const plate = plates.get("a1");
    if (!plate) throw new Error("missing ally nameplate");
    plate.lastDisposition = "attacking";
    plate.lastIconKey = "icon";

    refreshIcons();
    expect(plate.lastDisposition).toBe("");
    expect(plate.lastIconKey).toBe("");

    manager.clear();
    expect(plates.size).toBe(0);
    expect(plate.container.destroyed).toBe(true);
  });
});
