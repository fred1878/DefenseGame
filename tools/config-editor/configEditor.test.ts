/**
 * Config Studio is a plain browser bundle (`public/*.js`, no module exports) and
 * nothing tested it, so its write path regressed twice unseen: a stepper button
 * that wrote through a different function than typing, and a field that kept its
 * "changed" dot after the value was stepped back to the file.
 *
 * These tests boot the shipped markup and scripts in jsdom and drive that path
 * through the DOM as a person does — typing into a box, clicking the `+`/`−`
 * buttons, adding and deleting rows, hitting Revert — and assert the dirty
 * bookkeeping: `#dirtyFlag`, the save button, the per-field dot
 * (`.field.changed`) and the nav dot (`.nav-item.dirty`).
 *
 * The run happens in the `config-editor` vitest project (jsdom); the snapshot in
 * `sample-data.js` means no network is involved.
 *
 * The editor boots once for the file: its click handler is attached to the
 * document, which no test can detach, so a second boot would answer every click.
 * Each test therefore starts from the snapshot again by pressing Revert.
 */
import fs from "node:fs";
import path from "node:path";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const PUBLIC_DIR = path.join(process.cwd(), "tools/config-editor/public");
const readFile = (file: string) =>
  fs.readFileSync(path.join(PUBLIC_DIR, file), "utf8");

/** index.html's markup, minus the script tags this file evaluates itself. */
const BODY_MARKUP = (() => {
  const html = readFile("index.html");
  const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? "";
  return body.replace(/<script[\s\S]*?<\/script>/gi, "");
})();

/** The editor picks its mobile layout below 900px of app width. */
const DESKTOP_WIDTH = 1280;
const MOBILE_WIDTH = 390;

/** Everything after the snapshot index.html loads, in load order. */
const SCRIPTS = ["github.js", "validate.js", "app.js"];

/** Read one dotted path out of a parsed config file. */
function at(doc: unknown, configPath: string): unknown {
  return configPath
    .split(".")
    .reduce<unknown>(
      (node, seg) => (node as Record<string, unknown> | null)?.[seg],
      doc,
    );
}

function q<T extends Element = HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`the editor did not render ${selector}`);
  return el;
}

function boot(): void {
  document.body.innerHTML = BODY_MARKUP;
  new Function(readFile("sample-data.js"))();
  // The editor can create a per-family flash duration the file does not have
  // yet (the default is shown until the first save writes it), so start from a
  // snapshot without them and let the tests exercise that path.
  const snapshot = (
    window as unknown as {
      CONFIG_MOCK: {
        data: {
          "hit-flash": { families: Record<string, { durationMs?: number }> };
        };
      };
    }
  ).CONFIG_MOCK;
  for (const family of Object.values(snapshot.data["hit-flash"].families)) {
    delete family.durationMs;
  }
  for (const file of SCRIPTS) new Function(readFile(file))();
}

/** The `.field` row that owns one dotted config path. */
function fieldOf(configPath: string): HTMLElement {
  const field = q<HTMLInputElement>(
    `input[data-path="${configPath}"]`,
  ).closest(".field");
  if (!field) throw new Error(`no field row for ${configPath}`);
  return field as HTMLElement;
}

const valueOf = (configPath: string) =>
  q<HTMLInputElement>(`input[data-path="${configPath}"]`).value;

