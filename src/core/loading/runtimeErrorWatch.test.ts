// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  installRuntimeErrorWatch,
  isBenignRuntimeError,
} from "./runtimeErrorWatch";

function fireError(error: unknown, message?: string): void {
  const event = new Event("error");
  Object.defineProperty(event, "error", { value: error });
  if (message !== undefined) {
    Object.defineProperty(event, "message", { value: message });
  }
  window.dispatchEvent(event);
}

function fireRejection(reason: unknown): void {
  const event = new Event("unhandledrejection");
  Object.defineProperty(event, "reason", { value: reason });
  window.dispatchEvent(event);
}

beforeAll(() => {
  // Keep jsdom from reporting the synthetic error events as uncaught once the
  // watch under test has been disposed.
  window.addEventListener("error", (event) => event.preventDefault());
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isBenignRuntimeError", () => {
  it("ignores resize-observer loops and opaque script errors", () => {
    expect(
      isBenignRuntimeError(new Error("ResizeObserver loop limit exceeded")),
    ).toBe(true);
    expect(
      isBenignRuntimeError(
        "ResizeObserver loop completed with undelivered notifications.",
      ),
    ).toBe(true);
    expect(isBenignRuntimeError("Script error.")).toBe(true);
  });

  it("keeps real errors", () => {
    expect(isBenignRuntimeError(new Error("boom"))).toBe(false);
    expect(isBenignRuntimeError("Script error: boom")).toBe(false);
    expect(isBenignRuntimeError(42)).toBe(false);
    expect(isBenignRuntimeError(null)).toBe(false);
  });
});

describe("installRuntimeErrorWatch", () => {
  it("reports the first uncaught error once across errors and rejections", () => {
    const report = vi.fn();
    const watch = installRuntimeErrorWatch(report);
    try {
      fireError(new Error("boom"));
      fireRejection(new Error("later"));
      expect(report).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenCalledWith(expect.any(Error));
    } finally {
      watch.dispose();
    }
  });

  it("falls back to the event message when no error object is present", () => {
    const report = vi.fn();
    const watch = installRuntimeErrorWatch(report);
    try {
      fireError(undefined, "Script failed");
      expect(report).toHaveBeenCalledWith("Script failed");
    } finally {
      watch.dispose();
    }
  });

  it("reports an unhandled rejection reason", () => {
    const report = vi.fn();
    const watch = installRuntimeErrorWatch(report);
    try {
      fireRejection("offline");
      expect(report).toHaveBeenCalledWith("offline");
    } finally {
      watch.dispose();
    }
  });

  it("skips benign browser noise", () => {
    const report = vi.fn();
    const watch = installRuntimeErrorWatch(report);
    try {
      fireError(new Error("ResizeObserver loop limit exceeded"));
      expect(report).not.toHaveBeenCalled();
      fireRejection(new Error("real failure"));
      expect(report).toHaveBeenCalledTimes(1);
    } finally {
      watch.dispose();
    }
  });

  it("swallows a throw from the reporter and does not retry it", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const report = vi.fn(() => {
      throw new Error("reporter broke");
    });
    const watch = installRuntimeErrorWatch(report);
    try {
      expect(() => fireError(new Error("boom"))).not.toThrow();
      fireRejection(new Error("later"));
      expect(report).toHaveBeenCalledTimes(1);
      expect(log).toHaveBeenCalledWith(
        "Runtime error reporter failed",
        expect.any(Error),
      );
    } finally {
      watch.dispose();
    }
  });

  it("keeps listening when the reporter declines to show the error", () => {
    const report = vi
      .fn<(error: unknown) => boolean>()
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const watch = installRuntimeErrorWatch(report);
    try {
      fireError(new Error("first"));
      fireError(new Error("second"));
      fireRejection(new Error("third"));
      expect(report).toHaveBeenCalledTimes(2);
    } finally {
      watch.dispose();
    }
  });

  it("stops listening after dispose", () => {
    const report = vi.fn();
    const watch = installRuntimeErrorWatch(report);
    watch.dispose();
    fireError(new Error("boom"));
    fireRejection("offline");
    expect(report).not.toHaveBeenCalled();
  });
});
