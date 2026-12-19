import { afterEach, describe, expect, it, vi } from "vitest";
import { DataStore } from "./DataStore";

/** Boot's JSON load: retry a 429 / 5xx or a dropped request, give up on a 4xx. */
describe("DataStore config fetch retries", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("tries a 503 three times, then rejects", async () => {
    const fetchMock = vi.fn(
      async () => ({ ok: false, status: 503 }) as Response,
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(new DataStore().loadDefenseData()).rejects.toThrow(
      /Failed to load .*: 503/,
    );
    const urls = (fetchMock.mock.calls as unknown[][]).map((call) =>
      String(call[0]),
    );
    expect(
      urls.filter((url) => url.endsWith("data/enemies.json")),
    ).toHaveLength(3);
  });

  it("stops at the first 404 instead of retrying", async () => {
    const fetchMock = vi.fn(
      async () => ({ ok: false, status: 404 }) as Response,
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(new DataStore().loadDefenseData()).rejects.toThrow(
      /Failed to load .*: 404/,
    );
    const urls = (fetchMock.mock.calls as unknown[][]).map((call) =>
      String(call[0]),
    );
    expect(
      urls.filter((url) => url.endsWith("data/enemies.json")),
    ).toHaveLength(1);
  });

  it("retries a dropped request and reports a front-end error", async () => {
    const fetchMock = vi.fn(async () => {
      throw "offline";
    });
    vi.stubGlobal("fetch", fetchMock);

    // Promise.all reports the first rejection: the enemies file, tried three times.
    await expect(new DataStore().loadDefenseData()).rejects.toThrow(
      /Failed to load .*data\/enemies\.json/,
    );
    const urls = (fetchMock.mock.calls as unknown[][]).map((call) =>
      String(call[0]),
    );
    expect(
      urls.filter((url) => url.endsWith("data/enemies.json")),
    ).toHaveLength(3);
  });
});
