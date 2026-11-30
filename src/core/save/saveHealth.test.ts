import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearSaveFailure,
  noteSaveFailure,
  onSaveFailure,
  saveFailure,
  saveFailureMessage,
} from "./saveHealth";

afterEach(() => clearSaveFailure());

describe("saveHealth", () => {
  it("starts clear and records the first failure", () => {
    expect(saveFailure()).toBeNull();
    noteSaveFailure("quota");
    expect(saveFailure()).toBe("quota");
  });

  it("tells subscribers about failures and clears", () => {
    const seen: Array<string | null> = [];
    const off = onSaveFailure((f) => seen.push(f));
    noteSaveFailure("unavailable");
    clearSaveFailure();
    off();
    noteSaveFailure("quota");
    expect(seen).toEqual(["unavailable", null]);
  });

  it("does not notify on a redundant clear", () => {
    const listener = vi.fn();
    onSaveFailure(listener);
    clearSaveFailure();
    expect(listener).not.toHaveBeenCalled();
  });

  it("writes a different line for quota and blocked storage", () => {
    expect(saveFailureMessage(null)).toBeNull();
    expect(saveFailureMessage("quota")).toContain("storage is full");
    expect(saveFailureMessage("unavailable")).toContain("blocked storage");
    expect(saveFailureMessage("invalid")).toContain("blocked storage");
  });
});
