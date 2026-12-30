import "../test/scene/installLoaderHttpRetry";
import { afterAll, describe, expect, it } from "vitest";
import { bootHeadlessGame } from "../test/scene/phaserHarness";
import { startPublicServer } from "../test/scene/staticServer";
import { BootScene } from "./BootScene";
import { TownScene } from "./TownScene";
import { vi } from "vitest";

/**
 * Boot must retry a transient 503 on shipped JSON instead of the fatal panel.
 */
describe("Boot survives a transient JSON 503", { timeout: 60_000 }, () => {
  let server: Awaited<ReturnType<typeof startPublicServer>> | undefined;
  let destroy: (() => void) | undefined;

  afterAll(async () => {
    destroy?.();
    await server?.close();
  });

  it("hands off to Town after one 503 on gameplay.json", async () => {
    server = await startPublicServer();
    server.failTransient(/\/data\/gameplay\.json$/, 503, 1);
    vi.stubEnv("BASE_URL", server.url);
    const h = await bootHeadlessGame({ scene: [BootScene, TownScene] });
    destroy = () => h.destroy();
    await h.stepUntil(() => h.game.scene.isActive("Town"), {
      maxFrames: 1800,
      timeoutMs: 45_000,
    });
    expect(
      server.requests.filter((p) => p.endsWith("data/gameplay.json")).length,
    ).toBeGreaterThan(1);
    vi.unstubAllEnvs();
  });
});
