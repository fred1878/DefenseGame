import { vi } from "vitest";
import type { FakeScene } from "./fakeScene";

/** UI clip keys the scene's recorded `sound.play` received, oldest first. */
export function playedUiSfx(scene: FakeScene): string[] {
  return vi
    .mocked(scene.sound.play)
    .mock.calls.map(([key]) => String(key))
    .filter((key) => key.startsWith("sfx_ui_"));
}

/** Clear the recorded sounds before the next action. */
export function clearPlayedUiSfx(scene: FakeScene): void {
  vi.mocked(scene.sound.play).mockClear();
}
