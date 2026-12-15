import { describe, expect, it } from "vitest";
import type { NightReport } from "../../gear/nightReportView";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { restoreFontLoading, stubFontLoading } from "../../test/fontLoading";
import { DgKit } from "../gearPanel/dgPanelKit";
import { reportHeader } from "./nightReportChrome";
import type { NightReportHeaderLayout } from "./nightReportLayout";

describe("night report header font ready", () => {
  it("re-fits the title once the title font loads", async () => {
    const { settle } = stubFontLoading();
    try {
      const scene = fakeScene();
      const root = (
        scene.add as unknown as {
          container: (...args: unknown[]) => unknown;
        }
      ).container(0, 0);
      const kit = new DgKit(asScene(scene), root as never);
      const L = {
        innerL: 16,
        innerW: 508,
        kickerY: 30,
        titleY: 50,
        subY: 80,
        seal: { x: 440, y: 20, w: 78, h: 24 },
      } as unknown as NightReportHeaderLayout;
      const report = {
        won: true,
        kicker: "Night 18",
        seal: { label: "Won" },
      } as unknown as NightReport;
      reportHeader(kit, L, report, "Night 18 defended!", "Dawn breaks.");
      for (const t of scene.made("text")) {
        (t as FakeGameObject).style = { update: () => undefined };
      }
      const title = scene
        .made("text")
        .find((t) => t.args[2] === "Night 18 defended!")!;
      const before = title.callsTo("setText").length;
      expect(await settle()).toBeGreaterThan(0);
      expect(title.callsTo("setText").length).toBeGreaterThan(before);
    } finally {
      await restoreFontLoading();
    }
  });
});
