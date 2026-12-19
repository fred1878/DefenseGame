/**
 * The tap-or-hold timer behind the item lock: a hold fires once, the release
 * that ends it is not also a tap, and a release before the threshold is only
 * a tap.
 */
import { describe, expect, it, vi } from "vitest";
import { bindHold, ITEM_LOCK_HOLD_MS } from "./holdToLock";

type Timer = { fn: () => void; remove: () => void };

function setup() {
  const handlers = new Map<string, Array<() => void>>();
  const timers: Timer[] = [];
  const zone = {
    on: (name: string, fn: () => void) => {
      handlers.set(name, [...(handlers.get(name) ?? []), fn]);
    },
  } as unknown as Phaser.GameObjects.Rectangle;
  const scene = {
    time: {
      delayedCall: (ms: number, fn: () => void) => {
        expect(ms).toBe(ITEM_LOCK_HOLD_MS);
        const timer = { fn, remove: () => (timer.dead = true) } as Timer & {
          dead?: boolean;
        };
        timers.push(timer);
        return timer;
      },
    },
    input: { activePointer: { isDown: true } },
  } as unknown as Phaser.Scene;
  const emit = (name: string) => {
    for (const fn of handlers.get(name) ?? []) fn();
  };
  const fire = () => {
    for (const timer of timers.splice(0)) {
      if (!(timer as Timer & { dead?: boolean }).dead) timer.fn();
    }
  };
  return { zone, scene, emit, fire };
}

describe("bindHold", () => {
  it("fires a hold and swallows the release that ends it", () => {
    const onHold = vi.fn();
    const { zone, scene, emit, fire } = setup();
    const takeHold = bindHold(scene, zone, onHold);
    emit("pointerdown");
    fire();
    expect(onHold).toHaveBeenCalledTimes(1);
    // The release after a hold is not also a tap.
    expect(takeHold()).toBe(true);
    expect(takeHold()).toBe(false);
  });

  it("cancels a press that lifts before the threshold", () => {
    const onHold = vi.fn();
    const { zone, scene, emit, fire } = setup();
    const takeHold = bindHold(scene, zone, onHold);
    emit("pointerdown");
    emit("pointerup");
    fire();
    expect(onHold).not.toHaveBeenCalled();
    // The release was a tap: the zone's own handler takes it.
    expect(takeHold()).toBe(false);
  });

  it("cancels a press that slides off the tile", () => {
    const onHold = vi.fn();
    const { zone, scene, emit, fire } = setup();
    const takeHold = bindHold(scene, zone, onHold);
    emit("pointerdown");
    emit("pointerout");
    fire();
    expect(onHold).not.toHaveBeenCalled();
    expect(takeHold()).toBe(false);
  });

  it("drops a timer that came due after the finger left", () => {
    const onHold = vi.fn();
    const { zone, scene, emit, fire } = setup();
    (
      scene.input as unknown as { activePointer: { isDown: boolean } }
    ).activePointer.isDown = false;
    bindHold(scene, zone, onHold);
    emit("pointerdown");
    fire();
    expect(onHold).not.toHaveBeenCalled();
  });
});
