/**
 * A small on-screen error panel, on by default for players and phone testers.
 *
 * Captures `console.error`, `console.warn`, uncaught errors and unhandled
 * promise rejections into a plain DOM overlay. The overlay does not depend on
 * Phaser or the game loop, so its last lines stay readable when the game
 * freezes. A heartbeat row also records a main-thread stall when it ends.
 *
 * The log is kept in `sessionStorage` so entries survive a reload. The panel
 * can be dragged by its handle and closed to a corner button.
 *
 * Loaded lazily from `bootstrap.ts`. `?errpanel=0` (or `false` / `off`) turns
 * it off: then none of this code is downloaded, console is not patched and no
 * DOM is made.
 */

import { getEmbeddedBuildId } from "../buildId";

export const ERROR_PANEL_ID = "error-panel-overlay";
export const ERROR_PANEL_REOPEN_ID = `${ERROR_PANEL_ID}-reopen`;
export const ERROR_PANEL_STORAGE_KEY = "defensegame-error-panel";
export const ERROR_PANEL_POSITION_KEY = `${ERROR_PANEL_STORAGE_KEY}-position`;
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
  private readonly items: ErrorPanelEntry[];
  private readonly listeners = new Set<() => void>();

  constructor(entries: readonly ErrorPanelEntry[] = []) {
    this.items = entries.map((entry) => ({ ...entry }));
  }

  add(level: ErrorPanelLevel, text: string): void {
    const body = clipText(text);
    const full = text.trim();
    const existing = this.items.find(
      (entry) => entry.level === level && entry.text === body,
    );
    if (existing) {
      existing.count += 1;
      existing.time = clockLabel();
      existing.fullText = full;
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
#${ERROR_PANEL_ID}[hidden],#${ERROR_PANEL_ID} [hidden],#${ERROR_PANEL_REOPEN_ID}[hidden]{display:none}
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
#${ERROR_PANEL_REOPEN_ID}{position:fixed;top:calc(6px + env(safe-area-inset-top,0px));right:6px;z-index:2147483647;pointer-events:auto;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;color:#fca5a5;background:rgba(10,12,16,.92);border:1px solid rgba(255,255,255,.25);border-radius:6px;padding:4px 10px;min-height:28px;cursor:pointer}
`;

interface PanelElements {
  root: HTMLDivElement;
  reopen: HTMLButtonElement;
  drag: HTMLSpanElement;
  close: HTMLButtonElement;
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
  const close = button(doc, "×", "ep-close");
  close.setAttribute("aria-label", "Close error panel");
  close.title = "Close";
  head.append(drag, title, copy, clear, fold, close);
  const list = doc.createElement("div");
  list.className = "ep-list";
  list.hidden = true;
  const alive = doc.createElement("div");
  alive.className = "ep-alive";
  alive.textContent = `alive ${clockLabel()}`;
  root.append(head, list, alive);
  const reopen = button(doc, "Errors · 0", "ep-reopen");
  reopen.id = ERROR_PANEL_REOPEN_ID;
  reopen.hidden = true;
  reopen.title = "Open error panel";
  return { root, reopen, drag, close, title, copy, clear, fold, list, alive };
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

function formatReport(
  win: Window & typeof globalThis,
  entries: readonly ErrorPanelEntry[],
): string {
  return [
    "DefenseGame error panel",
    `Build: ${getEmbeddedBuildId()}`,
    `URL: ${win.location.href}`,
    `Browser: ${win.navigator.userAgent}`,
    ...entries.map(entryLabel),
  ].join("\n");
}

function loadEntries(win: Window & typeof globalThis): ErrorPanelEntry[] {
  try {
    const raw = win.sessionStorage.getItem(ERROR_PANEL_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ErrorPanelEntry[]) : [];
  } catch {
    return [];
  }
}

function saveEntries(
  win: Window & typeof globalThis,
  entries: readonly ErrorPanelEntry[],
): void {
  try {
    win.sessionStorage.setItem(
      ERROR_PANEL_STORAGE_KEY,
      JSON.stringify(entries),
    );
  } catch {
    // Blocked or full storage: the panel still works for this page load.
  }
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

type PanelPosition = { left: number; top: number };
let savedPosition: PanelPosition | null = null;
let activeHandle: ErrorPanelHandle | null = null;

function loadPosition(win: Window & typeof globalThis): PanelPosition | null {
  try {
    const raw = win.sessionStorage.getItem(ERROR_PANEL_POSITION_KEY);
    if (!raw) return null;
    const [leftRaw, topRaw] = raw.split(",");
    const left = Number(leftRaw);
    const top = Number(topRaw);
    return Number.isFinite(left) && Number.isFinite(top) ? { left, top } : null;
  } catch {
    return null;
  }
}

function savePosition(
  win: Window & typeof globalThis,
  position: PanelPosition,
): void {
  try {
    win.sessionStorage.setItem(
      ERROR_PANEL_POSITION_KEY,
      `${position.left},${position.top}`,
    );
  } catch {
    // Blocked or full storage: the panel still moves for this page load.
  }
}

function installDrag(
  win: Window & typeof globalThis,
  root: HTMLElement,
  handle: HTMLElement,
): () => void {
  type DragState = {
    pointerId: number;
    startX: number;
    startY: number;
    startLeft: number;
    startTop: number;
  };
  let drag: DragState | null = null;
  const applyPosition = (left: number, top: number): void => {
    const rect = root.getBoundingClientRect();
    const maxLeft = Math.max(0, win.innerWidth - rect.width);
    const maxTop = Math.max(0, win.innerHeight - rect.height);
    const clamped = {
      left: Math.min(maxLeft, Math.max(0, left)),
      top: Math.min(maxTop, Math.max(0, top)),
    };
    savedPosition = clamped;
    savePosition(win, clamped);
    root.style.left = `${clamped.left}px`;
    root.style.top = `${clamped.top}px`;
    root.style.right = "auto";
    root.style.bottom = "auto";
  };
  // Put the panel where the player last left it, clamped to this viewport.
  const initial = savedPosition ?? loadPosition(win);
  if (initial) applyPosition(initial.left, initial.top);
  const onResize = (): void => {
    if (savedPosition) applyPosition(savedPosition.left, savedPosition.top);
  };
  const onDragStart = (event: PointerEvent): void => {
    if (event.button !== undefined && event.button !== 0) return;
    const rect = root.getBoundingClientRect();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
    };
    if (typeof handle.setPointerCapture === "function") {
      try {
        handle.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture can fail when the pointer is already gone.
      }
    }
    event.preventDefault();
  };
  const onDragMove = (event: PointerEvent): void => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    applyPosition(
      drag.startLeft + event.clientX - drag.startX,
      drag.startTop + event.clientY - drag.startY,
    );
  };
  const onDragEnd = (event: PointerEvent): void => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag = null;
  };
  handle.addEventListener("pointerdown", onDragStart);
  win.addEventListener("pointermove", onDragMove);
  win.addEventListener("pointerup", onDragEnd);
  win.addEventListener("pointercancel", onDragEnd);
  win.addEventListener("resize", onResize);
  return () => {
    win.removeEventListener("pointermove", onDragMove);
    win.removeEventListener("pointerup", onDragEnd);
    win.removeEventListener("pointercancel", onDragEnd);
    win.removeEventListener("resize", onResize);
  };
}

export function installErrorPanel(
  win: Window & typeof globalThis,
): ErrorPanelHandle | null {
  if (activeHandle) return null;
  const doc = win.document;
  const log = new ErrorPanelLog(loadEntries(win));
  const els = createPanel(doc);
  const style = doc.createElement("style");
  style.textContent = PANEL_CSS;
  doc.head.appendChild(style);
  doc.body.append(els.root, els.reopen);

  let expanded = false;
  const setExpanded = (open: boolean): void => {
    expanded = open;
    els.list.hidden = !open;
    els.fold.textContent = open ? "Hide" : "Show";
    if (open) els.list.scrollTop = els.list.scrollHeight;
  };
  const setClosed = (closed: boolean): void => {
    els.root.hidden = closed;
    els.reopen.hidden = !closed;
  };

  const renderList = (): void => {
    const total = log.count();
    els.title.textContent = `Errors · ${total}`;
    els.reopen.textContent = `Errors · ${total}`;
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
  if (log.count() > 0) setExpanded(true);
  const unsubscribe = log.subscribe(() => {
    saveEntries(win, log.snapshot());
    if (log.count() > 0) setExpanded(true);
    renderList();
  });

  els.fold.addEventListener("click", () => {
    setExpanded(!expanded);
  });
  els.copy.addEventListener("click", () => {
    void copyEntries(win, formatReport(win, log.snapshot()), els.copy);
  });
  els.clear.addEventListener("click", () => {
    log.clear();
  });
  els.close.addEventListener("click", () => {
    setClosed(true);
  });
  els.reopen.addEventListener("click", () => {
    setClosed(false);
  });

  const stopDrag = installDrag(win, els.root, els.drag);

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
    try {
      log.add(
        "error",
        `Uncaught: ${formatErrorArg(event.error ?? event.message)}`,
      );
    } catch {
      // The panel must never break the error path it watches.
    }
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    try {
      log.add("error", `Unhandled rejection: ${formatErrorArg(event.reason)}`);
    } catch {
      // Same guard for a failed promise.
    }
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
      stopDrag();
      unsubscribe();
      consoleObj.error = originalError;
      consoleObj.warn = originalWarn;
      style.remove();
      els.reopen.remove();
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
  savedPosition = null;
}
