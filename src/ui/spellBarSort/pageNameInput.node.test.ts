// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { openPageNameInput } from "./pageNameInput";

describe("openPageNameInput without a DOM", () => {
  it("returns a no-op close when there is no document global", () => {
    // A headless runtime has no `document`: the default argument must read
    // that as "no input" and hand back a close that does nothing.
    expect(typeof document).toBe("undefined");
    const onSubmit = vi.fn();
    const close = openPageNameInput({} as never, {
      rect: { x: 0, y: 0, width: 10, height: 10 },
      initial: "",
      onSubmit,
      onCancel: vi.fn(),
    });
    expect(() => close()).not.toThrow();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
