// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ERROR_PANEL_ID,
  ERROR_PANEL_POSITION_KEY,
  ERROR_PANEL_REOPEN_ID,
  ERROR_PANEL_STORAGE_KEY,
  ErrorPanelLog,
  formatConsoleArgs,
  formatErrorArg,
  HEARTBEAT_MS,
  installErrorPanel,
  MAX_ENTRIES,
  MAX_ENTRY_CHARS,
  resetErrorPanelForTests,
  STALL_THRESHOLD_MS,
} from "./errorPanel";
import { errorPanelEnabledFromSearch } from "./errorPanelFlag";

afterEach(() => {
  resetErrorPanelForTests();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

function panel(selector: string): HTMLElement {
  return document.querySelector(
    `#${ERROR_PANEL_ID} ${selector}`,
  ) as HTMLElement;
}

describe("errorPanelEnabledFromSearch", () => {
  it("is on by default, and for errpanel=1, bare errpanel, true and on", () => {
    expect(errorPanelEnabledFromSearch("")).toBe(true);
    expect(errorPanelEnabledFromSearch("?e2e=1")).toBe(true);
    expect(errorPanelEnabledFromSearch("?errpanel=1")).toBe(true);
    expect(errorPanelEnabledFromSearch("?e2e=1&errpanel")).toBe(true);
    expect(errorPanelEnabledFromSearch("?errpanel=true")).toBe(true);
    expect(errorPanelEnabledFromSearch("?errpanel=ON")).toBe(true);
  });

  it("is off for errpanel=0, false and off", () => {
    expect(errorPanelEnabledFromSearch("?errpanel=0")).toBe(false);
    expect(errorPanelEnabledFromSearch("?errpanel=false")).toBe(false);
    expect(errorPanelEnabledFromSearch("?e2e=1&errpanel=OFF")).toBe(false);
  });

  it("treats a present flag with no value as on", () => {
    class MissingValueParams extends URLSearchParams {
      override has(_name: string): boolean {
        return true;
      }
      override get(_name: string): string | null {
        return null;
      }
    }
    vi.stubGlobal("URLSearchParams", MissingValueParams);
    expect(errorPanelEnabledFromSearch("?errpanel")).toBe(true);
  });
});

describe("formatting", () => {
  it("formats errors, objects, strings and primitives", () => {
    expect(formatErrorArg("plain")).toBe("plain");
    expect(formatErrorArg(42)).toBe("42");
    expect(formatErrorArg(null)).toBe("null");
    expect(formatErrorArg({ a: 1 })).toBe('{"a":1}');
    expect(formatErrorArg(new Error("boom"))).toContain("boom");
    const noStack = new Error("no stack");
    noStack.stack = "";
    expect(formatErrorArg(noStack)).toBe("Error: no stack");
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(formatErrorArg(cyclic)).toBe("[object Object]");
    expect(formatConsoleArgs(["a", 1, "b"])).toBe("a 1 b");
  });
});

describe("ErrorPanelLog", () => {
  it("stores entries, merges repeats, caps the list and clips text", () => {
    const log = new ErrorPanelLog();
    const seen: number[] = [];
    const unsubscribe = log.subscribe(() => seen.push(log.count()));
    log.add("error", "first");
    log.add("warn", "other");
    log.add("error", "first");
    log.add("warn", "first");
    expect(log.snapshot()).toHaveLength(3);
    expect(log.snapshot()[0]).toMatchObject({
      level: "error",
      text: "first",
      count: 2,
    });
    expect(log.snapshot()[1]).toMatchObject({
      level: "warn",
      text: "other",
      count: 1,
    });
    expect(log.snapshot()[2]).toMatchObject({
      level: "warn",
      text: "first",
      count: 1,
    });
    expect(seen.length).toBe(4);
    unsubscribe();
    log.add("error", "after unsubscribe");
    expect(seen.length).toBe(4);

    for (let i = 0; i < MAX_ENTRIES + 5; i++) log.add("error", `e${i}`);
    expect(log.snapshot()).toHaveLength(MAX_ENTRIES);
    expect(log.snapshot()[MAX_ENTRIES - 1]?.text).toBe(`e${MAX_ENTRIES + 4}`);
    const long = "x".repeat(MAX_ENTRY_CHARS + 10);
    log.add("error", long);
    expect(log.snapshot().at(-1)?.text).toBe(`${"x".repeat(MAX_ENTRY_CHARS)}…`);
    expect(log.snapshot().at(-1)?.fullText).toBe(long);
    expect(log.count()).toBeGreaterThan(0);
  });
});

describe("installErrorPanel", () => {
  it("captures console output, uncaught errors and rejections", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const handle = installErrorPanel(window);
    expect(handle).not.toBeNull();
    expect(installErrorPanel(window)).toBeNull();
    expect(document.getElementById(ERROR_PANEL_ID)).not.toBeNull();

    // The panel body lets taps pass through to the game; only buttons catch taps.
    const css = document.querySelector("style")?.textContent ?? "";
    expect(css).toContain(`#${ERROR_PANEL_ID}{`);
    expect(css).toMatch(
      new RegExp(`#${ERROR_PANEL_ID}\\{[^}]*pointer-events:none`),
    );
    expect(css).toContain(`#${ERROR_PANEL_ID} button{pointer-events:auto`);

    const list = panel(".ep-list");
    const fold = panel(".ep-fold");
    expect(list.hidden).toBe(true);
    expect(list.textContent).toContain("No errors yet");

    console.error("boom", 2);
    expect(errorSpy).toHaveBeenCalledWith("boom", 2);
    expect(list.hidden).toBe(false);
    expect(panel(".ep-title").textContent).toBe("Errors · 1");
    expect(list.textContent).toContain("boom 2");

    console.warn("careful");
    console.warn("careful");
    expect(warnSpy).toHaveBeenCalledTimes(2);
    expect(panel(".ep-title").textContent).toBe("Errors · 3");
    expect(list.textContent).toContain("careful (x2)");
    expect(list.querySelectorAll(".ep-warn")).toHaveLength(1);

    // The panel never throws into the caller when a value cannot be printed.
    const bad = {
      toJSON() {
        throw new Error("no json");
      },
      toString() {
        throw new Error("no string");
      },
    };
    expect(() => console.error("bad", bad)).not.toThrow();
    expect(errorSpy).toHaveBeenCalledWith("bad", bad);

    window.dispatchEvent(
      new ErrorEvent("error", {
        message: "uncaught",
        error: new Error("uncaught error"),
      }),
    );
    window.dispatchEvent(new ErrorEvent("error", { message: "plain message" }));
    const rejection = new Event("unhandledrejection") as PromiseRejectionEvent;
    Object.defineProperty(rejection, "reason", {
      value: new Error("rejected"),
    });
    window.dispatchEvent(rejection);
    expect(list.textContent).toContain("Uncaught: Error: uncaught error");
    expect(list.textContent).toContain("Uncaught: plain message");
    expect(list.textContent).toContain("Unhandled rejection: Error: rejected");

    fold.click();
    expect(list.hidden).toBe(true);
    expect(fold.textContent).toBe("Show");
    fold.click();
    expect(list.hidden).toBe(false);
    expect(fold.textContent).toBe("Hide");
    fold.click();
    console.warn("reopens");
    expect(list.hidden).toBe(false);
  });

  it("clears the log with Clear and keeps the fold state", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    installErrorPanel(window);
    const list = panel(".ep-list");
    const title = panel(".ep-title");
    const fold = panel(".ep-fold");
    const clear = panel(".ep-clear") as HTMLButtonElement;
    console.error("boom");
    expect(title.textContent).toBe("Errors · 1");
    clear.click();
    expect(title.textContent).toBe("Errors · 0");
    expect(list.textContent).toContain("No errors yet");
    expect(list.textContent).not.toContain("boom");
    expect(list.hidden).toBe(false);

    fold.click();
    expect(list.hidden).toBe(true);
    clear.click();
    expect(list.hidden).toBe(true);

    console.error("again");
    expect(title.textContent).toBe("Errors · 1");
    expect(list.hidden).toBe(false);
    expect(list.textContent).toContain("again");
  });

  it("drags the panel by its handle and clamps it to the viewport", () => {
    const first = installErrorPanel(window);
    const root = document.getElementById(ERROR_PANEL_ID) as HTMLElement;
    const handle = panel(".ep-drag");
    expect(handle.getAttribute("aria-label")).toMatch(/drag/i);
    const css = document.querySelector("style")?.textContent ?? "";
    expect(css).toContain(`#${ERROR_PANEL_ID} .ep-drag{pointer-events:auto`);
    // A resize before any drag leaves the default CSS position alone.
    window.dispatchEvent(new Event("resize"));
    expect(root.style.left).toBe("");
    const capture = vi.fn();
    (
      handle as unknown as { setPointerCapture: typeof capture }
    ).setPointerCapture = capture;
    vi.spyOn(root, "getBoundingClientRect").mockReturnValue({
      x: 6,
      y: 6,
      left: 6,
      top: 6,
      width: 200,
      height: 100,
      right: 206,
      bottom: 106,
      toJSON: () => ({}),
    } as DOMRect);
    const ev = (type: string, x: number, y: number) =>
      new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });

    // A non-primary button does not start a drag.
    handle.dispatchEvent(
      new MouseEvent("pointerdown", { bubbles: true, button: 2 }),
    );
    window.dispatchEvent(ev("pointermove", 120, 70));
    expect(root.style.left).toBe("");

    handle.dispatchEvent(ev("pointerdown", 20, 20));
    expect(capture).toHaveBeenCalledTimes(1);
    window.dispatchEvent(ev("pointermove", 120, 70));
    expect(root.style.left).toBe("106px");
    expect(root.style.top).toBe("56px");
    expect(root.style.right).toBe("auto");
    expect(root.style.bottom).toBe("auto");

    // Dragging past an edge stops at the viewport edge, not off-screen.
    window.dispatchEvent(ev("pointermove", 5000, 5000));
    expect(root.style.left).toBe(`${window.innerWidth - 200}px`);
    expect(root.style.top).toBe(`${window.innerHeight - 100}px`);
    window.dispatchEvent(ev("pointermove", -5000, -5000));
    expect(root.style.left).toBe("0px");
    expect(root.style.top).toBe("0px");

    window.dispatchEvent(ev("pointerup", 0, 0));
    window.dispatchEvent(ev("pointermove", 300, 300));
    expect(root.style.left).toBe("0px");
    expect(root.style.top).toBe("0px");
    // A pointerup with no active drag is ignored.
    window.dispatchEvent(ev("pointerup", 10, 10));
    expect(root.style.left).toBe("0px");

    // Dragging works when the handle has no setPointerCapture.
    (handle as unknown as { setPointerCapture?: unknown }).setPointerCapture =
      undefined;
    handle.dispatchEvent(ev("pointerdown", 20, 20));
    window.dispatchEvent(ev("pointermove", 40, 40));
    expect(root.style.left).toBe("26px");
    expect(root.style.top).toBe("26px");
    window.dispatchEvent(ev("pointerup", 40, 40));

    // A viewport shrink clamps a dragged panel back on screen.
    handle.dispatchEvent(ev("pointerdown", 20, 20));
    window.dispatchEvent(ev("pointermove", 5000, 5000));
    window.dispatchEvent(ev("pointerup", 5000, 5000));
    expect(root.style.left).toBe(`${window.innerWidth - 200}px`);
    vi.stubGlobal("innerWidth", 300);
    vi.stubGlobal("innerHeight", 200);
    window.dispatchEvent(new Event("resize"));
    expect(root.style.left).toBe("100px");
    expect(root.style.top).toBe("100px");

    // The next install starts at the saved spot.
    first?.restore();
    const second = installErrorPanel(window);
    const nextRoot = document.getElementById(ERROR_PANEL_ID) as HTMLElement;
    expect(nextRoot.style.left).toBe("100px");
    expect(nextRoot.style.top).toBe("100px");
    second?.restore();

    // A reload reads the spot from sessionStorage; bad data is ignored.
    resetErrorPanelForTests();
    installErrorPanel(window);
    const reloaded = document.getElementById(ERROR_PANEL_ID) as HTMLElement;
    expect(reloaded.style.left).toBe("100px");
    expect(reloaded.style.top).toBe("100px");
    resetErrorPanelForTests();
    sessionStorage.setItem(ERROR_PANEL_POSITION_KEY, "bad");
    installErrorPanel(window);
    expect(
      (document.getElementById(ERROR_PANEL_ID) as HTMLElement).style.left,
    ).toBe("");
  });

  it("copies the log with build details and resets the button label", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: clipboard,
    });
    vi.stubEnv("VITE_BUILD_ID", "build-123");
    installErrorPanel(window);
    console.error("dup");
    console.error("dup");
    console.warn("two");
    const long = "x".repeat(MAX_ENTRY_CHARS + 10);
    console.error(long);
    const copy = panel(".ep-copy") as HTMLButtonElement;
    copy.click();
    await Promise.resolve();
    expect(clipboard.writeText).toHaveBeenCalledTimes(1);
    const copied = clipboard.writeText.mock.calls[0]?.[0] as string;
    expect(copied).toContain("DefenseGame error panel");
    expect(copied).toContain("Build: build-123");
    expect(copied).toContain(`URL: ${window.location.href}`);
    expect(copied).toContain(`Browser: ${window.navigator.userAgent}`);
    expect(copied).toContain("ERROR: dup (x2)");
    expect(copied).toContain("WARN: two");
    expect(copied).toContain(`ERROR: ${long}`);
    expect(copied).not.toContain(`${long.slice(0, MAX_ENTRY_CHARS)}…`);
    expect(copy.textContent).toBe("Copied");
    vi.advanceTimersByTime(1500);
    expect(copy.textContent).toBe("Copy");
  });

  it("shows Copy failed when the clipboard rejects or is missing", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const rejecting = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: { writeText: rejecting },
    });
    installErrorPanel(window);
    const copy = panel(".ep-copy") as HTMLButtonElement;
    copy.click();
    await Promise.resolve();
    expect(copy.textContent).toBe("Copy failed");
    vi.advanceTimersByTime(1500);
    expect(copy.textContent).toBe("Copy");

    resetErrorPanelForTests();
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: undefined,
    });
    installErrorPanel(window);
    const copyAgain = panel(".ep-copy") as HTMLButtonElement;
    copyAgain.click();
    await Promise.resolve();
    expect(copyAgain.textContent).toBe("Copy failed");
  });

  it("closes to a corner button and reopens with the current count", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const handle = installErrorPanel(window);
    const root = document.getElementById(ERROR_PANEL_ID) as HTMLElement;
    const reopen = document.getElementById(
      ERROR_PANEL_REOPEN_ID,
    ) as HTMLButtonElement;
    const close = panel(".ep-close") as HTMLButtonElement;
    const css = document.querySelector("style")?.textContent ?? "";
    expect(css).toContain(`#${ERROR_PANEL_REOPEN_ID}{`);
    expect(css).toContain(`#${ERROR_PANEL_ID}[hidden]`);
    expect(close.getAttribute("aria-label")).toMatch(/close/i);
    expect(root.hidden).toBe(false);
    expect(reopen.hidden).toBe(true);

    close.click();
    expect(root.hidden).toBe(true);
    expect(reopen.hidden).toBe(false);
    console.error("while closed");
    expect(reopen.textContent).toBe("Errors · 1");
    expect(root.hidden).toBe(true);

    reopen.click();
    expect(root.hidden).toBe(false);
    expect(reopen.hidden).toBe(true);
    expect(panel(".ep-title").textContent).toBe("Errors · 1");
    expect(panel(".ep-list").textContent).toContain("while closed");

    close.click();
    handle?.restore();
    expect(document.getElementById(ERROR_PANEL_ID)).toBeNull();
    expect(document.getElementById(ERROR_PANEL_REOPEN_ID)).toBeNull();
  });

  it("restores entries after a reload and clears them from storage", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const first = installErrorPanel(window);
    console.error("persisted");
    expect(sessionStorage.getItem(ERROR_PANEL_STORAGE_KEY)).toContain(
      "persisted",
    );
    first?.restore();

    installErrorPanel(window);
    expect(panel(".ep-title").textContent).toBe("Errors · 1");
    expect(panel(".ep-list").hidden).toBe(false);
    expect(panel(".ep-list").textContent).toContain("persisted");

    (panel(".ep-clear") as HTMLButtonElement).click();
    expect(sessionStorage.getItem(ERROR_PANEL_STORAGE_KEY)).toBe("[]");
    resetErrorPanelForTests();

    installErrorPanel(window);
    expect(panel(".ep-title").textContent).toBe("Errors · 0");
    expect(panel(".ep-list").hidden).toBe(true);

    // Bad JSON and a non-array value fall back to an empty log.
    resetErrorPanelForTests();
    sessionStorage.setItem(ERROR_PANEL_STORAGE_KEY, "{bad");
    installErrorPanel(window);
    expect(panel(".ep-title").textContent).toBe("Errors · 0");

    resetErrorPanelForTests();
    sessionStorage.setItem(ERROR_PANEL_STORAGE_KEY, '{"not":"a list"}');
    installErrorPanel(window);
    expect(panel(".ep-title").textContent).toBe("Errors · 0");
  });

  it("still records errors when sessionStorage throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    installErrorPanel(window);
    expect(() => console.error("no storage")).not.toThrow();
    expect(panel(".ep-title").textContent).toBe("Errors · 1");
    expect(panel(".ep-list").textContent).toContain("no storage");

    // Dragging still works when the position cannot be saved.
    const handle = panel(".ep-drag");
    handle.dispatchEvent(
      new MouseEvent("pointerdown", {
        bubbles: true,
        clientX: 10,
        clientY: 10,
      }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", {
        bubbles: true,
        clientX: 60,
        clientY: 70,
      }),
    );
    window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
    expect(
      (document.getElementById(ERROR_PANEL_ID) as HTMLElement).style.left,
    ).toBe("50px");
  });

  it("keeps listener logging failures from escaping", () => {
    installErrorPanel(window);
    const seen: string[] = [];
    const watch = (event: ErrorEvent): void => {
      seen.push(event.message);
    };
    window.addEventListener("error", watch);
    const add = vi
      .spyOn(ErrorPanelLog.prototype, "add")
      .mockImplementation(() => {
        throw new Error("log full");
      });
    window.dispatchEvent(new ErrorEvent("error", { message: "uncaught" }));
    const rejection = new Event("unhandledrejection") as PromiseRejectionEvent;
    Object.defineProperty(rejection, "reason", { value: "rejected" });
    window.dispatchEvent(rejection);
    window.removeEventListener("error", watch);
    expect(add).toHaveBeenCalledTimes(2);
    expect(seen).toEqual(["uncaught"]);
    add.mockRestore();
  });

  it("records a main-thread stall and ignores hidden time", () => {
    vi.useFakeTimers();
    let hidden = false;
    const ownHidden = Object.getOwnPropertyDescriptor(document, "hidden");
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => hidden,
    });
    try {
      installErrorPanel(window);
      const list = panel(".ep-list");
      const alive = panel(".ep-alive");
      expect(alive.textContent).toMatch(/^alive \d\d:\d\d:\d\d$/);

      vi.advanceTimersByTime(HEARTBEAT_MS);
      expect(list.querySelectorAll(".ep-stall")).toHaveLength(0);

      vi.setSystemTime(Date.now() + STALL_THRESHOLD_MS + 1000);
      vi.advanceTimersByTime(HEARTBEAT_MS);
      expect(list.querySelectorAll(".ep-stall")).toHaveLength(1);
      expect(list.textContent).toContain("Main thread stalled for");

      hidden = true;
      vi.setSystemTime(Date.now() + 10_000);
      vi.advanceTimersByTime(HEARTBEAT_MS);
      expect(list.querySelectorAll(".ep-stall")).toHaveLength(1);

      hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(HEARTBEAT_MS);
      expect(list.querySelectorAll(".ep-stall")).toHaveLength(1);
    } finally {
      if (ownHidden) Object.defineProperty(document, "hidden", ownHidden);
      else Reflect.deleteProperty(document, "hidden");
    }
  });

  it("restores console, listeners, timers and DOM and can install again", () => {
    vi.useFakeTimers();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const originalError = console.error;
    const originalWarn = console.warn;
    const handle = installErrorPanel(window);
    expect(console.error).not.toBe(originalError);
    expect(console.warn).not.toBe(originalWarn);

    handle?.restore();
    expect(console.error).toBe(originalError);
    expect(console.warn).toBe(originalWarn);
    expect(document.getElementById(ERROR_PANEL_ID)).toBeNull();
    expect(document.querySelectorAll("style")).toHaveLength(0);

    console.error("after restore");
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).not.toHaveBeenCalled();
    window.dispatchEvent(new ErrorEvent("error", { message: "ignored" }));
    expect(document.getElementById(ERROR_PANEL_ID)).toBeNull();

    expect(installErrorPanel(window)).not.toBeNull();
    expect(document.getElementById(ERROR_PANEL_ID)).not.toBeNull();
  });
});
