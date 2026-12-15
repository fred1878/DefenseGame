import { afterEach, describe, expect, it, vi } from "vitest";
import { ensureFreshBuild } from "./ensureFreshBuild";

const env = import.meta.env as unknown as Record<string, unknown>;
const originalEnv = { ...env };

function setEnv(partial: Record<string, unknown>): void {
  for (const key of Object.keys(env)) delete env[key];
  Object.assign(env, originalEnv, partial);
}

describe("ensureFreshBuild branch closure", () => {
  afterEach(() => {
    setEnv({});
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("treats a missing embedded build id as unknown", async () => {
    setEnv({
      PROD: true,
      VITE_E2E: "false",
      BASE_URL: "/",
    });
    delete env.VITE_BUILD_ID;
    const replace = vi.fn();
    vi.stubGlobal("window", {
      location: { href: "https://example.com/game/", replace },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ buildId: "new" }),
      })),
    );

    await ensureFreshBuild();

    expect(replace).toHaveBeenCalledOnce();
    expect(String(replace.mock.calls[0]![0])).toContain("b=new");
  });
});
