import type Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearSaveFailure, noteSaveFailure } from "../../core/save/saveHealth";
import { createSaveFailureNotice } from "./SaveFailureNotice";

type FakeText = {
  content: string;
  visible: boolean;
  setOrigin: () => FakeText;
  setScrollFactor: () => FakeText;
  setDepth: () => FakeText;
  setWordWrapWidth: () => FakeText;
  setVisible: (visible: boolean) => FakeText;
  setText: (text: string) => FakeText;
  destroy: () => void;
};

function fakeScene(): { scene: Phaser.Scene; text: FakeText } {
  const text: FakeText = {
    content: "",
    visible: false,
    setOrigin: () => text,
    setScrollFactor: () => text,
    setDepth: () => text,
    setWordWrapWidth: () => text,
    setVisible: (visible) => {
      text.visible = visible;
      return text;
    },
    setText: (content) => {
      text.content = content;
      return text;
    },
    destroy: vi.fn(),
  };
  const scene = {
    scale: { width: 540, height: 1200 },
    registry: { get: () => undefined },
    add: { text: () => text },
  };
  return { scene: scene as unknown as Phaser.Scene, text };
}

afterEach(() => clearSaveFailure());

describe("createSaveFailureNotice", () => {
  it("stays hidden while saving works", () => {
    const { scene, text } = fakeScene();
    const notice = createSaveFailureNotice(scene);
    expect(text.visible).toBe(false);
    notice.destroy();
  });

  it("shows the reason when a write fails, and hides when it recovers", () => {
    const { scene, text } = fakeScene();
    const notice = createSaveFailureNotice(scene);
    noteSaveFailure("quota");
    expect(text.visible).toBe(true);
    expect(text.content).toContain("storage is full");
    clearSaveFailure();
    expect(text.visible).toBe(false);
    notice.destroy();
  });

  it("starts visible when a failure already happened", () => {
    noteSaveFailure("unavailable");
    const { scene, text } = fakeScene();
    const notice = createSaveFailureNotice(scene);
    expect(text.visible).toBe(true);
    expect(text.content).toContain("blocked storage");
    notice.destroy();
  });

  it("unsubscribes and destroys its text", () => {
    const { scene, text } = fakeScene();
    const notice = createSaveFailureNotice(scene);
    notice.destroy();
    noteSaveFailure("quota");
    expect(text.visible).toBe(false);
    expect(text.destroy).toHaveBeenCalled();
  });
});
