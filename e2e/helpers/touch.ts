import { type Page, expect } from "@playwright/test";

const GAME_W = 540;
const GAME_H = 1200;

export async function canvasLocator(page: Page) {
  return page.locator("#game canvas");
}

export type CanvasBox = { x: number; y: number; width: number; height: number };

/** Map Phaser pointer coords (540×1200) to an offset within the canvas element. */
export async function gameToCanvasPosition(
  page: Page,
  gameX: number,
  gameY: number,
): Promise<{ x: number; y: number }> {
  const box = await (await canvasLocator(page)).boundingBox();
  if (!box) throw new Error("Canvas bounding box missing");
  return {
    x: (gameX / GAME_W) * box.width,
    y: (gameY / GAME_H) * box.height,
  };
}

/**
 * Press at game coords, drag to another point, release (Phaser pointer events).
 *
 * Reads the canvas box once: each extra protocol round trip waits on the
 * renderer, which is slow under CI's software WebGL when a modal panel is open.
 */
export async function dragCanvas(
  page: Page,
  fromGameX: number,
  fromGameY: number,
  toGameX: number,
  toGameY: number,
  {
    steps = 8,
    canvasBox,
  }: {
    steps?: number;
    /** Canvas page rect already read in-page (skips a `boundingBox()` round trip). */
    canvasBox?: CanvasBox;
  } = {},
): Promise<void> {
  const box = canvasBox ?? (await (await canvasLocator(page)).boundingBox());
  if (!box) throw new Error("Canvas bounding box missing");
  const startX = box.x + (fromGameX / GAME_W) * box.width;
  const startY = box.y + (fromGameY / GAME_H) * box.height;
  const endX = box.x + (toGameX / GAME_W) * box.width;
  const endY = box.y + (toGameY / GAME_H) * box.height;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(endX, endY, { steps });
  await page.mouse.up();
}

export async function tapCanvas(
  page: Page,
  gameX: number,
  gameY: number,
): Promise<void> {
  // One in-page read gives the canvas rect and the input type. Every protocol
  // round trip waits on the renderer, which is slow under CI's software WebGL, so
  // this replaces the separate bounding-box and touch-support reads and the
  // element-targeted tap (which adds its own scroll / box / dispatch round
  // trips). A tap at a page point is what a forced canvas tap ended up sending anyway.
  const { box, hasTouch } = await (await canvasLocator(page)).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      box: { x: r.x, y: r.y, width: r.width, height: r.height },
      hasTouch: "ontouchstart" in window || (navigator.maxTouchPoints ?? 0) > 0,
    };
  });
  const x = box.x + (gameX / GAME_W) * box.width;
  const y = box.y + (gameY / GAME_H) * box.height;
  if (hasTouch) {
    await page.touchscreen.tap(x, y);
  } else {
    await page.mouse.click(x, y);
  }
}

/**
 * Tap a game point, then tap it again while `isDone` stays false.
 *
 * For a one-shot latch that only a real action sets (a swing, a hit, a scene
 * change): a tap the game never saw leaves the latch unset for good, so one tap
 * plus a long wait cannot recover, but a new tap can.
 *
 * `isReady` keeps the next tap from landing while the action is still busy (an
 * ATK tap during a swing is rejected): pass the idle check where one applies.
 */
export async function tapUntil(
  page: Page,
  point: { x: number; y: number },
  isDone: () => Promise<boolean>,
  {
    attempts = 3,
    timeoutMs = 5_000,
    isReady,
  }: {
    attempts?: number;
    timeoutMs?: number;
    isReady?: () => Promise<boolean>;
  } = {},
): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (isReady) {
      const readyBy = Date.now() + timeoutMs;
      while (Date.now() < readyBy && !(await isReady())) {
        await page.waitForTimeout(50);
      }
    }
    await tapCanvas(page, point.x, point.y);
    const seenBy = Date.now() + timeoutMs;
    while (Date.now() < seenBy) {
      if (await isDone()) return true;
      await page.waitForTimeout(50);
    }
  }
  return false;
}

