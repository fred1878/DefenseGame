import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { TALENT_ICON_SHEET } from "../../ui/talentPanel/talentIcons";
import { DefenseAllyNameplates } from "./DefenseAllyNameplates";

type Plate = {
  container: { destroyed?: boolean };
  lastDisposition: string;
  lastIconKey: string;
};

function platesOf(manager: DefenseAllyNameplates): Map<string, Plate> {
  return (
    manager as unknown as {
      plates: Map<string, Plate>;
    }
  ).plates;
}

describe("DefenseAllyNameplates cache and clear", () => {
  it("names duplicate kinds, syncs contracts and removes stale plates", () => {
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
    const ally2 = { ...ally, id: "a2", sprite: { x: 30, y: 20 } };
    let living = [ally, ally2];
    const allies = {
      livingAllies: () => living,
      dispositionFor: () => "idle_follow",
    };

    const masked = vi.fn();
    manager.sync({
      scene: asScene(scene),
      allies: allies as never,
      maskWorldObject: masked,
    });

    expect(once).toHaveBeenCalledWith(
      `addtexture-${TALENT_ICON_SHEET.key}`,
      expect.any(Function),
    );
    const refreshIcons = once.mock.calls[0]?.[1] as () => void;
    const plates = platesOf(manager);
    const plate = plates.get("a1");
    const second = plates.get("a2");
    if (!plate || !second) throw new Error("missing duplicate ally plates");
    expect(masked).toHaveBeenCalledTimes(2);
    plate.lastDisposition = "attacking";
    plate.lastIconKey = "icon";

    refreshIcons();
    expect(plate.lastDisposition).toBe("");
    expect(plate.lastIconKey).toBe("");

    // Syncing again keeps the existing plate object.
    manager.sync({ scene: asScene(scene), allies: allies as never });
    expect(plates.get("a1")).toBe(plate);

    // A contract ally gets its own plate with its display name.
    const contractAlly = {
      id: "c1",
      displayName: "Captain Thess",
      sprite: { x: 1, y: 2 },
      damageable: {
        hp: 10,
        maxHp: 20,
        alive: true,
        team: "ally",
      },
    };
    const contractAllies = {
      livingAllies: () => [contractAlly],
      dispositionFor: () => "attacking",
    };
    living = [ally];
    manager.sync({
      scene: asScene(scene),
      allies: allies as never,
      contractAllies: contractAllies as never,
    });
    expect(plates.has("a2")).toBe(false);
    expect(plates.get("c1")?.lastDisposition).toBe("attacking");

    // An empty roster removes the remaining plates.
    living = [];
    manager.sync({
      scene: asScene(scene),
      allies: allies as never,
      contractAllies: {
        livingAllies: () => [],
        dispositionFor: () => "idle_follow",
      } as never,
    });
    expect(plates.size).toBe(0);
    expect(plate.container.destroyed).toBe(true);

    // clear() retires a live plate as well.
    manager.sync({
      scene: asScene(scene),
      allies: allies as never,
      contractAllies: contractAllies as never,
    });
    const liveContract = plates.get("c1");
    if (!liveContract) throw new Error("missing contract plate");
    manager.clear();
    expect(plates.size).toBe(0);
    expect(liveContract.container.destroyed).toBe(true);

    // Adventure passes contract allies without the choir list and clears on exit.
    manager.sync({
      scene: asScene(scene),
      contractAllies: contractAllies as never,
    });
    expect(plates.get("c1")?.lastDisposition).toBe("attacking");
    manager.sync({ scene: asScene(scene) });
    expect(plates.size).toBe(0);
  });
});
