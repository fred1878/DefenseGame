import { describe, expect, it, vi } from "vitest";
import { spellIconTextureKey } from "../../content/assets";
import { isSpellPoolSelectable } from "../../content/spellPoolReadiness";
import { getSpellCatalog } from "../../content/spells";
import { fakePointer } from "../../test/fakeInput";
import { fakeGameObject, fakeScene } from "../../test/fakeScene";
import { SpellBarSortDrag } from "./SpellBarSortDrag";

const selectable = getSpellCatalog().find(isSpellPoolSelectable)!;
const notSelectable = getSpellCatalog().find((d) => !isSpellPoolSelectable(d));

function make(textures: string[] = []) {
  const scene = fakeScene({ textures });
  const onDropOnSlot = vi.fn();
  const onPoolTap = vi.fn();
  const drag = new SpellBarSortDrag(scene as never, [], {
    onDropOnSlot,
    onSwapSlots: vi.fn(),
    onPoolTap,
  });
  return { scene, drag, onDropOnSlot, onPoolTap };
}

/** Two bar slots side by side, far enough apart to pass the drag threshold. */
function slotDrag(textures: string[] = []) {
  const scene = fakeScene({ textures });
  const slotViews = [0, 1].map((i) => {
    const frame = fakeGameObject("rectangle", [40 + i * 100, 40, 60, 60]);
    frame.scene = scene as never;
    (frame as unknown as { setInteractive(): void }).setInteractive();
    return { frame };
  });
  const onDropOnSlot = vi.fn();
  const onSwapSlots = vi.fn();
  const onPoolTap = vi.fn();
  const drag = new SpellBarSortDrag(scene as never, slotViews as never, {
    onDropOnSlot,
    onSwapSlots,
    onPoolTap,
  });
  return { scene, drag, onDropOnSlot, onSwapSlots, onPoolTap };
}

describe("SpellBarSortDrag leftover branches", () => {
  it("ignores a second press, an unknown spell, and a non-selectable one", () => {
    const { drag } = make();
    drag.onPoolPointerDown(selectable.id, fakePointer(0, 0) as never);
    drag.onPoolPointerDown(selectable.id, fakePointer(1, 1) as never);
    drag.reset();
    drag.onPoolPointerDown("not-a-spell" as never, fakePointer(0, 0) as never);
    if (notSelectable) {
      drag.onPoolPointerDown(notSelectable.id, fakePointer(0, 0) as never);
    }
  });

  it("creates a ghost without an icon when the texture is missing", () => {
    const { drag, scene, onPoolTap } = make();
    drag.onPoolPointerDown(selectable.id, fakePointer(10, 10) as never);
    drag.onPointerMove(fakePointer(80, 10) as never);
    expect(scene.created.some((o) => o.kind === "container")).toBe(true);
    // Move again while a drag is already active.
    drag.onPointerMove(fakePointer(90, 12) as never);
    drag.reset();
    drag.onPointerUp(fakePointer(90, 12) as never);
    expect(onPoolTap).not.toHaveBeenCalled();
  });

  it("treats a pool press that never reaches the drag threshold as a tap", () => {
    const { drag, onPoolTap } = make();
    drag.onPoolPointerDown(selectable.id, fakePointer(0, 0) as never);
    drag.onPointerMove(fakePointer(5, 0) as never);
    drag.onPointerUp(fakePointer(5, 0) as never);
    expect(onPoolTap).toHaveBeenCalledWith(selectable.id);
  });

  it("drops a pool drag on a bar slot with the dragged spell", () => {
    const { drag, onDropOnSlot, onSwapSlots } = slotDrag();
    drag.onPoolPointerDown(selectable.id, fakePointer(40, 40) as never);
    drag.onPointerMove(fakePointer(140, 40) as never);
    drag.onPointerUp(fakePointer(140, 40) as never);
    expect(onDropOnSlot).toHaveBeenCalledWith(1, selectable.id);
    expect(onSwapSlots).not.toHaveBeenCalled();
  });

  it("swaps two bar slots when a slot drag is dropped on another", () => {
    const { drag, onSwapSlots, onDropOnSlot } = slotDrag([
      spellIconTextureKey(selectable.id),
    ]);
    drag.onSlotPointerDown(0, selectable.id, fakePointer(40, 40) as never);
    drag.onPointerMove(fakePointer(140, 40) as never);
    drag.onPointerUp(fakePointer(140, 40) as never);
    expect(onSwapSlots).toHaveBeenCalledWith(0, 1);
    expect(onDropOnSlot).not.toHaveBeenCalled();
  });

  it("drops a slot drag back on its own slot without a swap", () => {
    const { drag, onSwapSlots, onDropOnSlot } = slotDrag();
    drag.onSlotPointerDown(0, selectable.id, fakePointer(40, 40) as never);
    drag.onPointerMove(fakePointer(140, 40) as never);
    drag.onPointerUp(fakePointer(40, 40) as never);
    expect(onSwapSlots).not.toHaveBeenCalled();
    expect(onDropOnSlot).not.toHaveBeenCalled();
  });

  it("cancels a slot drag released away from the bar", () => {
    const { drag, onSwapSlots } = slotDrag();
    drag.onSlotPointerDown(0, selectable.id, fakePointer(40, 40) as never);
    drag.onPointerMove(fakePointer(400, 400) as never);
    drag.onPointerUp(fakePointer(400, 400) as never);
    expect(onSwapSlots).not.toHaveBeenCalled();
  });

  it("ignores a second press while one is active", () => {
    const { drag, onSwapSlots } = slotDrag();
    drag.onSlotPointerDown(0, selectable.id, fakePointer(40, 40) as never);
    drag.onSlotPointerDown(1, selectable.id, fakePointer(140, 40) as never);
    drag.onPointerMove(fakePointer(140, 40) as never);
    drag.onPointerUp(fakePointer(140, 40) as never);
    // The press started on slot 0, not on the second press on slot 1.
    expect(onSwapSlots).toHaveBeenCalledWith(0, 1);
  });

  it("a slot press released without a drag does not swap", () => {
    const { drag, onSwapSlots } = slotDrag();
    drag.onSlotPointerDown(0, selectable.id, fakePointer(40, 40) as never);
    drag.onPointerUp(fakePointer(40, 40) as never);
    expect(onSwapSlots).not.toHaveBeenCalled();
  });

  it("ignores a move and a release with no press", () => {
    const { drag, onPoolTap } = make();
    drag.onPointerMove(fakePointer(10, 10) as never);
    drag.onPointerUp(fakePointer(10, 10) as never);
    expect(onPoolTap).not.toHaveBeenCalled();
  });
});