/** A person typing into a box: the editor listens for `input`, not `change`. */
function typeInto(configPath: string, next: string): void {
  const input = q<HTMLInputElement>(`input[data-path="${configPath}"]`);
  input.value = next;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function clickStepper(configPath: string, direction: 1 | -1): void {
  const button = fieldOf(configPath).querySelector<HTMLButtonElement>(
    `button[data-delta="${direction}"]`,
  );
  if (!button) throw new Error(`no stepper button on ${configPath}`);
  button.click();
}

const dirtyFlag = () => q("#dirtyFlag").textContent;
const saveButton = () => q<HTMLButtonElement>("#saveBtn");
const markedFields = () => [...document.querySelectorAll(".field.changed")];
const dirtyPages = () =>
  [...document.querySelectorAll(".nav-item.dirty")].map((el) =>
    el.getAttribute("data-page"),
  );

/** The live document as the JSON drawer shows it, parsed. */
function readDoc(): unknown {
  q("[data-act='json']").click();
  const text = q("#jsonBody").textContent ?? "null";
  q("[data-act='json-close']").click();
  return JSON.parse(text);
}

/**
 * jsdom has no layout, so it drops scroll offsets the moment they are set. Keep
 * them in a map instead, so the editor's offset handling can be observed the
 * way a browser shows it (a rebuilt node otherwise reports 0).
 */
const scrollBoxes = new WeakMap<Element, { top: number; left: number }>();

function stubScrollOffsets(): void {
  for (const axis of ["scrollTop", "scrollLeft"] as const) {
    Object.defineProperty(Element.prototype, axis, {
      configurable: true,
      get(this: Element) {
        const box = scrollBoxes.get(this);
        return (axis === "scrollTop" ? box?.top : box?.left) ?? 0;
      },
      set(this: Element, value: number) {
        const box = scrollBoxes.get(this) ?? { top: 0, left: 0 };
        if (axis === "scrollTop") box.top = value;
        else box.left = value;
        scrollBoxes.set(this, box);
      },
    });
  }
}

/**
 * jsdom reports every element as 0×0, and the editor chooses its mobile layout
 * from `#app`'s client width, so stand in for a real frame before asking for
 * either layout.
 */
function useViewport(width: number): void {
  Object.defineProperty(q("#app"), "clientWidth", {
    value: width,
    configurable: true,
  });
}

/** Open the detail pane of one enemy, the way a person picks a row. */
function selectEnemy(id: string): string {
  q(`[data-act='enemy'][data-id="${id}"]`).click();
  return id;
}

/** The first enemy the editor lists, read from its own markup. */
function firstEnemyId(): string {
  const id = q("[data-act='enemy']").dataset.id;
  if (!id) throw new Error("the enemy list rendered a row without an id");
  return id;
}

beforeAll(() => {
  // jsdom has no layout, so scrolling is a no-op the editor may still call.
  Element.prototype.scrollIntoView = () => {};
  stubScrollOffsets();
  // Boot-time timers (draft saves, viewport probes) must not fire mid-test, and
  // a viewport probe would flip the layout to mobile: jsdom reports width 0.
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("confirm", () => true);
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

beforeEach(() => {
  const drawer = q("#jsonDrawer");
  if (drawer.classList.contains("on")) q("[data-act='json-close']").click();
  localStorage.clear();
  useViewport(DESKTOP_WIDTH);
  q("[data-act='device'][data-device='desktop']").click();
  q("[data-page='enemies']").click();
  q<HTMLButtonElement>("[data-act='revert']").click();
  // Every test starts from the file as it was loaded.
  expect(dirtyFlag()).toBe("all changes saved");
});

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Config Studio write path", () => {
  it("marks the field, the page and the save count when a value is typed", () => {
    const id = selectEnemy(firstEnemyId());

    typeInto(`${id}.hp`, "777");

    expect(valueOf(`${id}.hp`)).toBe("777");
    expect(fieldOf(`${id}.hp`).classList.contains("changed")).toBe(true);
    expect(dirtyFlag()).toBe("1 unsaved");
    expect(saveButton().textContent).toContain("Save changes 1");
    expect(saveButton().disabled).toBe(false);
    expect(dirtyPages()).toEqual(["enemies"]);
  });

  it("adds and removes onHitPlayer debuff rows", () => {
    selectEnemy("bruiser");
    const arrayPath = "bruiser.combat.melee.onHitPlayer";
    const before = (
      at(readDoc() as Record<string, unknown>, "bruiser.combat.melee") as {
        onHitPlayer?: unknown[];
      }
    ).onHitPlayer?.length;
    if (before === undefined) throw new Error("expected bruiser melee onHitPlayer in snapshot");

    q(`button[data-act='debuff-add'][data-debuff-array-path="${arrayPath}"]`).click();
    const docAfterAdd = readDoc() as {
      bruiser: { combat: { melee: { onHitPlayer: unknown[] } } };
    };
    expect(docAfterAdd.bruiser.combat.melee.onHitPlayer).toHaveLength(before + 1);

    q(
      `button[data-act='debuff-del'][data-debuff-array-path="${arrayPath}"][data-debuff-index="${before}"]`,
    ).click();
    const docAfterDel = readDoc() as {
      bruiser: { combat: { melee: { onHitPlayer?: unknown[] } } };
    };
    expect(docAfterDel.bruiser.combat.melee.onHitPlayer?.length ?? 0).toBe(before);
    expect(dirtyFlag()).toBe("all changes saved");
  });

  it("reshapes an onHitPlayer row when debuff kind changes", () => {
    selectEnemy("bruiser");
    const select = q<HTMLSelectElement>(
      'select[data-debuff-kind][data-debuff-array-path="bruiser.combat.melee.onHitPlayer"]',
    );
    select.value = "chilled";
    select.dispatchEvent(new Event("change", { bubbles: true }));

    expect(
      document.querySelector(
        'input[data-path="bruiser.combat.melee.onHitPlayer.0.healReceivedPct"]',
      ),
    ).toBeNull();
    expect(valueOf("bruiser.combat.melee.onHitPlayer.0.slowPct")).toBe("25");

    const doc = readDoc() as {
      bruiser: { combat: { melee: { onHitPlayer: Record<string, unknown>[] } } };
    };
    expect(doc.bruiser.combat.melee.onHitPlayer[0]).toEqual({
      kind: "chilled",
      ms: 6000,
      slowPct: 25,
    });
    expect(q("#schemaPill").textContent).toContain("schema ok");
  });

  it("writes through the stepper buttons like typing", () => {
    const id = selectEnemy(firstEnemyId());
    const before = Number(valueOf(`${id}.hp`));

    clickStepper(`${id}.hp`, 1);

    expect(valueOf(`${id}.hp`)).toBe(String(before + 1));
    expect(fieldOf(`${id}.hp`).classList.contains("changed")).toBe(true);
    expect(dirtyFlag()).toBe("1 unsaved");

    // The document, not just the box: the JSON drawer is the page's live file.
    q("[data-act='json']").click();
    const doc = JSON.parse(q("#jsonBody").textContent ?? "null");
    expect(doc[id].hp).toBe(before + 1);
  });

  it("clears the edit when a stepper steps the value back to the file", () => {
    const id = selectEnemy(firstEnemyId());
    const before = valueOf(`${id}.hp`);

    clickStepper(`${id}.hp`, 1);
    expect(dirtyFlag()).toBe("1 unsaved");

    clickStepper(`${id}.hp`, -1);

    expect(valueOf(`${id}.hp`)).toBe(before);
    expect(dirtyFlag()).toBe("all changes saved");
    expect(saveButton().textContent).toBe("Saved");
    expect(saveButton().disabled).toBe(true);
    expect(markedFields()).toHaveLength(0);
    expect(dirtyPages()).toEqual([]);
  });

  it("clears the edit when the loaded value is typed back", () => {
    const id = selectEnemy(firstEnemyId());
    const before = valueOf(`${id}.damage`);

    typeInto(`${id}.damage`, "9");
    expect(dirtyFlag()).toBe("1 unsaved");

    typeInto(`${id}.damage`, before);

    expect(dirtyFlag()).toBe("all changes saved");
    expect(fieldOf(`${id}.damage`).classList.contains("changed")).toBe(false);
    expect(dirtyPages()).toEqual([]);
  });

  it("keeps a second field's edit when the first settles back", () => {
    const id = selectEnemy(firstEnemyId());

    clickStepper(`${id}.hp`, 1);
    typeInto(`${id}.damage`, "9");
    expect(dirtyFlag()).toBe("2 unsaved");

    clickStepper(`${id}.hp`, -1);

    expect(dirtyFlag()).toBe("1 unsaved");
    expect(fieldOf(`${id}.hp`).classList.contains("changed")).toBe(false);
    expect(fieldOf(`${id}.damage`).classList.contains("changed")).toBe(true);
    expect(dirtyPages()).toEqual(["enemies"]);
  });

  it("counts an added row and keeps it while a field edit settles", () => {
    const id = firstEnemyId();

    q("[data-act='add']").click();
    expect(dirtyFlag()).toBe("1 unsaved");

    selectEnemy(id);
    const before = valueOf(`${id}.damage`);
    typeInto(`${id}.damage`, "9");
    expect(dirtyFlag()).toBe("2 unsaved");

    typeInto(`${id}.damage`, before);

    // The new row is still there, so one change remains.
    expect(dirtyFlag()).toBe("1 unsaved");
    expect(dirtyPages()).toEqual(["enemies"]);
  });

  it("creates a per-family value the file does not have, from the stepper", () => {
    q("[data-page='hit-flash']").click();
    const configPath = q<HTMLInputElement>("#page input[data-path^='families.']").dataset
      .path;
    if (!configPath) throw new Error("the hit flash page has no family duration");
    const before = Number(valueOf(configPath));

    clickStepper(configPath, 1);

    expect(valueOf(configPath)).toBe(String(before + 1));
    expect(dirtyFlag()).toBe("1 unsaved");
    q("[data-act='json']").click();
    const doc = JSON.parse(q("#jsonBody").textContent ?? "null");
    expect(at(doc, configPath)).toBe(before + 1);
  });

  it("counts a deleted row and Revert puts the file back", () => {
    const rows = [...document.querySelectorAll("[data-act='enemy']")];
    const victim = rows[1]?.getAttribute("data-id");
    if (!victim) throw new Error("expected at least two enemy rows");

    selectEnemy(victim);
    q("[data-act='enemy-del']").click();

    expect(dirtyFlag()).toBe("1 unsaved");
    expect(
      document.querySelector(`[data-act='enemy'][data-id="${victim}"]`),
    ).toBeNull();

    q("[data-act='revert']").click();

    expect(dirtyFlag()).toBe("all changes saved");
    expect(
      document.querySelector(`[data-act='enemy'][data-id="${victim}"]`),
    ).not.toBeNull();
  });
});

describe("Config Studio mobile layout", () => {
  it("writes and settles through the list and the detail view", () => {
    useViewport(MOBILE_WIDTH);
    q("[data-act='device'][data-device='mobile']").click();

    expect(q("#app").classList.contains("mobile")).toBe(true);
    // The list is the page: tapping a row is what opens the editor.
    expect(document.querySelectorAll("#page .field")).toHaveLength(0);

    const id = firstEnemyId();
    q(`[data-act='enemy'][data-id="${id}"]`).click();
    expect(document.querySelector("#page .back-bar")).not.toBeNull();

    const before = valueOf(`${id}.hp`);
    clickStepper(`${id}.hp`, 1);
    expect(valueOf(`${id}.hp`)).toBe(String(Number(before) + 1));
    expect(dirtyFlag()).toBe("1 unsaved");
    expect(fieldOf(`${id}.hp`).classList.contains("changed")).toBe(true);

    clickStepper(`${id}.hp`, -1);
    expect(valueOf(`${id}.hp`)).toBe(before);
    expect(dirtyFlag()).toBe("all changes saved");
    expect(dirtyPages()).toEqual([]);

    q("[data-act='back']").click();
    expect(document.querySelector("#page .back-bar")).toBeNull();
    expect(document.querySelectorAll("[data-act='enemy']").length).toBeGreaterThan(1);
  });
});

describe("Config Studio items editor", () => {
  it("writes a base's price in the table and settles back", () => {
    q("[data-page='items']").click();
    const cell = q<HTMLInputElement>("input[data-path$='.price']");
    const configPath = cell.dataset.path ?? "";
    const before = cell.value;
    if (!configPath) throw new Error("the bases table has no price column");

    typeInto(configPath, String(Number(before) + 5));

    expect(dirtyFlag()).toBe("1 unsaved");
    expect(dirtyPages()).toEqual(["items"]);

    // The write reached items.json, not just the table cell.
    q("[data-act='json']").click();
    const doc = JSON.parse(q("#jsonBody").textContent ?? "null");
    expect(at(doc, configPath)).toBe(Number(before) + 5);
    q("[data-act='json-close']").click();

    typeInto(configPath, before);
    expect(dirtyFlag()).toBe("all changes saved");
    expect(dirtyPages()).toEqual([]);
  });

  it("keeps a base's edit across the item tabs", () => {
    q("[data-page='items']").click();
    const cell = q<HTMLInputElement>("input[data-path$='.price']");
    const configPath = cell.dataset.path ?? "";
    const before = cell.value;
    if (!configPath) throw new Error("the bases table has no price column");

    typeInto(configPath, String(Number(before) + 1));
    q("[data-act='item-tab'][data-tab='affixes']").click();
    q("[data-act='item-tab'][data-tab='bases']").click();

    expect(valueOf(configPath)).toBe(String(Number(before) + 1));
    expect(dirtyFlag()).toBe("1 unsaved");
  });
});

describe("Config Studio affix bands", () => {
  /** Open Items → Affixes and select one affix's inspector. */
  function selectAffix(id: string): void {
    q("[data-page='items']").click();
    q("[data-act='item-tab'][data-tab='affixes']").click();
    q(`[data-act='affix'][data-id="${id}"]`).click();
  }

  it("authors a fractional band end on a value param", () => {
    selectAffix("of_haste_gen2");
    const base = "affixes.of_haste_gen2.effect.ramp.perStack";

    typeInto(`${base}.min`, "2.5");
    typeInto(`${base}.max`, "3.5");

    expect(valueOf(`${base}.min`)).toBe("2.5");
    expect(valueOf(`${base}.max`)).toBe("3.5");
    expect(fieldOf(`${base}.min`).classList.contains("changed")).toBe(true);
    expect(dirtyFlag()).toBe("2 unsaved");
    expect(dirtyPages()).toEqual(["items"]);

    const doc = readDoc();
    expect(at(doc, base)).toEqual({ min: 2.5, max: 3.5 });
    // A value param may carry fractional ends: boot accepts it, so no issue.
    expect(q("#schemaPill").textContent).toContain("schema ok");
  });

  it("marks a fractional end on a count param invalid", () => {
    selectAffix("of_haste_gen2");
    const path = "affixes.of_haste_gen2.effect.ramp.maxStacks.max";

    typeInto(path, "6.5");

    expect(q(`input[data-path="${path}"]`).getAttribute("aria-invalid")).toBe("true");
    expect(q("#schemaPill").textContent).toContain("issue");
    expect(
      q("#schemaPill").getAttribute("title") ?? "",
    ).toContain("must be a whole number");
  });

  it("keeps a base's price box focused instead of selecting that row", () => {
    q("[data-page='items']").click();
    q("[data-act='item-tab'][data-tab='bases']").click();
    const selected = q("[data-act='item'].on").dataset.id ?? "";
    const priceBoxes = [...document.querySelectorAll<HTMLInputElement>(
      'input[data-path^="bases."][data-path$=".price"]',
    )];
    const other = priceBoxes.find(
      (el) => el.dataset.path !== `bases.${selected}.price`,
    );
    if (!other) throw new Error("the bases table needs a second price box");

    other.focus();
    other.click();

    // The row behind the box keeps its selection, so the box keeps its caret.
    expect(other.isConnected).toBe(true);
    expect(document.activeElement).toBe(other);
    expect(
      q(`[data-act='item'][data-id="${selected}"]`).classList.contains("on"),
    ).toBe(true);
  });

  it("keeps a weight edit in the table instead of selecting that row", () => {
    selectAffix("sturdy");
    const weight = q<HTMLInputElement>(
      'input[data-path="affixes.of_haste_gen2.weight"]',
    );

    weight.focus();
    weight.click();

    // Clicking into the box leaves sturdy selected, so the box keeps its caret
    // instead of being re-rendered out from under it.
    expect(q('input[data-path="affixes.sturdy.tiers.0.min"]')).toBeTruthy();
    expect(weight.isConnected).toBe(true);
    expect(document.activeElement).toBe(weight);
  });

  it("does not repeat a unit the param label already ends with", () => {
    selectAffix("of_haste_gen2");
    const field = q(
      'input[data-path="affixes.of_haste_gen2.effect.ramp.decayMs.min"]',
    ).closest(".field");

    // Without the guard this reads "Decay msms": the label spells the unit and
    // the chip adds it again.
    expect(field?.querySelector(".field-label")?.textContent).toBe("Decay ms");
  });

  it("edits a tier's range and item level in place", () => {
    selectAffix("sturdy");

    typeInto("affixes.sturdy.tiers.0.max", "4.5");
    typeInto("affixes.sturdy.tiers.1.minItemLevel", "5");

    const doc = readDoc();
    expect(at(doc, "affixes.sturdy.tiers.0.max")).toBe(4.5);
    expect(at(doc, "affixes.sturdy.tiers.1.minItemLevel")).toBe(5);
    expect(dirtyFlag()).toBe("2 unsaved");
  });

  it("grows a plain param into a fractional band and collapses it again", () => {
    selectAffix("of_embers");
    const base = "affixes.of_embers.effect.chancePct";

    q(`[data-act='param-band'][data-path="${base}"]`).click();
    expect(at(readDoc(), base)).toEqual({ min: 25, max: 25 });

    typeInto(`${base}.max`, "27.5");
    expect(at(readDoc(), base)).toEqual({ min: 25, max: 27.5 });
    expect(q("#schemaPill").textContent).toContain("schema ok");

    q(`[data-act='param-fixed'][data-path="${base}"]`).click();
    // Back to the authored 25, so the tab has nothing to commit again.
    expect(at(readDoc(), base)).toBe(25);
    expect(dirtyFlag()).toBe("all changes saved");
  });

  it("edits a plain-number param through the stepper", () => {
    selectAffix("of_embers");
    const path = "affixes.of_embers.effect.chancePct";
    const before = Number(valueOf(path));

    clickStepper(path, 1);

    // A value param steps by 0.1, so it can land on a fractional percent.
    expect(Number(valueOf(path))).toBeCloseTo(before + 0.1, 5);
    expect(at(readDoc(), path)).toBeCloseTo(before + 0.1, 5);
  });
});

describe("Config Studio night selector", () => {
  it("keeps the list where it was when a night is picked", () => {
    q("[data-page='waves']").click();
    const list = q(".night-list");
    list.scrollTop = 120;
    list.scrollLeft = 40;
    const nights = [...document.querySelectorAll("[data-act='night']")];
    const target = nights[nights.length - 1]?.getAttribute("data-id");
    if (!target) throw new Error("the waves page has no nights");

    q(`[data-act='night'][data-id="${target}"]`).click();

    expect(q("[data-act='night'].on").getAttribute("data-id")).toBe(target);
    // Picking a night rebuilds the page; the selector must not jump to the top.
    expect(q(".night-list").scrollTop).toBe(120);
    expect(q(".night-list").scrollLeft).toBe(40);
  });
});

describe("Config Studio night challenge", () => {
  it("shows the night's total challenge rating, and follows its groups", () => {
    q("[data-page='waves']").click();
    const night = q("[data-act='night'].on").getAttribute("data-id") ?? "";
    const data = (
      window as unknown as {
        CONFIG_MOCK: {
          data: {
            waves: Record<
              string,
              { groups?: { enemyId: string; count?: number }[] }
            >;
            enemies: Record<string, { challengeRating?: number }>;
          };
        };
      }
    ).CONFIG_MOCK.data;
    const groups = data.waves[night]?.groups ?? [];
    const first = groups[0];
    if (!first) throw new Error(`night ${night} has no groups`);
    const crOf = (enemyId: string) =>
      data.enemies[enemyId]?.challengeRating ?? 0;
    // The panel's own total: every body the night spawns at its enemy's rating.
    const total = groups.reduce(
      (sum, g) => sum + (g.count ?? 0) * crOf(g.enemyId),
      0,
    );
    const shown = () => q("#page .card-head .chip").textContent;

    expect(shown()).toBe(`CR ${total}`);

    // A count belongs to that total, which refreshes on `change` like Bodies.
    const countPath = `${night}.groups.0.count`;
    typeInto(countPath, String((first.count ?? 0) + 1));
    q<HTMLInputElement>(
      `input[data-path="${countPath}"]`,
    ).dispatchEvent(new Event("change", { bubbles: true }));

    expect(shown()).toBe(`CR ${total + crOf(first.enemyId)}`);
  });
});

describe("Config Studio shop levels", () => {
  it("adds a shop level with its building cost rung, and Revert undoes both", () => {
    q("[data-page='shops']").click();
    const add = q<HTMLButtonElement>("[data-act='shop-level-add']");
    const shopId = add.dataset.id ?? "";
    const rowsBefore = document.querySelectorAll(".level-row").length;
    if (!shopId) throw new Error("the shop level button has no shop id");

    add.click();

    expect(document.querySelectorAll(".level-row")).toHaveLength(rowsBefore + 1);
    // The level lives in shops.json and its cost in buildings.json.
    expect(dirtyFlag()).toBe("2 unsaved");
    expect([...dirtyPages()].sort()).toEqual(["buildings", "shops"]);

    q("[data-page='buildings']").click();
    expect(
      document.querySelector(
        `input[data-path="${shopId}.costByLevel.${rowsBefore}"]`,
      ),
    ).not.toBeNull();

    q("[data-act='revert']").click();
    expect(dirtyFlag()).toBe("all changes saved");

    q("[data-page='shops']").click();
    expect(document.querySelectorAll(".level-row")).toHaveLength(rowsBefore);
  });

  it("settles a shop level field back to the file", () => {
    q("[data-page='shops']").click();
    const cell = q<HTMLInputElement>("#page .level-row input[data-path]");
    const configPath = cell.dataset.path ?? "";
    const before = cell.value;
    if (!configPath) throw new Error("the shop level has no editable field");

    typeInto(configPath, String(Number(before) + 1));
    expect(dirtyFlag()).toBe("1 unsaved");
    expect(fieldOf(configPath).classList.contains("changed")).toBe(true);

    typeInto(configPath, before);
    expect(dirtyFlag()).toBe("all changes saved");
    expect(dirtyPages()).toEqual([]);
  });
});

/** Snapshot shape the node panel reads: a node's own keys and its tree's list. */
type SnapshotNode = {
  id: string;
  maxRank: number;
  group?: string;
  attunement?: number;
  description?: string;
  requires?: { node: string }[];
  perRank?: { modifiers?: unknown[]; abilities?: unknown[]; procs?: unknown[] };
};
type SnapshotTree = {
  id: string;
  nodes: SnapshotNode[];
  attunement: { modifiers?: unknown[]; procs?: unknown[] }[];
};
type SnapshotData = {
  talents: { config: { rowGates: number[] }; trees: SnapshotTree[] };
};
const snapshotTalents = () =>
  (window as unknown as { CONFIG_MOCK: { data: SnapshotData } }).CONFIG_MOCK.data
    .talents;

/**
 * Open Talents and pick the first node whose file entry has a prerequisite, so
 * the test follows the snapshot instead of hard-coding a node id.
 */
function openNodeWithRequires(): {
  select: HTMLSelectElement;
  configPath: string;
} {
  q("[data-page='talents']").click();
  const ids = [...document.querySelectorAll<HTMLButtonElement>("[data-act='node']")]
    .map((button) => button.dataset.id)
    .filter((id): id is string => Boolean(id));
  if (!ids.length) throw new Error("the talents page rendered no nodes");
  for (const id of ids) {
    q<HTMLButtonElement>(`[data-act='node'][data-id="${id}"]`).click();
    const select = document.querySelector<HTMLSelectElement>(
      "#page .talent-inspector select[data-path$='.requires.0.node']",
    );
    if (select?.dataset.path) return { select, configPath: select.dataset.path };
  }
  throw new Error("no talent node in the snapshot has a prerequisite");
}

/**
 * The node panel edits the keys a node actually carries. The description is a
 * textarea and a prerequisite's parent is a select, so both write through code
 * the input/stepper tests above never touch.
 */
describe("Config Studio talent node panel", () => {
  it("writes a node's description from the textarea and settles back", () => {
    q("[data-page='talents']").click();
    const area = q<HTMLTextAreaElement>(
      "#page .talent-inspector textarea[data-path$='.description']",
    );
    const configPath = area.dataset.path ?? "";
    if (!configPath) throw new Error("the node panel has no description field");
    const before = area.value;

    area.value = "Move and swing much faster.";
    area.dispatchEvent(new Event("input", { bubbles: true }));

    expect(dirtyFlag()).toBe("1 unsaved");
    // The document, not just the box: the JSON drawer is the page's live file.
    q("[data-act='json']").click();
    const doc = JSON.parse(q("#jsonBody").textContent ?? "null");
    expect(at(doc, configPath)).toBe("Move and swing much faster.");
    q("[data-act='json-close']").click();

    const again = q<HTMLTextAreaElement>(
      `#page .talent-inspector textarea[data-path="${configPath}"]`,
    );
    again.value = before;
    again.dispatchEvent(new Event("input", { bubbles: true }));

    expect(dirtyFlag()).toBe("all changes saved");
  });

  it("writes a prerequisite's parent and rank, without offering the node itself", () => {
    const { select, configPath } = openNodeWithRequires();
    const segments = configPath.split(".");
    const tree = snapshotTalents().trees[Number(segments[1])];
    const node = tree?.nodes[Number(segments[3])];
    if (!tree || !node) throw new Error(`the panel edited no node at ${configPath}`);
    const before = select.value;

    // A node cannot be its own parent, so it is not on the list; every other
    // node in the tree is.
    const options = [...select.options].map((option) => option.value);
    expect(options).not.toContain(node.id);
    expect(options).toHaveLength(tree.nodes.length - 1);

    const next = options.find((option) => option !== before);
    if (!next) throw new Error("the tree offers no other parent node");
    select.value = next;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));

    expect(dirtyFlag()).toBe("1 unsaved");
    q("[data-act='json']").click();
    const doc = JSON.parse(q("#jsonBody").textContent ?? "null");
    expect(at(doc, configPath)).toBe(next);
    q("[data-act='json-close']").click();
    // The page rebuilt on `change`; the panel must still show the picked parent.
    expect(
      q<HTMLSelectElement>(
        "#page .talent-inspector select[data-path$='.requires.0.node']",
      ).value,
    ).toBe(next);

    // The rank beside it is a stepper on the same `requires` entry.
    const rankPath = configPath.replace(/\.node$/, ".minRank");
    const rankBefore = Number(
      q<HTMLInputElement>(`#page .talent-inspector input[data-path="${rankPath}"]`)
        .value,
    );
    clickStepper(rankPath, 1);

    expect(
      q<HTMLInputElement>(`#page .talent-inspector input[data-path="${rankPath}"]`)
        .value,
    ).toBe(String(rankBefore + 1));
    expect(dirtyFlag()).toBe("2 unsaved");
  });

  it("shows no prerequisite editor for a node the file gives none", () => {
    q("[data-page='talents']").click();
    const tree = snapshotTalents().trees[0];
    const alone = tree?.nodes.find((entry) => !entry.requires?.length);
    if (!alone) throw new Error("every node in the first tree has a prerequisite");

    q<HTMLButtonElement>(`[data-act='node'][data-id="${alone.id}"]`).click();

    expect(
      document.querySelector(
        "#page .talent-inspector select[data-path$='.requires.0.node']",
      ),
    ).toBeNull();
    expect(q("#page .talent-inspector").textContent).toContain("No prerequisites");
  });
});

