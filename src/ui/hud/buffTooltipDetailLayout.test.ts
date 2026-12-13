import { describe, expect, it } from "vitest";
import { fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { layoutBuffTooltipDetail } from "./buffTooltipDetailLayout";

describe("layoutBuffTooltipDetail", () => {
  it("lays out value-coloured runs and returns height", () => {
    const scene = fakeScene();
    const style = { fontSize: "8px", color: "#ccc" };
    const makeText = () =>
      scene.add.text(0, 0, "", style) as unknown as FakeGameObject & {
        width: number;
        height: number;
        text: string;
      };
    const texts = [makeText(), makeText(), makeText()];
    for (const t of texts) {
      t.width = 40;
      t.height = 10;
    }
    const h = layoutBuffTooltipDetail(
      texts,
      [{ text: "Slow " }, { text: "30%", value: true }, { text: " move." }],
      0,
      0,
      200,
      "#ccc",
      "#gold",
      2,
    );
    expect(h).toBeGreaterThan(0);
    expect(texts[0]!.visible).toBe(true);
    expect(texts[1]!.last("setColor")).toEqual(["#gold"]);
  });
});
