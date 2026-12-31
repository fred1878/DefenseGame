import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadSaveFile } from "./downloadFile";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("downloadSaveFile", () => {
  it("clicks a temporary link with a Blob URL and revokes it", async () => {
    vi.useFakeTimers();
    const click = vi.fn();
    const remove = vi.fn();
    const link = { href: "", download: "", click, remove };
    const createElement = vi.fn(() => link);
    const append = vi.fn();
    vi.stubGlobal("document", { createElement, body: { append } });
    const createObjectURL = vi.fn((_blob: Blob) => "blob:save");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });

    downloadSaveFile("save.json", '{"night":2}');

    expect(createElement).toHaveBeenCalledWith("a");
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0]?.[0];
    expect(blob).toBeInstanceOf(Blob);
    await expect(blob!.text()).resolves.toBe('{"night":2}');
    expect(link.href).toBe("blob:save");
    expect(link.download).toBe("save.json");
    expect(append).toHaveBeenCalledWith(link);
    expect(click).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(1);
    // The blob URL stays valid for the download task before it is revoked.
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:save");
  });

  it("does nothing without a document", () => {
    const createObjectURL = vi.fn(() => "blob:save");
    vi.stubGlobal("URL", { createObjectURL });
    vi.stubGlobal("document", undefined);
    downloadSaveFile("save.json", "{}");
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it("does nothing without Blob URL support", () => {
    const createElement = vi.fn();
    vi.stubGlobal("document", { createElement });
    vi.stubGlobal("URL", undefined);
    downloadSaveFile("save.json", "{}");
    expect(createElement).not.toHaveBeenCalled();

    vi.stubGlobal("URL", {});
    downloadSaveFile("save.json", "{}");
    expect(createElement).not.toHaveBeenCalled();
  });
});