/**
 * The tree's attunement tiers and a node's prerequisite links are the two
 * talent values that were still read-only. Both are plain document writes, but
 * the tiers are steppers inside `trees[].attunement[]` and a link is a row that
 * has to be created (or dropped) rather than typed into.
 */
describe("Config Studio talent attunement tiers", () => {
  it("writes a tier's modifier value and settles it back", () => {
    q("[data-page='talents']").click();
    const tierValue = [
      ...document.querySelectorAll<HTMLInputElement>("#page input[data-path]"),
    ].find(
      (el) =>
        el.dataset.path?.includes(".attunement.") &&
        el.dataset.path.endsWith(".value"),
    );
    const configPath = tierValue?.dataset.path ?? "";
    if (!tierValue || !configPath) throw new Error("the attunement card has no tier value");
    const before = tierValue.value;

    clickStepper(configPath, 1);

    expect(valueOf(configPath)).toBe(String(Number(before) + 1));
    expect(dirtyFlag()).toBe("1 unsaved");
    // The document, not just the box: the JSON drawer is the page's live file.
    q("[data-act='json']").click();
    const doc = JSON.parse(q("#jsonBody").textContent ?? "null");
    expect(at(doc, configPath)).toBe(Number(before) + 1);
    q("[data-act='json-close']").click();

    clickStepper(configPath, -1);

    expect(valueOf(configPath)).toBe(before);
    expect(dirtyFlag()).toBe("all changes saved");
  });
});

