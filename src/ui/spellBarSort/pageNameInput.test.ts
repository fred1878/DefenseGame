import { describe, expect, it, vi } from "vitest";
import {
  openPageNameInput,
  pageNameInputFrame,
  type PageNameInputRect,
} from "./pageNameInput";

const RECT: PageNameInputRect = { x: 100, y: 200, width: 50, height: 20 };

type Handler = (event: { key: string; preventDefault(): void }) => void;

function fakeDoc() {
  const handlers = new Map<string, Handler>();
  const input = {
    type: "",
    maxLength: 0,
    value: "",
    isConnected: false,
    style: {} as Record<string, string>,
    setAttribute: vi.fn(),
    addEventListener: vi.fn((name: string, fn: Handler) => {
      handlers.set(name, fn);
    }),
    focus: vi.fn(),
    select: vi.fn(),
    remove: vi.fn(() => {
      input.isConnected = false;
    }),
  };
  const body = {
    appendChild: vi.fn((el: { isConnected: boolean }) => {
      el.isConnected = true;
    }),
  };
  const doc = {
    createElement: vi.fn(() => input),
    body,
  };
  return { doc, input, body, handlers };
}

const scene = {
  game: {
    canvas: {
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 1080 }),
    },
  },
} as never;

describe("pageNameInputFrame", () => {
  it("scales game pixels to the displayed canvas", () => {
    expect(
      pageNameInputFrame(RECT, { left: 10, top: 20, width: 1080 }),
    ).toEqual({ left: 160, top: 400, width: 100, height: 40 });
  });

  it("falls back to game pixels when the canvas is missing", () => {
    expect(pageNameInputFrame(RECT, null)).toEqual({
      left: 75,
      top: 190,
      width: 50,
      height: 20,
    });
  });
});

describe("openPageNameInput", () => {
  it("mounts an input over the tab with the current name", () => {
    const { doc, input, body } = fakeDoc();
    openPageNameInput(
      scene,
      { rect: RECT, initial: "Ember", onSubmit: vi.fn(), onCancel: vi.fn() },
      doc as unknown as Document,
    );
    expect(doc.createElement).toHaveBeenCalledWith("input");
    expect(body.appendChild).toHaveBeenCalledWith(input);
    expect(input.value).toBe("Ember");
    expect(input.style.left).toBe("160px");
    expect(input.style.width).toBe("100px");
    expect(input.focus).toHaveBeenCalled();
    expect(input.select).toHaveBeenCalled();
  });

  it("commits the trimmed name on Enter and removes the input", () => {
    const { doc, input, handlers } = fakeDoc();
    const onSubmit = vi.fn();
    openPageNameInput(
      scene,
      { rect: RECT, initial: "Ember", onSubmit, onCancel: vi.fn() },
      doc as unknown as Document,
    );
    input.value = "  Rime  ";
    handlers.get("keydown")!({ key: "Enter", preventDefault: vi.fn() });
    expect(onSubmit).toHaveBeenCalledWith("Rime");
    expect(input.remove).toHaveBeenCalled();
  });

  it("commits on blur but not twice", () => {
    const { doc, input, handlers } = fakeDoc();
    const onSubmit = vi.fn();
    openPageNameInput(
      scene,
      { rect: RECT, initial: "", onSubmit, onCancel: vi.fn() },
      doc as unknown as Document,
    );
    input.value = "Storm";
    handlers.get("blur")!({ key: "", preventDefault: vi.fn() } as never);
    handlers.get("keydown")!({ key: "Enter", preventDefault: vi.fn() });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith("Storm");
  });

  it("cancels on Escape", () => {
    const { doc, input, handlers } = fakeDoc();
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    openPageNameInput(
      scene,
      { rect: RECT, initial: "Ember", onSubmit, onCancel },
      doc as unknown as Document,
    );
    handlers.get("keydown")!({ key: "Escape", preventDefault: vi.fn() });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(input.remove).toHaveBeenCalled();
  });

  it("ignores a key that is neither Enter nor Escape", () => {
    const { doc, handlers } = fakeDoc();
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    openPageNameInput(
      scene,
      { rect: RECT, initial: "Ember", onSubmit, onCancel },
      doc as unknown as Document,
    );
    handlers.get("keydown")!({ key: "a", preventDefault: vi.fn() });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("removes an input that is already gone", () => {
    const { doc, input } = fakeDoc();
    const close = openPageNameInput(
      scene,
      { rect: RECT, initial: "", onSubmit: vi.fn(), onCancel: vi.fn() },
      doc as unknown as Document,
    );
    close();
    close();
    // The second close finds the input detached and leaves it alone.
    expect(input.remove).toHaveBeenCalledTimes(1);
  });

  it("does not cancel an Escape that lands after teardown", () => {
    const { doc, handlers } = fakeDoc();
    const onCancel = vi.fn();
    const close = openPageNameInput(
      scene,
      { rect: RECT, initial: "", onSubmit: vi.fn(), onCancel },
      doc as unknown as Document,
    );
    close();
    handlers.get("keydown")!({ key: "Escape", preventDefault: vi.fn() });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("uses the global document when the argument is omitted", () => {
    // This project's tests run without a DOM, so the default reads whatever
    // `document` the runtime has: here a fake one, to prove it is used.
    const { doc, input } = fakeDoc();
    vi.stubGlobal("document", doc);
    try {
      const close = openPageNameInput(scene, {
        rect: RECT,
        initial: "A",
        onSubmit: vi.fn(),
        onCancel: vi.fn(),
      });
      expect(input.value).toBe("A");
      close();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("falls back to the default document when none is passed", () => {
    const onSubmit = vi.fn();
    // A DOM-less runtime: the default parameter resolves to undefined.
    vi.stubGlobal("document", undefined);
    try {
      const close = openPageNameInput(scene, {
        rect: RECT,
        initial: "",
        onSubmit,
        onCancel: vi.fn(),
      });
      expect(() => close()).not.toThrow();
      expect(onSubmit).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("uses game pixels when the scene has no canvas", () => {
    const { doc, input } = fakeDoc();
    openPageNameInput(
      {} as never,
      { rect: RECT, initial: "", onSubmit: vi.fn(), onCancel: vi.fn() },
      doc as unknown as Document,
    );
    expect(input.style.left).toBe("75px");
  });

  it("does nothing without a document or body", () => {
    const onSubmit = vi.fn();
    const close = openPageNameInput(
      scene,
      { rect: RECT, initial: "", onSubmit, onCancel: vi.fn() },
      undefined,
    );
    expect(() => close()).not.toThrow();
    expect(onSubmit).not.toHaveBeenCalled();
    const noBody = { createElement: vi.fn() } as unknown as Document;
    expect(() =>
      openPageNameInput(
        scene,
        { rect: RECT, initial: "", onSubmit, onCancel: vi.fn() },
        noBody,
      ),
    ).not.toThrow();
  });
});
