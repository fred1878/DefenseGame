/**
 * A small on-screen error panel, on by default for players and phone testers.
 *
 * Captures `console.error`, `console.warn`, uncaught errors and unhandled
 * promise rejections into a plain DOM overlay. The overlay does not depend on
 * Phaser or the game loop, so its last lines stay readable when the game
 * freezes. A heartbeat row also records a main-thread stall when it ends.
 *
 * Loaded lazily from `bootstrap.ts`. `?errpanel=0` (or `false` / `off`) turns
 * it off: then none of this code is downloaded, console is not patched and no
 * DOM is made.
 */

export const ERROR_PANEL_ID = "error-panel-overlay";
export const HEARTBEAT_MS = 1000;
export const STALL_THRESHOLD_MS = 3000;
export const MAX_ENTRIES = 40;
export const MAX_ENTRY_CHARS = 800;
const COPY_LABEL_MS = 1500;

export type ErrorPanelLevel = "error" | "warn" | "stall";

export interface ErrorPanelEntry {
  level: ErrorPanelLevel;
  time: string;
  /** Clipped text shown in the on-screen list. */
  text: string;
  /** Full, unclipped text used when copying the log. */
  fullText: string;
  count: number;
}

export interface ErrorPanelHandle {
  restore: () => void;
}

function clockLabel(): string {
  return new Date().toTimeString().slice(0, 8);
}

export function formatErrorArg(arg: unknown): string {
  if (arg instanceof Error) return arg.stack || `${arg.name}: ${arg.message}`;
  if (typeof arg === "string") return arg;
  if (arg !== null && typeof arg === "object") {
    try {
      return JSON.stringify(arg);
    } catch {
      return String(arg);
    }
  }
  return String(arg);
}

export function formatConsoleArgs(args: readonly unknown[]): string {
  return args.map(formatErrorArg).join(" ");
}

function clipText(text: string): string {
  const trimmed = text.trim();
  return trimmed.length > MAX_ENTRY_CHARS
    ? `${trimmed.slice(0, MAX_ENTRY_CHARS)}…`
    : trimmed;
}

function entryLabel(entry: ErrorPanelEntry): string {
  const suffix = entry.count > 1 ? ` (x${entry.count})` : "";
  const body = entry.fullText;
  return `[${entry.time}] ${entry.level.toUpperCase()}: ${body}${suffix}`;
}

export class ErrorPanelLog {
  private readonly items: ErrorPanelEntry[] = [];
  private readonly listeners = new Set<() => void>();

  add(level: ErrorPanelLevel, text: string): void {
    const body = clipText(text);
    const full = text.trim();
    const last = this.items[this.items.length - 1];
    if (last && last.level === level && last.text === body) {
      last.count += 1;
      last.time = clockLabel();
      last.fullText = full;
    } else {
      this.items.push({
        level,
        time: clockLabel(),
        text: body,
        fullText: full,
        count: 1,
      });
      if (this.items.length > MAX_ENTRIES) this.items.shift();
    }
    for (const listener of this.listeners) listener();
  }

  clear(): void {
    if (this.items.length === 0) return;
    this.items.length = 0;
    for (const listener of this.listeners) listener();
  }

  snapshot(): readonly ErrorPanelEntry[] {
    return this.items;
  }

