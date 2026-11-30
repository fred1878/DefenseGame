import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanupLegacyPwa, isAppScope } from "./cleanupLegacyPwa";

const env = import.meta.env as unknown as Record<string, unknown>;
const originalEnv = { ...env };

function setEnv(partial: Record<string, unknown>): void {
  for (const key of Object.keys(env)) {
    delete env[key];
  }
  Object.assign(env, originalEnv, partial);
}

type Registration = {
  scope: string;
  unregister: () => Promise<boolean>;
};

function registration(scope: string): Registration {
  return { scope, unregister: vi.fn(async () => true) };
}

function fakeStorage(store = new Map<string, string>()) {
  return {
    store,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

/** Stub the page a production tab would see, serving `registrations`. */
function stubPage(
  registrations: Registration[],
  storage: ReturnType<typeof fakeStorage> = fakeStorage(),
) {
  const reload = vi.fn();
  vi.stubGlobal("window", {
    location: { href: "https://example.test/", reload },
  });
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("navigator", {
    serviceWorker: { getRegistrations: async () => registrations },
  });
  setEnv({ PROD: true, VITE_E2E: "false", BASE_URL: "/DefenseGame/" });
  return { reload, storage };
}

afterEach(() => {
  setEnv({});
  vi.unstubAllGlobals();
});

describe("isAppScope", () => {
  it("only claims registrations scoped to this app's base path", () => {
    expect(
      isAppScope("https://fred1878.github.io/DefenseGame/", "/DefenseGame/"),
    ).toBe(true);
    // A scope without the trailing slash still belongs to this app.
    expect(
      isAppScope("https://fred1878.github.io/DefenseGame", "/DefenseGame/"),
    ).toBe(true);
    expect(
      isAppScope("https://fred1878.github.io/Other/", "/DefenseGame/"),
    ).toBe(false);
    expect(isAppScope("https://fred1878.github.io/", "/DefenseGame/")).toBe(
      false,
    );
    expect(isAppScope("not a url", "/DefenseGame/")).toBe(false);
  });

  it("never claims a worker when the app is served from the origin root", () => {
    // Another project on the same origin could own that registration.
    expect(isAppScope("https://fred1878.github.io/", "/")).toBe(false);
    expect(isAppScope("https://fred1878.github.io/DefenseGame/", "/")).toBe(
      false,
    );
  });
});

describe("cleanupLegacyPwa", () => {
  it("unregisters this app's worker, then reloads once", async () => {
    const ours = registration("https://example.test/DefenseGame/");
    const foreign = registration("https://example.test/Other/");
    const { reload, storage } = stubPage([ours, foreign]);

    await cleanupLegacyPwa();

    expect(ours.unregister).toHaveBeenCalledOnce();
    expect(foreign.unregister).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
    expect(storage.getItem("defensegame:legacy-pwa-cleaned")).toBe("1");
  });

  it("leaves the page alone when no worker of ours is registered", async () => {
    const { reload } = stubPage([
      registration("https://example.test/Other/"),
    ]);

    await cleanupLegacyPwa();

    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads at most once per tab", async () => {
    const ours = registration("https://example.test/DefenseGame/");
    const { reload } = stubPage([ours]);

    await cleanupLegacyPwa();
    await cleanupLegacyPwa();

    expect(reload).toHaveBeenCalledOnce();
  });

  it("does not reload when storage cannot record the cleanup", async () => {
    const reload = vi.fn();
    vi.stubGlobal("window", {
      location: { href: "https://example.test/", reload },
    });
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("storage blocked");
      },
      setItem: () => {
        throw new Error("storage blocked");
      },
    });
    vi.stubGlobal("navigator", {
      serviceWorker: {
        getRegistrations: async () => [
          registration("https://example.test/DefenseGame/"),
        ],
      },
    });
    setEnv({ PROD: true, VITE_E2E: "false", BASE_URL: "/DefenseGame/" });

    await cleanupLegacyPwa();

    expect(reload).not.toHaveBeenCalled();
  });

  it("never blocks the boot when the browser refuses the query", async () => {
    const { reload } = stubPage([]);
    vi.stubGlobal("navigator", {
      serviceWorker: {
        getRegistrations: async () => {
          throw new Error("registration unavailable");
        },
      },
    });

    await expect(cleanupLegacyPwa()).resolves.toBeUndefined();

    expect(reload).not.toHaveBeenCalled();
  });

  it("skips outside production and in e2e", async () => {
    const ours = registration("https://example.test/DefenseGame/");
    const { reload } = stubPage([ours]);

    setEnv({ PROD: false, BASE_URL: "/DefenseGame/" });
    await cleanupLegacyPwa();
    setEnv({ PROD: true, VITE_E2E: "true", BASE_URL: "/DefenseGame/" });
    await cleanupLegacyPwa();

    expect(ours.unregister).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("skips when the page has no service worker support", async () => {
    const { reload } = stubPage([]);
    vi.stubGlobal("navigator", {});

    await cleanupLegacyPwa();

    expect(reload).not.toHaveBeenCalled();
  });
});
