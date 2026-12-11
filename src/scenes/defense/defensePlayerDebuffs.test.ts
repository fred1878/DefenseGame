import { describe, expect, it, vi } from "vitest";
import { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import type { SpellCastController } from "../../combat/rules/SpellCastController";
import { applyPlayerDebuffsFromList } from "./defensePlayerDebuffs";

describe("applyPlayerDebuffsFromList", () => {
  it("no-ops without debuffs", () => {
    const status = new PlayerStatusMap();
    applyPlayerDebuffsFromList(status, undefined);
    expect(status.healingMult()).toBe(1);
  });

  it("cancels an in-flight cast when silence is newly applied", () => {
    const status = new PlayerStatusMap();
    const spellCaster = {
      cancelForSilence: vi.fn(),
    } as unknown as SpellCastController;
    applyPlayerDebuffsFromList(
      status,
      [{ kind: "silence", ms: 1000 }],
      spellCaster,
    );
    expect(spellCaster.cancelForSilence).toHaveBeenCalledOnce();
    expect(status.isSilenced()).toBe(true);
  });

  it("does not cancel when silence was already active", () => {
    const status = new PlayerStatusMap();
    status.applyDebuffs([{ kind: "silence", ms: 5000 }]);
    const spellCaster = {
      cancelForSilence: vi.fn(),
    } as unknown as SpellCastController;
    applyPlayerDebuffsFromList(
      status,
      [{ kind: "silence", ms: 2000 }],
      spellCaster,
    );
    expect(spellCaster.cancelForSilence).not.toHaveBeenCalled();
  });
});