  count(): number {
    let total = 0;
    for (const entry of this.items) total += entry.count;
    return total;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

const PANEL_CSS = `
#${ERROR_PANEL_ID}{position:fixed;top:calc(6px + env(safe-area-inset-top,0px));left:6px;z-index:2147483647;max-width:min(460px,calc(100vw - 12px));font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;color:#f3f4f6;background:rgba(10,12,16,.92);border:1px solid rgba(255,255,255,.22);border-radius:6px;pointer-events:none;user-select:text;-webkit-user-select:text;touch-action:manipulation}
#${ERROR_PANEL_ID} [hidden]{display:none}
#${ERROR_PANEL_ID} .ep-head{display:flex;align-items:center;gap:6px;padding:4px 6px;white-space:nowrap}
#${ERROR_PANEL_ID} .ep-title{flex:1;font-weight:700;color:#fca5a5}
#${ERROR_PANEL_ID} button{pointer-events:auto;font:inherit;color:#e5e7eb;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.25);border-radius:4px;padding:3px 10px;min-height:28px}
#${ERROR_PANEL_ID} .ep-drag{pointer-events:auto;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none;display:inline-flex;align-items:center;justify-content:center;min-height:28px;padding:0 6px;color:#9ca3af;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.18);border-radius:4px;font:inherit}
#${ERROR_PANEL_ID} .ep-drag:active{cursor:grabbing}
#${ERROR_PANEL_ID} .ep-list{max-height:42vh;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;overscroll-behavior:contain;border-top:1px solid rgba(255,255,255,.15);padding:4px 6px;white-space:pre-wrap;word-break:break-word}
#${ERROR_PANEL_ID} .ep-row{margin:0 0 4px}
#${ERROR_PANEL_ID} .ep-time{color:#9ca3af}
#${ERROR_PANEL_ID} .ep-warn .ep-msg{color:#fde68a}
#${ERROR_PANEL_ID} .ep-stall .ep-msg{color:#93c5fd}
#${ERROR_PANEL_ID} .ep-empty{color:#9ca3af}
#${ERROR_PANEL_ID} .ep-alive{padding:2px 6px;color:#9ca3af;border-top:1px solid rgba(255,255,255,.12)}
`;

interface PanelElements {
  root: HTMLDivElement;
  drag: HTMLSpanElement;
  title: HTMLSpanElement;
  copy: HTMLButtonElement;
  clear: HTMLButtonElement;
  fold: HTMLButtonElement;
  list: HTMLDivElement;
  alive: HTMLDivElement;
}

function button(
  doc: Document,
  label: string,
  className: string,
): HTMLButtonElement {
  const el = doc.createElement("button");
  el.type = "button";
  el.className = className;
  el.textContent = label;
  return el;
}

function createPanel(doc: Document): PanelElements {
  const root = doc.createElement("div");
  root.id = ERROR_PANEL_ID;
  const head = doc.createElement("div");
  head.className = "ep-head";
  const drag = doc.createElement("span");
  drag.className = "ep-drag";
  drag.textContent = "⠿";
  drag.setAttribute("aria-label", "Drag error panel");
  drag.title = "Drag to move";
  const title = doc.createElement("span");
  title.className = "ep-title";
  title.textContent = "Errors · 0";
  const copy = button(doc, "Copy", "ep-copy");
  const clear = button(doc, "Clear", "ep-clear");
  const fold = button(doc, "Show", "ep-fold");
  head.append(drag, title, copy, clear, fold);
  const list = doc.createElement("div");
  list.className = "ep-list";
  list.hidden = true;
  const alive = doc.createElement("div");
  alive.className = "ep-alive";
  alive.textContent = `alive ${clockLabel()}`;
  root.append(head, list, alive);
  return { root, drag, title, copy, clear, fold, list, alive };
}

function renderEntry(doc: Document, entry: ErrorPanelEntry): HTMLDivElement {
  const row = doc.createElement("div");
  row.className = `ep-row ep-${entry.level}`;
  const time = doc.createElement("span");
  time.className = "ep-time";
  time.textContent = `${entry.time} `;
  const msg = doc.createElement("span");
  msg.className = "ep-msg";
  msg.textContent =
    entry.count > 1 ? `${entry.text} (x${entry.count})` : entry.text;
  row.append(time, msg);
  return row;
}

async function copyEntries(
  win: Window & typeof globalThis,
  text: string,
  buttonEl: HTMLButtonElement,
): Promise<void> {
  let label = "Copied";
  try {
    await win.navigator.clipboard.writeText(text);
  } catch {
    label = "Copy failed";
  }
  buttonEl.textContent = label;
  win.setTimeout(() => {
    buttonEl.textContent = "Copy";
  }, COPY_LABEL_MS);
}

let activeHandle: ErrorPanelHandle | null = null;

export function installErrorPanel(
  win: Window & typeof globalThis,
): ErrorPanelHandle | null {
  if (activeHandle) return null;
  const doc = win.document;
  const log = new ErrorPanelLog();
  const els = createPanel(doc);
  const style = doc.createElement("style");
  style.textContent = PANEL_CSS;
  doc.head.appendChild(style);
  doc.body.appendChild(els.root);

  let expanded = false;
  const setExpanded = (open: boolean): void => {
    expanded = open;
    els.list.hidden = !open;
    els.fold.textContent = open ? "Hide" : "Show";
    if (open) els.list.scrollTop = els.list.scrollHeight;
  };

  const renderList = (): void => {
    els.title.textContent = `Errors · ${log.count()}`;
    const entries = log.snapshot();
    if (entries.length === 0) {
      const empty = doc.createElement("div");
      empty.className = "ep-empty";
      empty.textContent =
        "No errors yet. Keep this panel open if the game freezes.";
      els.list.replaceChildren(empty);
      return;
    }
    const rows = entries.map((entry) => renderEntry(doc, entry));
    els.list.replaceChildren(...rows);
    els.list.scrollTop = els.list.scrollHeight;
  };

  renderList();
  const unsubscribe = log.subscribe(() => {
    if (log.count() > 0) setExpanded(true);
    renderList();
  });

  els.fold.addEventListener("click", () => {
    setExpanded(!expanded);
  });
  els.copy.addEventListener("click", () => {
    const text = log.snapshot().map(entryLabel).join("\n");
    void copyEntries(win, text, els.copy);
  });
  els.clear.addEventListener("click", () => {
    log.clear();
  });

  type DragState = {
    pointerId: number;
    startX: number;
    startY: number;
    startLeft: number;
    startTop: number;
  };
  let drag: DragState | null = null;
  const onDragStart = (event: PointerEvent): void => {
    if (event.button !== undefined && event.button !== 0) return;
    const rect = els.root.getBoundingClientRect();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
    };
    if (typeof els.drag.setPointerCapture === "function") {
      try {
        els.drag.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture can fail when the pointer is already gone.
      }
    }
    event.preventDefault();
  };
  const onDragMove = (event: PointerEvent): void => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    const rect = els.root.getBoundingClientRect();
    const maxLeft = Math.max(0, win.innerWidth - rect.width);
    const maxTop = Math.max(0, win.innerHeight - rect.height);
    const left = Math.min(
      maxLeft,
      Math.max(0, drag.startLeft + event.clientX - drag.startX),
    );
    const top = Math.min(
      maxTop,
      Math.max(0, drag.startTop + event.clientY - drag.startY),
    );
    els.root.style.left = `${left}px`;
    els.root.style.top = `${top}px`;
    els.root.style.right = "auto";
    els.root.style.bottom = "auto";
  };
  const onDragEnd = (event: PointerEvent): void => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag = null;
  };
  els.drag.addEventListener("pointerdown", onDragStart);
  win.addEventListener("pointermove", onDragMove);
  win.addEventListener("pointerup", onDragEnd);
  win.addEventListener("pointercancel", onDragEnd);

  const consoleObj = win.console;
  const originalError = consoleObj.error;
  const originalWarn = consoleObj.warn;
  const capture =
    (level: ErrorPanelLevel, original: (...args: unknown[]) => void) =>
    (...args: unknown[]): void => {
      try {
        log.add(level, formatConsoleArgs(args));
      } catch {
        // The panel must never break the call that logged.
      }
      original.apply(consoleObj, args);
    };
  consoleObj.error = capture("error", originalError);
  consoleObj.warn = capture("warn", originalWarn);

  const onWindowError = (event: ErrorEvent): void => {
    log.add(
      "error",
      `Uncaught: ${formatErrorArg(event.error ?? event.message)}`,
    );
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    log.add("error", `Unhandled rejection: ${formatErrorArg(event.reason)}`);
  };
  win.addEventListener("error", onWindowError);
  win.addEventListener("unhandledrejection", onRejection);

  let lastTick = Date.now();
  const onVisibility = (): void => {
    lastTick = Date.now();
  };
  doc.addEventListener("visibilitychange", onVisibility);
  const tick = (): void => {
    const now = Date.now();
    const gap = now - lastTick;
    lastTick = now;
    if (!doc.hidden && gap >= STALL_THRESHOLD_MS) {
      log.add("stall", `Main thread stalled for ${(gap / 1000).toFixed(1)} s`);
    }
    els.alive.textContent = `alive ${clockLabel()}`;
  };
  const heartbeat = win.setInterval(tick, HEARTBEAT_MS);

  const handle: ErrorPanelHandle = {
    restore: () => {
      win.clearInterval(heartbeat);
      doc.removeEventListener("visibilitychange", onVisibility);
      win.removeEventListener("error", onWindowError);
      win.removeEventListener("unhandledrejection", onRejection);
      win.removeEventListener("pointermove", onDragMove);
      win.removeEventListener("pointerup", onDragEnd);
      win.removeEventListener("pointercancel", onDragEnd);
      unsubscribe();
      consoleObj.error = originalError;
      consoleObj.warn = originalWarn;
      style.remove();
      els.root.remove();
      activeHandle = null;
    },
  };
  activeHandle = handle;
  return handle;
}

/** Clear the one-shot install guard so tests (and a shared worker) start clean. */
export function resetErrorPanelForTests(): void {
  activeHandle?.restore();
  activeHandle = null;
}
