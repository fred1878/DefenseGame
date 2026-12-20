import { describe, expect, it } from "vitest";
import { NightTelemetry } from "./nightTelemetry";

describe("nightTelemetry branch closure", () => {
  it("ignores non-positive dealt damage", () => {
    const telemetry = new NightTelemetry();
    telemetry.recordDealt({} as never, 0);
    telemetry.recordDealt({} as never, -3);
    expect(telemetry.snapshot().dealt).toEqual({});
  });

  it("counts rescues and retargets when the optional counters are absent", () => {
    const telemetry = new NightTelemetry();
    const box = telemetry as unknown as {
      allies: {
        rescues?: number | undefined;
        retargets?: number | undefined;
      };
    };
    box.allies.rescues = undefined;
    box.allies.retargets = undefined;

    telemetry.recordBodyRescue();
    telemetry.recordWraithRetarget();

    expect(telemetry.snapshot().allies?.rescues).toBe(1);
    expect(telemetry.snapshot().allies?.retargets).toBe(1);
  });

  it("ignores non-positive structure damage", () => {
    const telemetry = new NightTelemetry();
    telemetry.recordStructureTaken("wall", 0);
    telemetry.recordStructureTaken("wall", -1);
    expect(telemetry.snapshot().structures).toEqual({});
  });

  it("clamps a non-finite moment clock to zero", () => {
    const telemetry = new NightTelemetry();
    telemetry.recordWall(10, 100, Number.NaN);
    expect(telemetry.snapshot().moments?.[0]?.atMs).toBe(0);
  });
});
