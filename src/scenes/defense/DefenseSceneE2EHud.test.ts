import { describe, expect, it } from "vitest";
import { fakeScene } from "../../test/fakeScene";
import {
  combatChromeLayout,
  defensePlayAreaLayout,
} from "../../ui/layout/screenLayout";
import { hudTextPosition } from "../../ui/hud/defenseHudLayout";
import { defenseSceneE2eHudLayoutProbe } from "./DefenseSceneE2EHud";
import type { DefenseSceneE2eDelegate } from "./DefenseSceneE2ETypes";

/** The probe must pass the scene's own safe area and minimap layout through. */
function hudScene(): DefenseSceneE2eDelegate {
  const minimapLayout = { x: 11, y: 12, w: 13, h: 14 };
  return {
    ...fakeScene({ width: 540, height: 1200 }),
    run: { safe: { top: 20, bottom: 10, left: 5, right: 5 } },
    minimapLayout,
  } as unknown as DefenseSceneE2eDelegate;
}

describe("defenseSceneE2eHudLayoutProbe", () => {
  it("returns the play area, chrome, HUD text and minimap layout", () => {
    const scene = hudScene();
    const probe = defenseSceneE2eHudLayoutProbe(scene);
    expect(probe.playArea).toEqual(
      defensePlayAreaLayout(scene, scene.run.safe),
    );
    expect(probe.chrome).toEqual(combatChromeLayout(scene, scene.run.safe));
    expect(probe.hudText).toEqual(hudTextPosition(scene.run.safe));
    expect(probe.minimap).toBe(scene.minimapLayout);
  });
});
