// Injected into the page (Playwright addInitScript) by the perf drivers through
// scripts/perf/nightPage.mjs.
// Counts WebGL / Canvas2D calls and Phaser per-frame churn; measure-only.
(() => {
  const P = {
    frame: null,
    frames: [],
    recording: false,
    forceCanvas: window.__PERF_FORCE_CANVAS__ === true,
    sync: window.__PERF_SYNC__ === true,
  };
  window.__PERF__ = P;
  const zero = () => ({
    draw: 0, // drawElements/drawArrays(+Instanced)
    bindTexture: 0,
    useProgram: 0,
    bindFramebuffer: 0,
    texUpload: 0, // texImage2D/texSubImage2D
    texUploadPx: 0,
    blendChange: 0,
    stencil: 0,
    scissor: 0,
    bufferData: 0,
    c2dDrawImage: 0, // on the game canvas
    c2dOtherDraw: 0, // fill/stroke rect/path on the game canvas
    offscreenDraw: 0, // any 2D draw on other canvases (text, baking)
    fillText: 0,
    textUpdate: 0, // Phaser Text.updateText (canvas re-raster)
    setText: 0,
    setTextChanged: 0,
    gfxClear: 0, // Graphics.clear
    gfxCmds: 0, // Graphics path commands queued
    added: 0, // GameObjectFactory calls
    destroyed: 0,
    programLink: 0, // shader programs linked (runtime shader compiles)
    texAdded: 0, // TextureManager "addtexture" events (keyed textures created)
  });
  P.zero = zero;
  P.frame = zero();

  if (P.forceCanvas) {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (/webgl/i.test(String(type))) return null;
      return orig.call(this, type, ...rest);
    };
  }

  const wrap = (proto, name, fn) => {
    if (!proto || typeof proto[name] !== "function") return;
    const orig = proto[name];
    proto[name] = function (...args) {
      if (P.frame) fn.call(this, args);
      return orig.apply(this, args);
    };
  };
  for (const GL of [
    window.WebGLRenderingContext,
    window.WebGL2RenderingContext,
  ]) {
    if (!GL) continue;
    const p = GL.prototype;
    for (const n of [
      "drawElements",
      "drawArrays",
      "drawElementsInstanced",
      "drawArraysInstanced",
    ])
      wrap(p, n, () => P.frame.draw++);
    wrap(p, "bindTexture", () => P.frame.bindTexture++);
    wrap(p, "useProgram", () => P.frame.useProgram++);
    wrap(p, "bindFramebuffer", () => P.frame.bindFramebuffer++);
    wrap(p, "texImage2D", (a) => {
      P.frame.texUpload++;
      const src = a[a.length - 1];
      if (src?.width) P.frame.texUploadPx += src.width * src.height;
      else if (typeof a[3] === "number" && typeof a[4] === "number")
        P.frame.texUploadPx += a[3] * a[4];
    });
    wrap(p, "texSubImage2D", () => P.frame.texUpload++);
    wrap(p, "blendFunc", () => P.frame.blendChange++);
    wrap(p, "blendFuncSeparate", () => P.frame.blendChange++);
    wrap(p, "stencilFunc", () => P.frame.stencil++);
    wrap(p, "scissor", () => P.frame.scissor++);
    wrap(p, "bufferData", () => P.frame.bufferData++);
    wrap(p, "linkProgram", function (a) {
      P.frame.programLink++;
      if (!P.recording) return;
      try {
        const names = (this.getAttachedShaders(a[0]) ?? []).map((sh) => {
          const src = this.getShaderSource(sh) ?? "";
          return (
            (src.match(/#define SHADER_NAME (\S+)/) ?? [])[1] ??
            src.slice(0, 60)
          );
        });
        P.linked = P.linked ?? [];
        P.linked.push({ frame: P.frames?.length ?? 0, names });
      } catch {
        /* ignore */
      }
    });
  }
  const C2 =
    window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
  const isGame = (ctx) =>
    ctx.canvas?.parentElement && ctx.canvas.parentElement.id === "game";
  wrap(C2, "drawImage", function () {
    if (isGame(this)) P.frame.c2dDrawImage++;
    else P.frame.offscreenDraw++;
  });
  for (const n of ["fillRect", "strokeRect", "fill", "stroke", "putImageData"])
    wrap(C2, n, function () {
      if (isGame(this)) P.frame.c2dOtherDraw++;
      else P.frame.offscreenDraw++;
    });
  for (const n of ["fillText", "strokeText"])
    wrap(C2, n, () => P.frame.fillText++);

  /** Why batches end: batch-handler switches ("A->B"), option changes, flushes. */
  const installFlushProbe = (game) => {
    // Why batches end: batch-handler switches ("A->B") and flushes per handler.
    P.flushPairs = {};
    const nodes = game.renderer?.renderNodes;
    if (nodes) {
      const count = (k) => {
        if (P.recording) P.flushPairs[k] = (P.flushPairs[k] ?? 0) + 1;
      };
      const origSet = nodes.setCurrentBatchNode.bind(nodes);
      nodes.setCurrentBatchNode = (node, ctx) => {
        const cur = nodes.currentBatchNode;
        if (cur && node && cur !== node)
          count(`switch ${cur.name}->${node.name}`);
        return origSet(node, ctx);
      };
      for (const name of [
        "BatchHandlerQuad",
        "BatchHandlerTriFlat",
        "BatchHandlerStrip",
        "BatchHandlerPointLight",
      ]) {
        const n = nodes.getNode(name);
        if (!n?.run) continue;
        if (n.updateRenderOptions) {
          const uro = n.updateRenderOptions.bind(n);
          n.updateRenderOptions = (...a) => {
            const r = uro(...a);
            if (n._renderOptionsChanged) count(`options ${name}`);
            return r;
          };
        }
        const run = n.run.bind(n);
        n.run = (...a) => {
          if (n.instanceCount > 0 || n.vertexCount > 0) count(`run ${name}`);
          return run(...a);
        };
      }
    }
  };

  /** Called once the game exists: hook Phaser prototypes and the step events. */
  P.attach = (game) => {
    if (P.game) return;
    P.game = game;
    const scene = game.scene.getScenes(false)[0];
    const fac = Object.getPrototypeOf(scene.add);
    for (const n of Object.getOwnPropertyNames(fac)) {
      if (
        [
          "constructor",
          "existing",
          "boot",
          "start",
          "shutdown",
          "destroy",
        ].includes(n)
      )
        continue;
      if (typeof fac[n] === "function") wrap(fac, n, () => P.frame.added++);
    }
    const t = scene.make.text({ add: false, text: "" });
    const TP = Object.getPrototypeOf(t);
    wrap(TP, "updateText", () => P.frame.textUpdate++);
    wrap(TP, "setText", function (a) {
      P.frame.setText++;
      const v = Array.isArray(a[0]) ? a[0].join("\n") : String(a[0] ?? "");
      if (v !== this._text) P.frame.setTextChanged++;
    });
    t.destroy();
    const g = scene.make.graphics({}, false);
    const GP = Object.getPrototypeOf(g);
    wrap(GP, "clear", () => P.frame.gfxClear++);
    for (const n of [
      "fillRect",
      "strokeRect",
      "fillCircle",
      "strokeCircle",
      "lineBetween",
      "fillRoundedRect",
      "strokeRoundedRect",
      "fillPoints",
      "strokePoints",
      "fillTriangle",
      "arc",
      "lineTo",
    ])
      wrap(GP, n, () => P.frame.gfxCmds++);
    let proto = GP;
    while (proto && !Object.hasOwn(proto, "destroy"))
      proto = Object.getPrototypeOf(proto);
    g.destroy();
    if (proto) wrap(proto, "destroy", () => P.frame.destroyed++);

    installFlushProbe(game);

    P.texAddedKeys = {};
    game.textures.on("addtexture", (key) => {
      P.frame.texAdded++;
      const k = String(key)
        .replace(/[0-9a-f-]{36}/g, "<uuid>")
        .replace(/\d+/g, "#");
      P.texAddedKeys[k] = (P.texAddedKeys[k] ?? 0) + 1;
    });

    let t0 = 0,
      tUpd = 0,
      tPreR = 0,
      lastRaf = 0;
    game.events.on("prestep", (time) => {
      t0 = performance.now();
      P.raf = lastRaf ? time - lastRaf : 0;
      lastRaf = time;
    });
    game.events.on("poststep", () => (tUpd = performance.now()));
    game.events.on("prerender", () => (tPreR = performance.now()));
    game.events.on("postrender", () => {
      const cpuEnd = performance.now();
      // Optional: block on the GPU (1px readback) so software-GL raster cost
      // shows up in the frame time instead of being deferred to the GPU process.
      let syncMs = 0;
      if (P.sync && P.recording) {
        const gl = game.renderer.gl;
        if (gl) {
          P.px = P.px ?? new Uint8Array(4);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, P.px);
          syncMs = performance.now() - cpuEnd;
        }
      }
      const end = cpuEnd;
      if (P.recording) {
        const f = P.frame;
        f.updateMs = tUpd - t0;
        f.renderMs = end - tPreR;
        f.stepMs = end - t0;
        f.rafMs = P.raf;
        f.gpuSyncMs = syncMs;
        f.rendererDrawCount = game.renderer.drawCount ?? null;
        P.frames.push(f);
      }
      P.frame = zero();
    });
  };

  /** Display-list census across active scenes (recursing containers / layers). */
  P.census = () => {
    const game = P.game;
    // Scenes the renderer draws: visible and LOADING..PAUSED (a paused scene under a
    // setup scene still renders every frame).
    const drawn = () =>
      game.scene.scenes.filter(
        (s) =>
          s.sys.settings.visible &&
          s.sys.settings.status >= 3 &&
          s.sys.settings.status < 7,
      );
    const out = {
      scenes: {},
      total: 0,
      visible: 0,
      byType: {},
      masked: 0,
      filtered: 0,
      containers: 0,
      maxDepth: 0,
      cameras: 0,
      nonDefaultBlend: 0,
    };
    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one-pass display-list walk in a page-side measurement script
    const walk = (list, depth, sc) => {
      for (const o of list) {
        out.total++;
        sc.total++;
        const vis =
          o.visible !== false && o.alpha !== 0 && o.willRender !== false;
        if (vis) {
          out.visible++;
          sc.visible++;
        }
        out.byType[o.type] = (out.byType[o.type] ?? 0) + 1;
        if (o.mask) out.masked++;
        if (o.type === "Graphics" && vis && o.commandBuffer) {
          out.gfxBufferTotal =
            (out.gfxBufferTotal ?? 0) + o.commandBuffer.length;
          out.gfxTop = out.gfxTop ?? [];
          out.gfxTop.push({
            scene: sc.key,
            depth: o.depth,
            name: o.name || "",
            len: o.commandBuffer.length,
          });
        }
        if (
          o.filters &&
          (o.filters.internal?.list?.length || o.filters.external?.list?.length)
        )
          out.filtered++;
        if (o.blendMode && o.blendMode !== 0 && o.blendMode !== -1)
          out.nonDefaultBlend++;
        out.maxDepth = Math.max(out.maxDepth, depth);
        const kids = o.list ?? (o.getChildren ? o.getChildren() : null);
        if (
          Array.isArray(kids) &&
          (o.type === "Container" || o.type === "Layer")
        ) {
          out.containers++;
          walk(kids, depth + 1, sc);
        }
      }
    };
    // Overdraw estimate: screen pixels covered by each rendered leaf, per camera.
    const W = game.scale.width,
      H = game.scale.height;
    out.coveredPx = 0;
    out.topCover = [];
    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one-pass display-list walk in a page-side measurement script
    const cover = (list, cam, parentVisible, s, path = "", parent = null) => {
      for (const o of list) {
        if (!parentVisible || o.visible === false || o.alpha === 0) continue;
        if (o.cameraFilter & cam.id) continue;
        const kids = o.list;
        if (
          Array.isArray(kids) &&
          (o.type === "Container" || o.type === "Layer")
        ) {
          cover(kids, cam, true, s, `${path}/${o.name || o.type}`, o);
          continue;
        }
        if (typeof o.getBounds !== "function") continue;
        let b;
        try {
          b = o.getBounds();
        } catch {
          continue;
        }
        const sfx = o.scrollFactorX ?? 1,
          sfy = o.scrollFactorY ?? 1;
        const z = cam.zoom;
        // Camera zoom pivots on the viewport centre (Phaser 3/4 default origin 0.5).
        const cx = cam.width / 2,
          cy = cam.height / 2;
        const x0 = (b.x - cam.scrollX * sfx - cx) * z + cx + cam.x;
        const y0 = (b.y - cam.scrollY * sfy - cy) * z + cy + cam.y;
        const x1 = x0 + b.width * z,
          y1 = y0 + b.height * z;
        const vx0 = Math.max(x0, cam.x, 0),
          vy0 = Math.max(y0, cam.y, 0);
        const vx1 = Math.min(x1, cam.x + cam.width, W),
          vy1 = Math.min(y1, cam.y + cam.height, H);
        const a = Math.max(0, vx1 - vx0) * Math.max(0, vy1 - vy0);
        if (a <= 0) continue;
        out.coveredPx += a;
        // Shapes with neither fill nor stroke draw nothing; keep them out of the estimate.
        if (o.type === "Rectangle" && !o.isFilled && !o.isStroked) {
          out.coveredPx -= a;
          continue;
        }
        if (a >= 0.9 * cam.width * cam.height && parent) {
          // Name the modal behind a full-screen backdrop by the text it shows.
          const texts = [];
          const grab = (l) => {
            for (const c of l) {
              if (c.type === "Text" && c.visible !== false && c.text)
                texts.push(c.text.slice(0, 40));
              if (Array.isArray(c.list)) grab(c.list);
            }
          };
          grab(parent.list);
          out.fullScreenModals = out.fullScreenModals ?? [];
          out.fullScreenModals.push({
            scene: s,
            texts: texts.slice(0, 8),
          });
        }
        out.topCover.push({
          scene: s,
          cam: cam.name || cam.id,
          type: o.type,
          key: o.texture?.key ?? "",
          name: o.name || "",
          path,
          depth: o.depth,
          alpha: Math.round((o.alpha ?? 1) * 100) / 100,
          fill:
            o.type === "Rectangle"
              ? `${o.isFilled ? `#${(o.fillColor ?? 0).toString(16)}@${o.fillAlpha}` : "none"}`
              : undefined,
          w: Math.round(o.displayWidth ?? 0),
          h: Math.round(o.displayHeight ?? 0),
          px: Math.round(a),
        });
      }
    };
    for (const s of drawn()) {
      const sc = {
        key: s.scene.key,
        total: 0,
        visible: 0,
        cameras: s.cameras.cameras.length,
      };
      out.scenes[s.scene.key] = sc;
      out.cameras += sc.cameras;
      walk(s.children.list, 0, sc);
      for (const cam of s.cameras.cameras) {
        if (!cam.visible) continue;
        if (!cam.transparent) out.coveredPx += cam.width * cam.height; // background fill
        cover(s.children.list, cam, true, s.scene.key);
      }
    }
    // Render-order pipeline runs: each switch between quad-batched objects and
    // vector shapes (Graphics / Shape) ends a WebGL batch and swaps program.
    const SHAPES = new Set([
      "Graphics",
      "Rectangle",
      "Arc",
      "Ellipse",
      "Polygon",
      "Triangle",
      "Line",
      "Star",
      "IsoBox",
      "Grid",
      "Curve",
    ]);
    out.pipeSwitches = 0;
    const pairs = {};
    for (const s of drawn()) {
      let prev = null;
      // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one-pass display-list walk in a page-side measurement script
      const seq = (list, path) => {
        for (const o of list) {
          if (o.visible === false || o.alpha === 0) continue;
          if (
            (o.type === "Container" || o.type === "Layer") &&
            Array.isArray(o.list)
          ) {
            seq(o.list, `${path}/${o.name || o.type}`);
            continue;
          }
          const cls = SHAPES.has(o.type)
            ? "shape"
            : o.type === "Text"
              ? "text"
              : "quad";
          const pipe = cls === "shape" ? "shape" : "quad";
          if (prev && prev.pipe !== pipe) {
            out.pipeSwitches++;
            const k = `${s.scene.key}${path}: ${prev.type}->${o.type}`;
            pairs[k] = (pairs[k] ?? 0) + 1;
          }
          prev = { pipe, type: o.type };
        }
      };
      seq(s.children.list, "");
    }
    out.pipeSwitchTop = Object.entries(pairs)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
    out.overdraw = Math.round((out.coveredPx / (W * H)) * 100) / 100;
    out.topCover.sort((a, b) => b.px - a.px);
    out.topCover = out.topCover.slice(0, 12);
    out.gfxTop = (out.gfxTop ?? []).sort((a, b) => b.len - a.len).slice(0, 8);
    return out;
  };
})();
