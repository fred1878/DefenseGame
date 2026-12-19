import { describe, expect, it, vi } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { syncDefenseConeOfFireIncinerateFx } from "./DefenseSpellTelegraphs";

const startMock = vi.hoisted(() => vi.fn());

vi.mock("../../combat/fx/ConeOfFireIncinerateChannelFx", () => ({
  ConeOfFireIncinerateChannelFx: class {
    start(...args: unknown[]): void {
      startMock(...args);
    }
    follow = vi.fn();
  },
}));

/** A cone row that authors no arc: the fan falls back to a quarter turn. */
const CONE_NO_ARC = {
  id: "cone_of_fire",
  name: "Cone of Fire",
  shortLabel: "CoF",
  mechanicType: "channeled_cone",
  castableInDefense: true,
  implementationPhase: 4,
  cooldownMs: 20000,
  channelMs: 1200,
  baseDamage: 10,
  blastRadiusWu: 0,
  damageType: "fire",
  iconFile: "cone.png",
  coneRangeWu: 160,
} as unknown as SpellDefinition;

describe("syncDefenseConeOfFireIncinerateFx arc", () => {
  it("uses a 90-degree fan when the cone authors no arc", () => {
    const host = {
      scene: asScene(fakeScene()),
      wu: (n: number) => n,
      player: { getFacingAngle: () => 0, sprite: { x: 0, y: 0 } },
      maskWorldObject: vi.fn(),
      coneOfFireIncinerateFx: null,
    } as unknown as DefenseSpellDirectorHost;

    syncDefenseConeOfFireIncinerateFx(host, CONE_NO_ARC, "channeling", 0, 0);

    expect(startMock).toHaveBeenCalled();
    expect(startMock.mock.calls[0]?.[4]).toBe(90);
    expect(host.coneOfFireIncinerateFx).not.toBeNull();
  });
});
