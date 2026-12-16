import { describe, expect, it } from "vitest";
import { mergeStackBuffDefs, STACK_BUFF_LOOKS, StackBuffs } from "./stackBuffs";

describe("mergeStackBuffDefs", () => {
  it("sums per-stack value, stack cap and window", () => {
    expect(
      mergeStackBuffDefs([
        { id: "flurry", perStackPct: 5, maxStacks: 4, durationMs: 4000 },
        { id: "flurry", perStackPct: 2, maxStacks: 5, durationMs: 3000 },
        { id: "momentum", perStackPct: 3, maxStacks: 5, durationMs: 6000 },
      ]),
    ).toEqual([
      { id: "flurry", perStackPct: 7, maxStacks: 9, durationMs: 7000 },
      { id: "momentum", perStackPct: 3, maxStacks: 5, durationMs: 6000 },
    ]);
  });

  it("is empty for nothing", () => {
    expect(mergeStackBuffDefs([])).toEqual([]);
  });

  it("keeps the first look a merged buff carries", () => {
    const look = STACK_BUFF_LOOKS.flurry;
    const base = {
      id: "flurry",
      perStackPct: 5,
      maxStacks: 4,
      durationMs: 4000,
    };
    expect(mergeStackBuffDefs([{ ...base, look }, base])[0]?.look).toEqual(
      look,
    );
    expect(mergeStackBuffDefs([base, { ...base, look }])[0]?.look).toEqual(
      look,
    );
  });
});

describe("StackBuffs", () => {
  const flurry = {
    id: "flurry",
    perStackPct: 5,
    maxStacks: 3,
    durationMs: 1000,
  };

  it("adds one stack per call, caps it, and refreshes the whole buff", () => {
    const buffs = new StackBuffs();
    buffs.configure([flurry]);
    expect(buffs.add("flurry", 0)).toBe(true);
    expect(buffs.totalPct(0)).toBe(5);
    buffs.add("flurry", 500);
    buffs.add("flurry", 900);
    expect(buffs.totalPct(900)).toBe(15);
    // A fourth add is at the cap: it refreshes the timer, not the total.
    buffs.add("flurry", 1000);
    expect(buffs.stacks("flurry", 1000)).toBe(3);
    expect(buffs.totalPct(1000)).toBe(15);
    expect(buffs.totalPct(1999)).toBe(15);
    expect(buffs.totalPct(2000)).toBe(0);
  });

  it("ignores a buff nothing grants, and merges two sources on one id", () => {
    const buffs = new StackBuffs();
    buffs.configure([flurry, { ...flurry, perStackPct: 2, maxStacks: 5 }]);
    expect(buffs.add("rally", 0)).toBe(false);
    buffs.add("flurry", 0);
    expect(buffs.totalPct(0)).toBe(7);
    expect(buffs.def("flurry")?.id).toBe("flurry");
    expect(buffs.def("rally")).toBeUndefined();
    expect(buffs.allDefs().map((def) => def.id)).toEqual(["flurry"]);
  });

  it("reports what lapses, once", () => {
    const buffs = new StackBuffs();
    buffs.configure([flurry]);
    buffs.add("flurry", 0);
    expect(buffs.expire(999)).toBe(false);
    expect(buffs.expire(1000)).toBe(true);
    expect(buffs.expire(1001)).toBe(false);
  });

  it("forgets live stacks when reconfigured", () => {
    const buffs = new StackBuffs();
    buffs.configure([flurry]);
    buffs.add("flurry", 0);
    buffs.configure([flurry]);
    expect(buffs.totalPct(0)).toBe(0);
  });
});
