import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { isPointerOverInteractive } from "./debugMenuPointer";

/** Plain objects stand in for game objects; only `input.out` is read. */
type FakeObject = {
  input?: { enabled: boolean };
  parentContainer?: FakeObject;
};

function sceneWithHits(hits: FakeObject[]): Phaser.Scene {
  return {
    input: { hitTestPointer: () => hits },
  } as unknown as Phaser.Scene;
}

const pointer = {} as Phaser.Input.Pointer;
const takesInput = { input: { enabled: true } };
const inert = { input: { enabled: false } };

describe("isPointerOverInteractive", () => {
  it("is false when nothing is under the pointer", () => {
    expect(isPointerOverInteractive(sceneWithHits([]), pointer)).toBe(false);
  });

  it("is false when the hits take no input", () => {
    expect(isPointerOverInteractive(sceneWithHits([inert]), pointer)).toBe(
      false,
    );
  });

  it("is true when the hit itself takes input", () => {
    expect(
      isPointerOverInteractive(sceneWithHits([inert, takesInput]), pointer),
    ).toBe(true);
  });

  it("walks up to a parent container that takes input", () => {
    const child: FakeObject = { parentContainer: takesInput };
    expect(isPointerOverInteractive(sceneWithHits([child]), pointer)).toBe(
      true,
    );
  });

  it("stops at the end of a parent chain that takes no input", () => {
    const root: FakeObject = {};
    const child: FakeObject = { parentContainer: root };
    expect(isPointerOverInteractive(sceneWithHits([child]), pointer)).toBe(
      false,
    );
  });
});