/** Hold pointer down at game coords without releasing (press-scale feedback). */
export async function holdCanvas(
  page: Page,
  gameX: number,
  gameY: number,
): Promise<void> {
  const canvas = await canvasLocator(page);
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Canvas bounding box missing");
  const pos = await gameToCanvasPosition(page, gameX, gameY);
  await page.mouse.move(box.x + pos.x, box.y + pos.y);
  await page.mouse.down();
}

export async function releasePointer(page: Page): Promise<void> {
  await page.mouse.up();
}

export async function getTapTarget(
  page: Page,
  testId: string,
): Promise<{ x: number; y: number }> {
  const pt = await page.evaluate((id) => {
    const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
    const t = targets[id];
    if (!t) throw new Error(`Missing tap target ${id}`);
    return t;
  }, testId);
  return pt;
}

export async function waitForTapTargets(
  page: Page,
  ids: string[],
  timeoutMs = 20_000,
): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate((wanted) => {
          const targets =
            window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
          return wanted.every((id) => targets[id] != null);
        }, ids),
      { timeout: timeoutMs },
    )
    .toBe(true);
}

/**
 * Tap a game button through the real Phaser input path: wait in-page until
 * the game reports the button's tap target (it only reports buttons that are
 * on screen) at the same spot on two reads in a row (no tween / layout still
 * moving it), then press and release on the canvas there. A broken button
 * handler fails the caller's assertion, unlike calling the e2e API directly.
 *
 * One in-page wait replaces a Playwright poll that paid a protocol round trip
 * per read; on a slow software-WebGL runner that made a visible button look
 * missing. A timeout now says whether the target never appeared or kept
 * moving, with its last position.
 */
/** In-page wait for a tap target to sit still (two matching rounded reads). */
export async function resolveSettledTapTarget(
  page: Page,
  testId: string,
  {
    timeout = 20_000,
    tapLastIfUnsettled = false,
  }: { timeout?: number; tapLastIfUnsettled?: boolean } = {},
): Promise<{ x: number; y: number }> {
  const res = await page.evaluate(
    async ({ id, timeoutMs, tapLast }) => {
      type Point = { x: number; y: number };
      const snap = (p: Point) => ({
        x: Math.round(p.x),
        y: Math.round(p.y),
      });
      const read = (): Point | null =>
        window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()?.[id] ?? null;
      const start = performance.now();
      let last: Point | null = null;
      let lastSnap: Point | null = null;
      let seen = false;
      let seenAt = 0;
      // A visible HUD button on CI software WebGL can jitter by a pixel and
      // never produce two matching reads. Once it has been on screen for 2s,
      // tap the last spot instead of sitting out the rest of the timeout.
      const unsettledTapMs = 2_000;
      while (performance.now() - start < timeoutMs) {
        const pt = read();
        if (pt) {
          if (!seen) seenAt = performance.now();
          seen = true;
          const sn = snap(pt);
          if (lastSnap && sn.x === lastSnap.x && sn.y === lastSnap.y) {
            return { pt, seen: true, last: pt };
          }
          lastSnap = sn;
          if (tapLast && performance.now() - seenAt >= unsettledTapMs) {
            return { pt, seen: true, last: pt };
          }
        }
        last = pt;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const live = read();
      if (tapLast && live) {
        return { pt: live, seen: true, last: live };
      }
      return { pt: null, seen, last };
    },
    { id: testId, timeoutMs: timeout, tapLast: tapLastIfUnsettled },
  );
  if (res.pt) {
    const live = await page.evaluate((id) => {
      return window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()?.[id] ?? null;
    }, testId);
    if (!live) {
      throw new Error(`tap target "${testId}" vanished before the canvas tap`);
    }
    return live;
  }
  if (!res.seen) {
    throw new Error(
      `tap target "${testId}" never appeared after ${timeout} ms`,
    );
  }
  const where = res.last ? ` at (${res.last.x}, ${res.last.y})` : "";
  throw new Error(
    `tap target "${testId}" did not settle after ${timeout} ms (last seen${where})`,
  );
}

export async function tapGameButton(
  page: Page,
  testId: string,
  options: { timeout?: number; tapLastIfUnsettled?: boolean } = {},
): Promise<{ x: number; y: number }> {
  const live = await resolveSettledTapTarget(page, testId, options);
  await tapCanvas(page, live.x, live.y);
  return live;
}
