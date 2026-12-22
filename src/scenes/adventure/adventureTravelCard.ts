import type Phaser from "phaser";
import { GAME } from "../../config";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import { PALETTE, PALETTE_CSS } from "../../ui/theme/uiPalette";
import { createTouchButton } from "../../ui/touch/touchButton";

export type AdventureTravelCardInput = {
  caption: string;
  nextLocation: string;
  legLabel: string;
  onContinue: () => void;
};

/** Full-screen travel interstitial shown between two map legs of a route. */
export function showAdventureTravelCard(
  scene: Phaser.Scene,
  input: AdventureTravelCardInput,
): void {
  const cx = GAME.width / 2;
  scene.add
    .rectangle(cx, GAME.height / 2, GAME.width, GAME.height, PALETTE.zinc950, 1)
    .setDepth(500)
    .setInteractive();
  const card = scene.add.graphics().setDepth(501);
  card.fillStyle(0x14231b, 1).fillRoundedRect(40, 320, 460, 480, 24);
  card
    .lineStyle(2, PALETTE.green700, 1)
    .strokeRoundedRect(40, 320, 460, 480, 24);
  scene.add
    .text(
      cx,
      382,
      "TRAVEL",
      uiTextStyle(scene, {
        fontSize: "15px",
        color: PALETTE_CSS.green400,
        align: "center",
      }),
    )
    .setOrigin(0.5)
    .setDepth(502);
  scene.add
    .text(
      cx,
      458,
      input.caption,
      uiTextStyle(scene, {
        fontSize: "24px",
        color: PALETTE_CSS.amber200,
        align: "center",
        wordWrap: { width: 380 },
      }),
    )
    .setOrigin(0.5)
    .setDepth(502);
  scene.add
    .text(
      cx,
      560,
      `Next: ${input.nextLocation}`,
      uiTextStyle(scene, {
        fontSize: "17px",
        color: PALETTE_CSS.zinc100,
        align: "center",
      }),
    )
    .setOrigin(0.5)
    .setDepth(502);
  scene.add
    .text(
      cx,
      598,
      input.legLabel,
      uiTextStyle(scene, {
        fontSize: "14px",
        color: PALETTE_CSS.zinc400,
        align: "center",
      }),
    )
    .setOrigin(0.5)
    .setDepth(502);
  const button = createTouchButton(
    scene,
    cx,
    700,
    "Continue",
    input.onContinue,
    {
      width: 220,
      height: 56,
      depth: 510,
      fontSize: "18px",
      fillColor: PALETTE.zinc700,
      strokeColor: PALETTE.zinc400,
    },
  );
  button.container.setData("testid", "adventure-travel-continue");
}
