// Injected into the page (Playwright addInitScript) by menu-audit.mjs.
// Times one Town menu open from the real pointerdown to the first frame that
// draws it, and counts the canvas / GPU work it cost; measure-only.
(() => {
  const longTasks = [];
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        longTasks.push({ start: e.startTime, dur: e.duration });
      }
    }).observe({ type: "longtask", buffered: true });
  } catch {
    // longtask is Chromium-only; the timings still work without it.
  }

  // Engine-agnostic work counters: deterministic for a given build and save,
  // so CI can gate on them without timing noise.
  const counts = { measureText: 0, fillText: 0, canvas2d: 0, texUpload: 0 };
  const wrap = (proto, name, key, pred) => {
    const orig = proto?.[name];
    if (typeof orig !== "function") return;
    proto[name] = function (...a) {
      if (!pred || pred(a)) counts[key]++;
      return orig.apply(this, a);
    };
  };
  wrap(CanvasRenderingContext2D.prototype, "measureText", "measureText");
  wrap(CanvasRenderingContext2D.prototype, "fillText", "fillText");
  wrap(
    HTMLCanvasElement.prototype,
    "getContext",
    "canvas2d",
    (a) => a[0] === "2d",
  );
  for (const gl of [
    globalThis.WebGLRenderingContext,
    globalThis.WebGL2RenderingContext,
  ]) {
    wrap(gl?.prototype, "texImage2D", "texUpload");
    wrap(gl?.prototype, "texSubImage2D", "texUpload");
  }

  const OBJECT_TYPES = [
    "Text",
    "Graphics",
    "NineSlice",
    "Image",
    "Rectangle",
    "Container",
  ];

  /** Live game objects by type across every active scene (containers walked). */
  const objectCounts = () => {
    const out = {};
    const walk = (list) => {
      for (const go of list) {
        out[go.type] = (out[go.type] ?? 0) + 1;
        if (go.list) walk(go.list);
      }
    };
    const game = window.__DEFENSEGAME_GAME__;
    for (const scene of game?.scene?.getScenes?.(true) ?? []) {
      walk(scene.children?.list ?? []);
    }
    return out;
  };

  const tapTargets = () =>
    window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets?.() ?? {};

  /** Work done since the tap: counter deltas plus new game objects by type. */
  const workSince = (a) => {
    const work = {};
    for (const [k, v] of Object.entries(counts)) work[k] = v - a.counts0[k];
    const objs = objectCounts();
    let total = 0;
    for (const k of OBJECT_TYPES) {
      const n = (objs[k] ?? 0) - (a.objects0[k] ?? 0);
      work[`new${k}`] = n;
      total += n;
    }
    work.newObjects = total;
    return work;
  };

  const finish = (a, s) => {
    const end = s.readyAt ?? performance.now();
    const overlapping = longTasks.filter(
      (lt) => lt.start + lt.dur >= a.t0 && lt.start <= end,
    );
    const heap = performance.memory?.usedJSHeapSize;
    probe.result = {
      timedOut: s.readyAt === null,
      tapToReadyMs: s.readyAt === null ? null : s.readyAt - a.t0,
      tapToFrameMs: s.frameAt === null ? null : s.frameAt - a.t0,
      longestTaskMs: overlapping.reduce((m, lt) => Math.max(m, lt.dur), 0),
      longTaskTotalMs: overlapping.reduce((sum, lt) => sum + lt.dur, 0),
      longTaskCount: overlapping.length,
      worstFrameMs: s.worst,
      work: s.work,
      heapDeltaKb:
        a.heap0 == null || heap == null
          ? null
          : Math.round((heap - a.heap0) / 1024),
    };
    probe.armed = null;
  };

  /** rAF loop: ready = targets reported; frame = the next rAF; then 500 ms tail. */
  const watch = (a) => {
    const s = {
      last: performance.now(),
      worst: 0,
      readyAt: null,
      frameAt: null,
      work: null,
    };
    const tick = (now) => {
      s.worst = Math.max(s.worst, now - s.last);
      s.last = now;
      if (s.readyAt === null) {
        const t = tapTargets();
        if (a.ready.every((id) => t[id] != null)) {
          s.readyAt = now;
          s.work = workSince(a);
        }
      } else if (s.frameAt === null) {
        s.frameAt = now;
      }
      const settled = s.frameAt !== null && now - s.readyAt >= 500;
      if (settled || now - a.t0 > 60_000) {
        finish(a, s);
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  const probe = {
    armed: null,
    result: null,
    arm(ready) {
      probe.result = null;
      probe.armed = { ready, t0: null };
    },
  };
  window.__menuProbe = probe;

  window.addEventListener(
    "pointerdown",
    (ev) => {
      const a = probe.armed;
      if (!a || a.t0 !== null) return;
      a.t0 = ev.timeStamp || performance.now();
      a.heap0 = performance.memory?.usedJSHeapSize ?? null;
      a.counts0 = { ...counts };
      a.objects0 = objectCounts();
      watch(a);
    },
    { capture: true },
  );
})();