describe("Config Studio talent prerequisites", () => {
  it("adds a prerequisite, writes it, and removes it again", () => {
    q("[data-page='talents']").click();
    const tree = snapshotTalents().trees[0];
    const alone = tree?.nodes.find((entry) => !entry.requires?.length);
    if (!tree || !alone) {
      throw new Error("no node in the first tree is without a prerequisite");
    }
    q<HTMLButtonElement>(`[data-act='node'][data-id="${alone.id}"]`).click();
    expect(
      document.querySelector(
        "#page .talent-inspector select[data-path$='.requires.0.node']",
      ),
    ).toBeNull();

    q<HTMLButtonElement>("#page .talent-inspector [data-act='require-add']").click();

    const select = q<HTMLSelectElement>(
      "#page .talent-inspector select[data-path$='.requires.0.node']",
    );
    const configPath = select.dataset.path ?? "";
    if (!configPath) throw new Error("the added prerequisite has no parent select");
    const requiresPath = configPath.replace(/\.0\.node$/, "");
    // It defaults to another node in the tree, never the node itself.
    expect(select.value).not.toBe(alone.id);
    expect(dirtyFlag()).toBe("1 unsaved");

    const next = [...select.options]
      .map((option) => option.value)
      .find((id) => id !== select.value);
    if (!next) throw new Error("the tree offers no other parent node");
    select.value = next;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));

    q("[data-act='json']").click();
    const doc = JSON.parse(q("#jsonBody").textContent ?? "null");
    expect(at(doc, configPath)).toBe(next);
    expect(at(doc, configPath.replace(/\.node$/, ".minRank"))).toBe(1);
    q("[data-act='json-close']").click();

    q<HTMLButtonElement>("#page .talent-inspector [data-act='require-del']").click();
    expect(
      document.querySelector(
        "#page .talent-inspector select[data-path$='.requires.0.node']",
      ),
    ).toBeNull();
    // An emptied list drops the key again rather than leaving `requires: []`.
    q("[data-act='json']").click();
    const after = JSON.parse(q("#jsonBody").textContent ?? "null");
    expect(at(after, requiresPath)).toBeUndefined();
    q("[data-act='json-close']").click();

    // Added and removed again is no change at all, so it settles without a save.
    expect(dirtyFlag()).toBe("all changes saved");
    expect(
      document.querySelector("#page .talent-inspector [data-act='require-del']"),
    ).toBeNull();

    // Removing a link the file did have is still a pending change.
    const linked = tree.nodes.find((entry) => entry.requires?.length);
    if (!linked) throw new Error("no node in the first tree has a prerequisite");
    q<HTMLButtonElement>(`[data-act='node'][data-id="${linked.id}"]`).click();
    q<HTMLButtonElement>("#page .talent-inspector [data-act='require-del']").click();
    expect(dirtyFlag()).toBe("1 unsaved");
    q<HTMLButtonElement>("[data-act='revert']").click();
    expect(dirtyFlag()).toBe("all changes saved");
  });
});

