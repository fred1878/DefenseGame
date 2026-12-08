/**
 * The maps page edits ordered art layers and previews the same plan the game
 * draws. These tests drive the controls the way a person does — open the page,
 * change a strip, add a layer, clear an optional key — and assert the preview
 * and dirty state.
 *
 * The editor boots once per file (its listeners live on `document`), so the
 * cases run in order against one boot.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const PUBLIC_DIR = path.join(process.cwd(), "tools/config-editor/public");
const readFile = (file: string) =>
  fs.readFileSync(path.join(PUBLIC_DIR, file), "utf8");

const BODY_MARKUP = (() => {
  const html = readFile("index.html");
  const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? "";
  return body.replace(/<script[\s\S]*?<\/script>/gi, "");
})();

function q<T extends Element = HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`the editor did not render ${selector}`);
  return el;
}

function boot(): void {
  document.body.innerHTML = BODY_MARKUP;
  for (const file of [
    "sample-data.js",
    "map-art-preview.js",
    "github.js",
    "validate.js",
    "app.js",
  ]) {
    new Function(readFile(file))();
  }
}

const artTiles = (role?: string) =>
  document.querySelectorAll(
    `.map-art-preview .map-art-tile${role ? `[data-role="${role}"]` : ""}`,
  );
const dirtyFlag = () => q("#dirtyFlag").textContent;

function typeInto(selector: string, next: string): void {
  const input = q<HTMLInputElement | HTMLSelectElement>(selector);
  input.value = next;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("Config Studio map art", () => {
  beforeAll(() => {
    // jsdom has no layout: the editor may call these, and a viewport probe
    // would flip the layout to mobile because jsdom reports width 0.
    Element.prototype.scrollIntoView = () => {};
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    boot();
  });

  afterAll(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("renders the shipped night-road floor, strip and both shoulders", () => {
    q<HTMLButtonElement>(
      '[data-act="page"][data-page="defense-maps"]',
    ).click();
    expect(artTiles("scatter")).toHaveLength(9 * 22);
    expect(artTiles("strip")).toHaveLength(2 * 22);
    expect(artTiles("edge")).toHaveLength(2 * 22);
    // The rut overlay plus the night road's two stone gutters.
    expect(
      document.querySelectorAll(".map-art-preview .map-art-overlay"),
    ).toHaveLength(3);
  });

  it("rebuilds the preview when a strip width changes", () => {
    typeInto('input[data-path="maps.0.art.layers.1.widthTiles"]', "5");
    // 5 wide x 22 rows: two shoulder columns and three surface columns.
    expect(artTiles("strip")).toHaveLength(3 * 22);
    expect(artTiles("edge")).toHaveLength(2 * 22);
  });

  it("adds a shoulder variant from a layer's art list", () => {
    const field = [...document.querySelectorAll(".art-field")].find((el) =>
      el.querySelector(
        'select[data-path^="maps.0.art.layers.1.edgeTextureKeys"]',
      ),
    );
    if (!field) throw new Error("no shoulder art list");
    const selectorsBefore = field.querySelectorAll("select").length;
    field
      .querySelector<HTMLButtonElement>('button[data-act="art-key-add"]')
      ?.click();
    const fieldAfter = [...document.querySelectorAll(".art-field")].find((el) =>
      el.querySelector(
        'select[data-path^="maps.0.art.layers.1.edgeTextureKeys"]',
      ),
    );
    expect(fieldAfter?.querySelectorAll("select")).toHaveLength(
      selectorsBefore + 1,
    );
    expect(dirtyFlag()).toContain("unsaved");
  });

  it("adds a new scatter layer and previews its tiles", () => {
    const before = artTiles("scatter").length;
    q<HTMLButtonElement>(
      '[data-act="art-layer-add"][data-kind="scatter"]',
    ).click();
    expect(artTiles("scatter")).toHaveLength(before + 9 * 22);
    expect(document.querySelectorAll(".art-layer")).toHaveLength(3);
  });

  it("clears the tracks overlay and gate by choosing none", () => {
    expect(
      document.querySelector(".map-art-preview .map-art-overlay"),
    ).not.toBeNull();
    typeInto('[data-art-layer-select="tracksTextureKey"]', "");
    expect(
      document.querySelector(
        '.map-art-preview .map-art-overlay[title="ground_night_road_tracks"]',
      ),
    ).toBeNull();
    expect(
      document.querySelectorAll(".map-art-preview .map-art-overlay"),
    ).toHaveLength(2);

    expect(
      document.querySelector('input[data-path="maps.0.art.gate.tilesWide"]'),
    ).not.toBeNull();
    typeInto('[data-art-gate="0"]', "");
    expect(
      document.querySelector('input[data-path="maps.0.art.gate.tilesWide"]'),
    ).toBeNull();
  });

  it("adds and edits an explicit place tile", () => {
    q<HTMLButtonElement>(
      '[data-act="art-layer-add"][data-kind="place"]',
    ).click();
    const place = [...document.querySelectorAll(".art-layer")].at(-1)!;
    place
      .querySelector<HTMLButtonElement>('button[data-act="art-tile-add"]')
      ?.click();
    // One default tile from the factory plus the one just added.
    expect(
      document.querySelectorAll(
        '.map-art-preview .map-art-tile[data-role="place"]',
      ),
    ).toHaveLength(2);
  });

  it("falls back to the shared floor when every layer is removed", () => {
    while (document.querySelector('[data-act="art-layer-del"]')) {
      q<HTMLButtonElement>('[data-act="art-layer-del"]').click();
    }
    expect(artTiles()).toHaveLength(0);
    expect(q(".map-art-board").getAttribute("style")).toContain(
      "tile_00.png",
    );

    q<HTMLButtonElement>(
      '[data-act="art-layer-add"][data-kind="strip"]',
    ).click();
    expect(artTiles("strip")).toHaveLength(4 * 22);
    expect(q(".map-art-board").getAttribute("style")).toContain(
      "tile_00.png",
    );
  });
});
