import { afterEach, describe, expect, it, vi } from "vitest";
import { noteLifeStealHeal, setLifeStealHealSink } from "./lifeSteal";

describe("lifesteal heal report", () => {
  afterEach(() => setLifeStealHealSink(null));

  it("reports only HP a lifesteal heal actually restored", () => {
    const sink = vi.fn();
    setLifeStealHealSink(sink);
    noteLifeStealHeal(12);
    noteLifeStealHeal(0);
    noteLifeStealHeal(-3);
    expect(sink).toHaveBeenCalledOnce();
    expect(sink).toHaveBeenCalledWith(12);
  });

  it("does nothing without a sink", () => {
    setLifeStealHealSink(null);
    expect(() => noteLifeStealHeal(5)).not.toThrow();
  });
});
