import { beforeEach, describe, expect, it, vi } from "vitest";
import { spellById } from "../../content/spells";
import {
  DefenseSpellDirector,
  type DefenseSpellDirectorHost,
} from "./DefenseSpellDirector";

const resolve = vi.hoisted(() => ({
  resolveDefenseSpellEffect: vi.fn(),
  blinkAimRad: vi.fn(() => 1.25),
  blinkObstacleAABBs: vi.fn(() => []),
  castDefenseBlink: vi.fn(),
  spawnDefenseIceWall: vi.fn(),
}));
const echoRoll = vi.hoisted(() => vi.fn());

vi.mock("./DefenseSpellResolve", async (orig) => ({
  ...(await orig<typeof import("./DefenseSpellResolve")>()),
  ...resolve,
}));
vi.mock("../../gear/gearRuntime", async (orig) => ({
  ...(await orig<typeof import("../../gear/gearRuntime")>()),
  gearSpellEchoRoll: echoRoll,
  gearSpellDamageMult: () => 2,
}));

/** Only `delayedCall` matters here: it queues the echo timers. */
function makeDirector() {
  const timers: Array<() => void> = [];
  const host = {
    delayedCall: vi.fn((_ms: number, fn: () => void) => {
      timers.push(fn);
    }),
  } as unknown as DefenseSpellDirectorHost;
  return { director: new DefenseSpellDirector(host), host, timers };
}

const powers = () =>
  resolve.resolveDefenseSpellEffect.mock.calls.map((c) => c[2] as number);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DefenseSpellDirector spell echo", () => {
  it("resolves a cast once when the echo roll misses", () => {
    echoRoll.mockReturnValue(null);
    const { director, timers } = makeDirector();
    director.resolveSpellEffect(spellById("fire_bolt")!);
    expect(powers()).toEqual([2]);
    expect(timers).toHaveLength(0);
  });

  it("repeats an echoable spell once at the echo's power", () => {
    echoRoll.mockReturnValueOnce({ powerPct: 50, chain: false });
    echoRoll.mockReturnValue(null);
    const { director, timers } = makeDirector();
    director.resolveSpellEffect(spellById("fire_nova")!);
    expect(powers()).toEqual([2]);
    expect(timers).toHaveLength(1);
    timers.shift()!();
    expect(powers()).toEqual([2, 1]);
    // A non-chaining echo never rolls again.
    expect(echoRoll).toHaveBeenCalledTimes(1);
  });

  it("a chaining echo rolls again from each repeat until it misses", () => {
    echoRoll
      .mockReturnValueOnce({ powerPct: 50, chain: true })
      .mockReturnValueOnce({ powerPct: 25, chain: true })
      .mockReturnValue(null);
    const { director, timers } = makeDirector();
    director.resolveSpellEffect(spellById("fire_bolt")!);
    timers.shift()!();
    expect(timers).toHaveLength(1);
    timers.shift()!();
    expect(timers).toHaveLength(0);
    expect(powers()).toEqual([2, 1, 0.5]);
  });

  it("never echoes spells outside the echoable mechanics", () => {
    echoRoll.mockReturnValue({ powerPct: 100, chain: true });
    const { director, timers } = makeDirector();
    director.resolveSpellEffect(spellById("blink")!);
    director.resolveSpellEffect(spellById("ice_wall")!);
    expect(timers).toHaveLength(0);
    expect(echoRoll).not.toHaveBeenCalled();
  });
});

describe("DefenseSpellDirector blink and ice wall", () => {
  it("delegates blink aim, obstacles, blink and ice wall to the resolver", () => {
    const { director, host } = makeDirector();
    const blink = spellById("blink")!;
    const wall = spellById("ice_wall")!;
    expect(director.blinkAimRad(blink)).toBe(1.25);
    expect(resolve.blinkAimRad).toHaveBeenCalledWith(host, blink);
    expect(director.blinkObstacleAABBs()).toEqual([]);
    director.castBlink(0.5, blink);
    expect(resolve.castDefenseBlink).toHaveBeenCalledWith(host, 0.5, blink);
    director.spawnIceWall(1, wall);
    expect(resolve.spawnDefenseIceWall).toHaveBeenCalledWith(host, 1, wall);
  });
});
