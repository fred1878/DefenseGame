import { describe, expect, it } from "vitest";
import { assertNoSharedGlobals, checkSharedGlobals } from "./sharedStateGuard";

const GLOBAL_PROBE = "__defensegame_shared_state_guard_probe__";
const ENV_PROBE = "DEFENSEGAME_SHARED_STATE_GUARD_PROBE";

describe("shared state guard", () => {
  it("reports and removes globals and env keys added after the baseline", () => {
    (globalThis as Record<string, unknown>)[GLOBAL_PROBE] = true;
    process.env[ENV_PROBE] = "1";
    try {
      expect(() => assertNoSharedGlobals()).toThrow(
        new RegExp(`${GLOBAL_PROBE}.*process\\.env\\.${ENV_PROBE}`),
      );
      expect(GLOBAL_PROBE in globalThis).toBe(false);
      expect(process.env[ENV_PROBE]).toBeUndefined();
      expect(checkSharedGlobals()).toEqual([]);
    } finally {
      Reflect.deleteProperty(globalThis, GLOBAL_PROBE);
      delete process.env[ENV_PROBE];
    }
  });
});