/**
 * The talent panel edits structure as well as values now: per-rank effect rows,
 * a tree's attunement rows, the optional node keys and the station gates. Each
 * of those is an add/remove pair, so the unsaved count has to settle when the
 * row is dropped again.
 */
describe("Config Studio talent structure", () => {
  /** Open one node of the first tree the way a person does: tree tab, then node. */
  function openNode(id: string): void {
    q("[data-page='talents']").click();
    q("[data-act='tree']").click();
    q(`[data-act='node'][data-id="${id}"]`).click();
  }

  /** The live talents document as the JSON drawer shows it. */
  function talentDoc(): { trees: SnapshotTree[] } {
    return readDoc() as { trees: SnapshotTree[] };
  }

  function firstTree(): SnapshotTree {
    const tree = snapshotTalents().trees[0];
    if (!tree) throw new Error("the snapshot has no talent tree");
    return tree;
  }

  function nodeAt(tree: SnapshotTree, index: number): SnapshotNode {
    const node = tree.nodes[index];
    if (!node) throw new Error(`the first tree has no node at ${index}`);
    return node;
  }

  it("adds a per-rank modifier to a node and settles when it is removed", () => {
    const tree = firstTree();
    const node = nodeAt(tree, 0);
    const listPath = "trees.0.nodes.0.perRank.modifiers";
    openNode(node.id);
    const before = (at(talentDoc(), listPath) as unknown[]).length;

    q("#page .talent-inspector [data-act='node-effect-add'][data-kind='modifiers']").click();

    expect(dirtyFlag()).toBe("1 unsaved");
    const rows = at(talentDoc(), listPath) as { stat?: string }[];
    expect(rows).toHaveLength(before + 1);
    // The new row is a whole modifier: it clones the shape the file already uses.
    expect(rows[rows.length - 1]?.stat).toBeTruthy();

    const removes = [
      ...document.querySelectorAll(
        "#page .talent-inspector [data-act='node-effect-del'][data-kind='modifiers']",
      ),
    ];
    removes[removes.length - 1]?.click();

    expect(dirtyFlag()).toBe("all changes saved");
    expect(at(talentDoc(), listPath) as unknown[]).toHaveLength(before);
  });

  it("adds a per-rank ability with a kind and settles when it is removed", () => {
    const tree = firstTree();
    const index = tree.nodes.findIndex(
      (entry) => (entry.perRank?.abilities ?? []).length > 0,
    );
    const node = nodeAt(tree, index);
    const listPath = `trees.0.nodes.${index}.perRank.abilities`;
    openNode(node.id);
    const before = (at(talentDoc(), listPath) as unknown[]).length;

    q("#page .talent-inspector [data-act='node-effect-add'][data-kind='abilities']").click();

    expect(dirtyFlag()).toBe("1 unsaved");
    const rows = at(talentDoc(), listPath) as { kind?: string }[];
    expect(rows).toHaveLength(before + 1);
    expect(rows[rows.length - 1]?.kind).toBeTruthy();

    const removes = [
      ...document.querySelectorAll(
        "#page .talent-inspector [data-act='node-effect-del'][data-kind='abilities']",
      ),
    ];
    removes[removes.length - 1]?.click();

    expect(dirtyFlag()).toBe("all changes saved");
  });

  it("adds a modifier row inside an attunement tier and settles", () => {
    q("[data-page='talents']").click();
    q("[data-act='tree']").click();
    const listPath = "trees.0.attunement.0.modifiers";
    const before = (at(talentDoc(), listPath) as unknown[]).length;

    q("#page [data-act='tier-effect-add'][data-kind='modifiers'][data-tier='0']").click();

    expect(dirtyFlag()).toBe("1 unsaved");
    const rows = at(talentDoc(), listPath) as { stat?: string }[];
    expect(rows).toHaveLength(before + 1);
    expect(rows[rows.length - 1]?.stat).toBeTruthy();

    const removes = [
      ...document.querySelectorAll(
        "#page [data-act='tier-effect-del'][data-kind='modifiers'][data-tier='0']",
      ),
    ];
    removes[removes.length - 1]?.click();

    expect(dirtyFlag()).toBe("all changes saved");
  });

  it("adds and removes the optional pick-one group key", () => {
    const tree = firstTree();
    const index = tree.nodes.findIndex((entry) => !("group" in entry));
    const node = nodeAt(tree, index);
    const configPath = `trees.0.nodes.${index}.group`;
    openNode(node.id);

    q("#page .talent-inspector [data-act='node-key-add'][data-key='group']").click();

    expect(dirtyFlag()).toBe("1 unsaved");
    expect(at(talentDoc(), configPath)).toContain(tree.id);
    expect(
      q(`#page .talent-inspector input[data-path="${configPath}"]`),
    ).not.toBeNull();

    q("#page .talent-inspector [data-act='node-key-del'][data-key='group']").click();

    // Added and removed again is no change at all.
    expect(dirtyFlag()).toBe("all changes saved");
    expect(at(talentDoc(), configPath)).toBeUndefined();
  });

  it("adds and removes the optional attunement tier on a node", () => {
    const tree = firstTree();
    const index = tree.nodes.findIndex((entry) => entry.attunement === undefined);
    const node = nodeAt(tree, index);
    const configPath = `trees.0.nodes.${index}.attunement`;
    openNode(node.id);

    q("#page .talent-inspector [data-act='node-key-add'][data-key='attunement']").click();

    expect(dirtyFlag()).toBe("1 unsaved");
    expect(at(talentDoc(), configPath)).toBe(1);

    q("#page .talent-inspector [data-act='node-key-del'][data-key='attunement']").click();

    expect(dirtyFlag()).toBe("all changes saved");
    expect(at(talentDoc(), configPath)).toBeUndefined();
  });

  it("writes a station gate from the config card and settles back", () => {
    q("[data-page='talents']").click();
    const configPath = "config.rowGates.0";
    const before = valueOf(configPath);

    typeInto(configPath, String(Number(before) + 1));

    expect(dirtyFlag()).toBe("1 unsaved");
    expect(at(talentDoc(), configPath)).toBe(Number(before) + 1);

    typeInto(configPath, before);

    expect(dirtyFlag()).toBe("all changes saved");
  });

  /** The first node of the first tree that carries an ability row. */
  function nodeWithAbility(): { node: SnapshotNode; index: number } {
    const tree = firstTree();
    const index = tree.nodes.findIndex((entry) => entry.perRank?.abilities?.length);
    if (index < 0) throw new Error("no node in the first tree carries an ability");
    return { node: nodeAt(tree, index), index };
  }

  it("shows the fields the picked ability kind reads", () => {
    const { node, index } = nodeWithAbility();
    const rowPath = `trees.0.nodes.${index}.perRank.abilities.0`;
    const beforeKeys = Object.keys(
      (node.perRank?.abilities?.[0] as Record<string, unknown> | undefined) ?? {},
    );
    openNode(node.id);

    const select = q<HTMLSelectElement>(
      `#page .talent-inspector select[data-path="${rowPath}.kind"]`,
    );
    expect([...select.options].map((option) => option.value)).toContain("riposte");
    select.value = "riposte";
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));

    expect(dirtyFlag()).toBe("1 unsaved");
    // Exactly the numbers boot reads for `riposte`, each at a legal value.
    for (const key of ["windowMs", "cooldownMs", "stunMs"]) {
      expect(
        q<HTMLInputElement>(
          `#page .talent-inspector input[data-path="${rowPath}.${key}"]`,
        ).value,
      ).toBe("1");
    }
    const row = at(talentDoc(), rowPath) as Record<string, unknown>;
    expect(row.kind).toBe("riposte");
    expect(row.windowMs).toBe(1);
    expect(row.cooldownMs).toBe(1);
    expect(row.stunMs).toBe(1);
    // The previous kind's fields are dropped instead of lingering in the save.
    for (const key of beforeKeys) {
      if (key === "kind" || ["windowMs", "cooldownMs", "stunMs"].includes(key)) continue;
      expect(row[key]).toBeUndefined();
    }

    q("[data-act='revert']").click();
    expect(dirtyFlag()).toBe("all changes saved");
  });

  /** Pick an ability kind the way a person does: set the select, then change. */
  function pickAbilityKind(rowPath: string, kind: string): void {
    const select = q<HTMLSelectElement>(
      `#page .talent-inspector select[data-path="${rowPath}.kind"]`,
    );
    select.value = kind;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /** The rank boxes an ability row renders, in rank order. */
  function rankInputs(): HTMLInputElement[] {
    return [
      ...document.querySelectorAll<HTMLInputElement>(
        "#page .talent-inspector input[data-path]",
      ),
    ].filter((el) => el.dataset.path?.includes(".pctByRank."));
  }

  it("adds and drops rank values on a scaled ability", () => {
    const { node, index } = nodeWithAbility();
    const rowPath = `trees.0.nodes.${index}.perRank.abilities.0`;
    // One value per rank the node sells, so a freshly picked kind is already valid.
    const ranks = Array.from({ length: node.maxRank }, () => 0);
    openNode(node.id);

    pickAbilityKind(rowPath, "luckySeven");

    expect(dirtyFlag()).toBe("1 unsaved");
    expect(rankInputs()).toHaveLength(ranks.length);

    q("#page .talent-inspector [data-act='ability-value-add']").click();
    // One document read: opening the JSON drawer prints the whole file.
    expect(at(talentDoc(), `${rowPath}.pctByRank`)).toEqual([...ranks, 0]);

    q("#page .talent-inspector [data-act='ability-value-drop']").click();
    expect(rankInputs()).toHaveLength(ranks.length);

    q("[data-act='revert']").click();
    expect(dirtyFlag()).toBe("all changes saved");
  });

  it("drops a flag instead of writing false", () => {
    const { node, index } = nodeWithAbility();
    const rowPath = `trees.0.nodes.${index}.perRank.abilities.0`;
    openNode(node.id);

    // `spellEcho`'s `chain` is a flag boot only reads when it is true.
    pickAbilityKind(rowPath, "spellEcho");
    q("#page .talent-inspector [data-act='ability-flag'][data-key='chain']").click();
    expect(at(talentDoc(), `${rowPath}.chain`)).toBe(true);

    q<HTMLButtonElement>(
      "#page .talent-inspector [data-act='ability-flag'][data-key='chain']",
    ).click();
    // The row rebuilt on the click, so ask the fresh switch, not the old node.
    expect(
      q<HTMLButtonElement>(
        "#page .talent-inspector [data-act='ability-flag'][data-key='chain']",
      ).getAttribute("aria-checked"),
    ).toBe("false");

    q("[data-act='revert']").click();
    expect(dirtyFlag()).toBe("all changes saved");
  });
});

