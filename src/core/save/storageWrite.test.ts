import { afterEach, describe, expect, it, vi } from "vitest";
import { clearSaveFailure, saveFailure } from "./saveHealth";
import {
  isQuotaError,
  readStored,
  removeStored,
  writeStoredJson,
  writeStoredRaw,
} from "./storageWrite";

type Store = Map<string, string>;

function stubStorage(
  fail?: (op: "set" | "get" | "remove") => Error | null,
): Store {
  const map: Store = new Map();
  const storage = {
    getItem: (key: string) => {
      const err = fail?.("get");
      if (err) throw err;
      return map.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      const err = fail?.("set");
      if (err) throw err;
      map.set(key, value);
    },
    removeItem: (key: string) => {
      const err = fail?.("remove");
      if (err) throw err;
      map.delete(key);
    },
  };
  vi.stubGlobal("localStorage", storage);
  return map;
}

afterEach(() => {
  vi.unstubAllGlobals();
  clearSaveFailure();
});

describe("storageWrite", () => {
  it("round-trips raw and JSON values", () => {
    const map = stubStorage();
    expect(writeStoredRaw("a", "1")).toBe(true);
    expect(writeStoredJson("b", { n: 2 })).toBe(true);
    expect(map.get("a")).toBe("1");
    expect(JSON.parse(map.get("b") ?? "")).toEqual({ n: 2 });
    expect(readStored("a")).toBe("1");
  });

  it("never throws on a full store and records why", () => {
    stubStorage(() => new DOMException("full", "QuotaExceededError"));
    expect(writeStoredRaw("a", "1")).toBe(false);
    expect(saveFailure()).toBe("quota");
  });

  it("records blocked storage separately from a full one", () => {
    stubStorage(() => new Error("SecurityError: denied"));
    expect(writeStoredJson("a", 1)).toBe(false);
    expect(saveFailure()).toBe("unavailable");
  });

  it("treats an unserialisable value as a failed write", () => {
    stubStorage();
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(writeStoredJson("a", circular)).toBe(false);
    expect(saveFailure()).toBe("invalid");
  });

  it("reads and removes without throwing", () => {
    stubStorage(() => new Error("nope"));
    expect(readStored("a")).toBeNull();
    expect(() => removeStored("a")).not.toThrow();
  });

  it("reports no storage as a failed write", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(writeStoredJson("a", 1)).toBe(false);
  });

  it("classifies quota errors by name or message", () => {
    expect(isQuotaError(new DOMException("x", "QuotaExceededError"))).toBe(
      true,
    );
    expect(
      isQuotaError(new DOMException("x", "NS_ERROR_DOM_QUOTA_REACHED")),
    ).toBe(true);
    expect(isQuotaError(new Error("quota exceeded"))).toBe(true);
    expect(isQuotaError(new Error("nope"))).toBe(false);
    expect(isQuotaError("nope")).toBe(false);
  });
});
