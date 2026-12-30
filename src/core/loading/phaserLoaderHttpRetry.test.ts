import { afterEach, describe, expect, it, vi } from "vitest";
import {
  installPhaserLoaderHttpRetry,
  resetPhaserLoaderHttpRetryForTests,
  scheduleLoaderFileRetry,
  shouldRetryLoaderFile,
  type LoaderFile,
} from "./phaserLoaderHttpRetry";
import { HTTP_LOAD_ATTEMPTS } from "./httpRetry";

describe("phaser loader HTTP retry helpers", () => {
  afterEach(() => {
    resetPhaserLoaderHttpRetryForTests();
  });
  it("retries 5xx and image-tag failures but not 404", () => {
    const base = { url: "x", load: () => undefined } satisfies LoaderFile;
    expect(
      shouldRetryLoaderFile({
        ...base,
        xhrLoader: { status: 503 } as XMLHttpRequest,
      }),
    ).toBe(true);
    expect(shouldRetryLoaderFile({ ...base, xhrLoader: null })).toBe(true);
    expect(
      shouldRetryLoaderFile({
        ...base,
        xhrLoader: { status: 404 } as XMLHttpRequest,
      }),
    ).toBe(false);
  });

  it("stops scheduling when retries are exhausted", () => {
    const file: LoaderFile = {
      url: "a.png",
      load: vi.fn(),
      __httpRetryLeft: 0,
    };
    expect(scheduleLoaderFileRetry(file)).toBe(false);
    expect(file.load).not.toHaveBeenCalled();
  });

  it("keeps an existing retry budget without re-initializing", () => {
    const file: LoaderFile = {
      url: "a.png",
      load: vi.fn(),
      __httpRetryLeft: 2,
    };
    expect(scheduleLoaderFileRetry(file)).toBe(true);
    expect(file.__httpRetryLeft).toBe(1);
  });

  it("cache-busts the url and re-queues load", () => {
    const file: LoaderFile = {
      url: "assets/a.png?v=1",
      load: vi.fn(),
      resetXHR: vi.fn(),
    };
    expect(scheduleLoaderFileRetry(file)).toBe(true);
    expect(file.url).toMatch(/_retry=2/);
    expect(file.load).not.toHaveBeenCalled();
    expect(file.__httpRetryLeft).toBe(HTTP_LOAD_ATTEMPTS - 2);
  });

  it("no-ops when LoaderPlugin is missing", () => {
    installPhaserLoaderHttpRetry({ Loader: {} } as never);
    expect(() =>
      installPhaserLoaderHttpRetry({ Loader: {} } as never),
    ).not.toThrow();
  });

  it("installs on LoaderPlugin.nextFile and clears retry state on success", () => {
    const original = vi.fn();
    const proto = { nextFile: original };
    const runtime = { Loader: { LoaderPlugin: { prototype: proto } } };
    installPhaserLoaderHttpRetry(runtime as never);
    installPhaserLoaderHttpRetry(runtime as never);

    const file: LoaderFile & { __httpRetryLeft?: number } = {
      url: "a.png",
      load: vi.fn(),
      xhrLoader: { status: 503 } as XMLHttpRequest,
      __httpRetryLeft: 1,
    };
    proto.nextFile(file, true);
    expect(original).toHaveBeenCalledWith(file, true);
    expect(file.__httpRetryLeft).toBeUndefined();

    original.mockClear();
    proto.nextFile(
      {
        url: "b.png",
        load: vi.fn(),
        xhrLoader: { status: 404 } as XMLHttpRequest,
      },
      false,
    );
    expect(original).toHaveBeenCalledOnce();

    original.mockClear();
    const retryable: LoaderFile = {
      url: "c.png",
      load: vi.fn(),
      xhrLoader: { status: 503 } as XMLHttpRequest,
    };
    proto.nextFile(retryable, false);
    expect(original).not.toHaveBeenCalled();
    expect(retryable.__httpRetryLeft).toBe(HTTP_LOAD_ATTEMPTS - 2);
  });
});
