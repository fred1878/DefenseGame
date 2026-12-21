// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BOOT_SLOW_MS,
  dismissBootScreen,
  installBootWatch,
  resetBootScreenForTests,
} from "./bootScreen";

function fireWindowError(error: unknown, message?: string): void {
  const event = new Event("error");
  Object.defineProperty(event, "error", { value: error });
  if (message !== undefined) {
    Object.defineProperty(event, "message", { value: message });
  }
  window.dispatchEvent(event);
}

function addSplash(): HTMLElement {
  const splash = document.createElement("p");
  splash.id = "loading-splash";
  splash.textContent = "Loading…";
  document.body.append(splash);
  return splash;
}

describe("bootScreen", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = "";
  });

  afterEach(() => {
    resetBootScreenForTests();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("shows an error screen with a Reload button for a failed boot", () => {
    const splash = addSplash();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const reload = vi.fn();
    const watch = installBootWatch(reload);

    watch.fail(new Error("chunk 404"));

    expect(log).toHaveBeenCalledWith("Game failed to start", expect.any(Error));
    expect(splash.classList.contains("boot-notice")).toBe(true);
    expect(splash.textContent).toContain("The game could not start.");
    expect(splash.textContent).toContain("Check your connection, then reload.");
    const button = splash.querySelector("button");
    expect(button?.textContent).toBe("Reload");
    button?.click();
    expect(reload).toHaveBeenCalledTimes(1);

    // A second failure does not stack another screen.
    watch.fail(new Error("again"));
    expect(log).toHaveBeenCalledTimes(1);
    expect(splash.querySelectorAll("button")).toHaveLength(1);
    // The slow notice timer was cleared by the error.
    vi.advanceTimersByTime(BOOT_SLOW_MS);
    expect(splash.textContent).not.toContain("taking longer");
  });

  it("shows the error for a window error event once", () => {
    addSplash();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const watch = installBootWatch(() => {});

    fireWindowError(new Error("boom"));
    watch.fail(new Error("boom 2"));

    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("Game failed to start", expect.any(Error));
  });

  it("ignores benign browser noise while the splash is up", () => {
    const splash = addSplash();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    installBootWatch(() => {});

    fireWindowError(new Error("ResizeObserver loop limit exceeded"));
    fireWindowError("Script error.");
    const rejection = new Event("unhandledrejection");
    Object.defineProperty(rejection, "reason", { value: "Script error." });
    window.dispatchEvent(rejection);

    expect(log).not.toHaveBeenCalled();
    expect(splash.textContent).toBe("Loading…");
  });

  it("falls back to the event message when a window error has no error object", () => {
    addSplash();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    installBootWatch(() => {});

    fireWindowError(undefined, "Script failed");

    expect(log).toHaveBeenCalledWith("Game failed to start", "Script failed");
  });

  it("handles an unhandled rejection while the splash is up", () => {
    addSplash();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    installBootWatch(() => {});
    const event = new Event("unhandledrejection");
    Object.defineProperty(event, "reason", { value: "offline" });

    window.dispatchEvent(event);

    expect(log).toHaveBeenCalledWith("Game failed to start", "offline");
  });

  it("shows a non-blocking slow notice after the stall delay", () => {
    const splash = addSplash();
    const reload = vi.fn();
    installBootWatch(reload);

    vi.advanceTimersByTime(BOOT_SLOW_MS - 1);
    expect(splash.querySelector("button")).toBeNull();
    vi.advanceTimersByTime(1);

    expect(splash.textContent).toContain("Loading…");
    expect(splash.textContent).toContain("taking longer");
    expect(splash.classList.contains("boot-notice")).toBe(true);
    splash.querySelector("button")?.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not show the slow notice when the splash is gone", () => {
    const splash = addSplash();
    installBootWatch(() => {});

    splash.remove();
    vi.advanceTimersByTime(BOOT_SLOW_MS);

    expect(document.querySelector("button")).toBeNull();
  });

  it("replaces the slow notice with the error screen if boot fails later", () => {
    const splash = addSplash();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    installBootWatch(() => {});

    vi.advanceTimersByTime(BOOT_SLOW_MS);
    expect(splash.textContent).toContain("taking longer");

    fireWindowError(new Error("late failure"));

    expect(log).toHaveBeenCalledTimes(1);
    expect(splash.textContent).toContain("The game could not start.");
    expect(splash.textContent).not.toContain("taking longer");
    expect(splash.querySelectorAll("button")).toHaveLength(1);
  });

  it("ignores failures when there is no splash or the watch is dismissed", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const watch = installBootWatch(() => {});

    watch.fail(new Error("no splash"));
    expect(log).not.toHaveBeenCalled();

    addSplash();
    watch.dismiss();
    watch.fail(new Error("after dismiss"));
    expect(log).not.toHaveBeenCalled();
  });

  it("dismissBootScreen removes the splash, stops watchers and clears timers", () => {
    const splash = addSplash();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const watch = installBootWatch(() => {});

    dismissBootScreen();
    expect(splash.isConnected).toBe(false);

    watch.fail(new Error("late"));
    vi.advanceTimersByTime(BOOT_SLOW_MS);
    expect(log).not.toHaveBeenCalled();

    // A second dismiss with no active watch and no splash is a no-op.
    dismissBootScreen();
  });

  it("a new install replaces the previous watch; resets clear an active watch", () => {
    addSplash();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const first = installBootWatch(() => {});
    const second = installBootWatch(() => {});

    first.fail(new Error("old watch"));
    expect(log).not.toHaveBeenCalled();

    second.fail(new Error("new watch"));
    expect(log).toHaveBeenCalledTimes(1);

    resetBootScreenForTests();
    resetBootScreenForTests();
    second.fail(new Error("after reset"));
    expect(log).toHaveBeenCalledTimes(1);
  });
});