describe("Config Studio row round trips", () => {
  it("settles an enemy added and deleted straight away", () => {
    const file = readDoc();
    const listed = new Set(
      [...document.querySelectorAll("[data-act='enemy']")].map((el) => el.dataset.id),
    );

    q("[data-act='add']").click();
    expect(dirtyFlag()).toBe("1 unsaved");

    const added = [...document.querySelectorAll("[data-act='enemy']")]
      .map((el) => el.dataset.id)
      .find((id) => id && !listed.has(id));
    if (!added) throw new Error("the editor did not list the new enemy");
    q(`[data-act='enemy-del'][data-id="${added}"]`).click();

    // The row the file never had is gone again, so Save would commit nothing.
    expect(dirtyFlag()).toBe("all changes saved");
    expect(dirtyPages()).toEqual([]);
    expect(readDoc()).toEqual(file);
  });

  it("settles a spawn group added and removed again", () => {
    q("[data-page='waves']").click();
    const file = readDoc();

    q("#page [data-act='add']").click();
    expect(dirtyFlag()).toBe("1 unsaved");

    q("#page [data-act='group-del']").click();

    expect(dirtyFlag()).toBe("all changes saved");
    expect(readDoc()).toEqual(file);
  });

  it("settles a talent node added and deleted again", () => {
    q("[data-page='talents']").click();
    const file = readDoc();

    q("#page [data-act='add']").click();
    expect(dirtyFlag()).toBe("1 unsaved");

    q("#page .talent-inspector [data-act='node-del']").click();

    expect(dirtyFlag()).toBe("all changes saved");
    expect(readDoc()).toEqual(file);
  });

  it("settles a town slot added and removed again", () => {
    q("[data-page='town-layout']").click();
    const file = readDoc();
    const nextIndex = (at(file, "slots") as unknown[]).length;

    q("#page [data-act='slot-add']").click();
    expect(dirtyFlag()).toBe("1 unsaved");

    q(`#page [data-act='slot-del'][data-idx="${nextIndex}"]`).click();

    expect(dirtyFlag()).toBe("all changes saved");
    expect(readDoc()).toEqual(file);
  });
});
