import {
  type NetworkRequest,
  NetworkRequestTracker,
} from "./networkDebugTracker";

/**
 * `?netdebug=1` network overlay: lists the fetches and XHRs in flight (the
 * Phaser loader fetches every asset over XHR) with their progress, plus the
 * ones that finished or failed in the last few seconds.
 *
 * Loaded lazily from `bootstrap.ts` only when the flag is set, so with the
 * flag off nothing here is downloaded, `fetch` / XHR are not patched and no
 * DOM is created.
 */

export const NETWORK_DEBUG_OVERLAY_ID = "network-debug-overlay";

const REFRESH_MS = 200;
const MAX_ROWS = 14;

/** Short label for a request URL: the last path segment, plus its query if short. */
export function shortRequestName(url: string, base?: string): string {
  try {
    const parsed = new URL(url, base ?? "http://localhost/");
    const segments = parsed.pathname.split("/").filter(Boolean);
    const last = segments.length > 0 ? segments[segments.length - 1]! : "/";
    // Many sprite sheets share names like `walk.png`; keep the folder so rows
    // can be told apart.
    const parent =
      segments.length > 1 ? `${segments[segments.length - 2]!}/` : "";
    const name = parent + last;
    const query =
      parsed.search.length > 1 && parsed.search.length <= 16
        ? parsed.search
        : "";
    return decodeURIComponent(name) + query;
  } catch {
    return url;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatElapsed(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

/** Progress as a 0..1 fraction, or `null` when the total size is unknown. */
export function progressFraction(req: NetworkRequest): number | null {
  if (req.status === "done") return 1;
  if (req.total === null || req.total <= 0) return null;
  return Math.min(1, req.loaded / req.total);
}

export interface NetworkRowText {
  name: string;
  detail: string;
  state: NetworkRequest["status"];
  /** 0..1, or `null` for indeterminate. */
  fraction: number | null;
}

export function describeRequest(
  req: NetworkRequest,
  now: number,
  base?: string,
): NetworkRowText {
  const end = req.endedAt ?? now;
  const elapsed = formatElapsed(end - req.startedAt);
  const fraction = progressFraction(req);
  let detail: string;
  if (req.status === "failed") {
    detail = `${req.error ?? "failed"} · ${elapsed}`;
  } else if (req.status === "done") {
    const size = req.loaded > 0 ? `${formatBytes(req.loaded)} · ` : "";
    detail = `done · ${size}${elapsed}`;
  } else if (req.total !== null && req.total > 0) {
    const pct = Math.floor((fraction ?? 0) * 100);
    detail = `${pct}% · ${formatBytes(req.loaded)}/${formatBytes(req.total)} · ${elapsed}`;
  } else if (req.loaded > 0) {
    detail = `${formatBytes(req.loaded)} · ${elapsed}`;
  } else {
    detail = `waiting · ${elapsed}`;
  }
  return {
    name: shortRequestName(req.url, base),
    detail,
    state: req.status,
    fraction,
  };
}

function contentLength(headers: Headers): number | null {
  // A compressed body is decoded as it streams, so Content-Length (the
  // encoded size) would not match the bytes read.
  const encoding = headers.get("content-encoding");
  if (encoding && encoding !== "identity") return null;
  const raw = headers.get("content-length");
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function fetchTarget(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
): { url: string; method: string } {
  if (typeof input === "string") {
    return { url: input, method: init?.method ?? "GET" };
  }
  if (input instanceof URL) {
    return { url: input.href, method: init?.method ?? "GET" };
  }
  return { url: input.url, method: init?.method ?? input.method ?? "GET" };
}

/**
 * Wraps the response body so bytes are counted as the caller reads them. The
 * response keeps its status, headers and URL.
 */
function trackFetchBody(
  tracker: NetworkRequestTracker,
  id: number,
  response: Response,
): Response {
  const body = response.body;
  if (!body) {
    if (response.ok) tracker.done(id, response.status);
    else tracker.fail(id, `HTTP ${response.status}`);
    return response;
  }
  const reader = body.getReader();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          if (response.ok) tracker.done(id, response.status);
          else tracker.fail(id, `HTTP ${response.status}`);
          controller.close();
          return;
        }
        tracker.progress(
          id,
          currentLoaded(tracker, id) + value.byteLength,
          null,
        );
        controller.enqueue(value);
      } catch (err) {
        tracker.fail(id, errorLabel(err));
        controller.error(err);
      }
    },
    cancel(reason) {
      tracker.fail(id, "aborted");
      return reader.cancel(reason);
    },
  });
  const wrapped = new Response(stream, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
  try {
    Object.defineProperty(wrapped, "url", { value: response.url });
    Object.defineProperty(wrapped, "redirected", {
      value: response.redirected,
    });
    Object.defineProperty(wrapped, "type", { value: response.type });
  } catch {
    // Non-configurable in some engines: the body is still tracked.
  }
  return wrapped;
}

function currentLoaded(tracker: NetworkRequestTracker, id: number): number {
  for (const req of tracker.snapshot()) {
    if (req.id === id) return req.loaded;
  }
  return 0;
}

function errorLabel(err: unknown): string {
  if (err instanceof Error) {
    return err.name === "AbortError"
      ? "aborted"
      : err.message || "network error";
  }
  return "network error";
}

export function installFetchTracking(
  tracker: NetworkRequestTracker,
  target: { fetch: typeof fetch },
): void {
  const original = target.fetch;
  target.fetch = async function trackedFetch(
    this: unknown,
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const { url, method } = fetchTarget(input, init);
    const id = tracker.start("fetch", method, url);
    let response: Response;
    try {
      response = await original.call(target, input, init);
    } catch (err) {
      tracker.fail(id, errorLabel(err));
      throw err;
    }
    tracker.headers(id, response.status, contentLength(response.headers));
    try {
      return trackFetchBody(tracker, id, response);
    } catch {
      // Streaming not supported: fall back to the untouched response.
      if (response.ok) tracker.done(id, response.status);
      else tracker.fail(id, `HTTP ${response.status}`);
      return response;
    }
  } as typeof fetch;
}

interface XhrMeta {
  method: string;
  url: string;
}

export function installXhrTracking(
  tracker: NetworkRequestTracker,
  XhrClass: typeof XMLHttpRequest,
): void {
  const proto = XhrClass.prototype;
  const originalOpen = proto.open;
  const originalSend = proto.send;
  const meta = new WeakMap<XMLHttpRequest, XhrMeta>();

  proto.open = function trackedOpen(
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    ...rest: unknown[]
  ): void {
    meta.set(this, { method, url: String(url) });
    (originalOpen as (...args: unknown[]) => void).call(
      this,
      method,
      url,
      ...rest,
    );
  } as typeof proto.open;

  proto.send = function trackedSend(
    this: XMLHttpRequest,
    body?: Document | XMLHttpRequestBodyInit | null,
  ): void {
    const info = meta.get(this);
    if (info) {
      const id = tracker.start("xhr", info.method, info.url);
      attachXhrListeners(tracker, this, id);
    }
    originalSend.call(this, body ?? null);
  };

  // Patching is permanent for the page; the flag decides whether it happens.
}

function attachXhrListeners(
  tracker: NetworkRequestTracker,
  xhr: XMLHttpRequest,
  id: number,
): void {
  xhr.addEventListener("readystatechange", () => {
    if (xhr.readyState === 2) {
      tracker.headers(id, xhr.status, xhrTotal(xhr));
    }
  });
  xhr.addEventListener("progress", (event: ProgressEvent) => {
    tracker.progress(
      id,
      event.loaded,
      event.lengthComputable ? event.total : null,
    );
  });
  xhr.addEventListener("load", () => {
    const size = xhrLoadedSize(xhr);
    if (size !== null) tracker.progress(id, size, null);
    if (xhr.status >= 400) tracker.fail(id, `HTTP ${xhr.status}`);
    else tracker.done(id, xhr.status);
  });
  xhr.addEventListener("error", () => tracker.fail(id, "network error"));
  xhr.addEventListener("timeout", () => tracker.fail(id, "timeout"));
  xhr.addEventListener("abort", () => tracker.fail(id, "aborted"));
}

function xhrTotal(xhr: XMLHttpRequest): number | null {
  try {
    const raw = xhr.getResponseHeader("content-length");
    const encoding = xhr.getResponseHeader("content-encoding");
    if (encoding && encoding !== "identity") return null;
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function xhrLoadedSize(xhr: XMLHttpRequest): number | null {
  try {
    const res: unknown = xhr.response;
    if (res instanceof ArrayBuffer) return res.byteLength;
    if (typeof Blob !== "undefined" && res instanceof Blob) return res.size;
    if (typeof res === "string") return res.length;
  } catch {
    // response access can throw for some responseTypes before completion.
  }
  return null;
}

const OVERLAY_CSS = `
#${NETWORK_DEBUG_OVERLAY_ID}{position:fixed;top:4px;right:4px;z-index:2147483647;
max-width:min(420px,calc(100vw - 8px));min-width:240px;padding:6px 8px;
font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#e5e7eb;
background:rgba(10,12,16,.86);border:1px solid rgba(255,255,255,.18);
border-radius:6px;pointer-events:none;white-space:nowrap}
#${NETWORK_DEBUG_OVERLAY_ID} .nd-head{font-weight:700;margin-bottom:3px;color:#fde68a}
#${NETWORK_DEBUG_OVERLAY_ID} .nd-row{display:grid;grid-template-columns:1fr auto;gap:0 8px;margin-top:2px}
#${NETWORK_DEBUG_OVERLAY_ID} .nd-name{overflow:hidden;text-overflow:ellipsis}
#${NETWORK_DEBUG_OVERLAY_ID} .nd-bar{grid-column:1/3;height:3px;background:rgba(255,255,255,.14);border-radius:2px;overflow:hidden}
#${NETWORK_DEBUG_OVERLAY_ID} .nd-fill{height:100%;background:#38bdf8}
#${NETWORK_DEBUG_OVERLAY_ID} .nd-indet .nd-fill{width:30%;animation:nd-slide 1s linear infinite}
#${NETWORK_DEBUG_OVERLAY_ID} .nd-done{color:#86efac}
#${NETWORK_DEBUG_OVERLAY_ID} .nd-done .nd-fill{background:#22c55e}
#${NETWORK_DEBUG_OVERLAY_ID} .nd-failed{color:#fca5a5}
#${NETWORK_DEBUG_OVERLAY_ID} .nd-failed .nd-fill{background:#ef4444}
@keyframes nd-slide{from{margin-left:-30%}to{margin-left:100%}}
`;

export function renderNetworkOverlay(
  root: HTMLElement,
  requests: readonly NetworkRequest[],
  now: number,
  doc: Document,
  base?: string,
): void {
  const active = requests.filter((r) => r.status === "loading").length;
  const failed = requests.filter((r) => r.status === "failed").length;
  root.textContent = "";
  const head = doc.createElement("div");
  head.className = "nd-head";
  head.textContent = `Network debug · ${active} in flight${
    failed > 0 ? ` · ${failed} failed` : ""
  }`;
  root.appendChild(head);
  if (requests.length === 0) {
    const idle = doc.createElement("div");
    idle.textContent = "no requests";
    root.appendChild(idle);
    return;
  }
  for (const req of requests.slice(0, MAX_ROWS)) {
    const row = describeRequest(req, now, base);
    const el = doc.createElement("div");
    el.className = `nd-row nd-${row.state}${
      row.fraction === null && row.state === "loading" ? " nd-indet" : ""
    }`;
    el.title = req.url;
    const name = doc.createElement("span");
    name.className = "nd-name";
    name.textContent = `${req.kind === "xhr" ? "" : "[fetch] "}${row.name}`;
    const detail = doc.createElement("span");
    detail.textContent = row.detail;
    const bar = doc.createElement("div");
    bar.className = "nd-bar";
    const fill = doc.createElement("div");
    fill.className = "nd-fill";
    if (row.fraction !== null)
      fill.style.width = `${Math.round(row.fraction * 100)}%`;
    bar.appendChild(fill);
    el.append(name, detail, bar);
    root.appendChild(el);
  }
  if (requests.length > MAX_ROWS) {
    const more = doc.createElement("div");
    more.textContent = `… +${requests.length - MAX_ROWS} more`;
    root.appendChild(more);
  }
}

export function mountNetworkOverlay(
  tracker: NetworkRequestTracker,
  doc: Document,
): HTMLElement {
  doc.getElementById(NETWORK_DEBUG_OVERLAY_ID)?.remove();
  const style = doc.createElement("style");
  style.textContent = OVERLAY_CSS;
  doc.head.appendChild(style);
  const root = doc.createElement("div");
  root.id = NETWORK_DEBUG_OVERLAY_ID;
  root.setAttribute("aria-hidden", "true");
  doc.body.appendChild(root);
  const base = doc.baseURI;
  const draw = (): void =>
    renderNetworkOverlay(root, tracker.snapshot(), tracker.nowMs(), doc, base);
  draw();
  tracker.subscribe(draw);
  setInterval(draw, REFRESH_MS);
  return root;
}

let installed = false;

/** Clear the one-shot install guard so a shared worker can install again. */
export function resetNetworkDebugForTests(): void {
  installed = false;
}

/** Patches fetch and XHR and mounts the overlay. Safe to call twice. */
export function installNetworkDebug(
  win: Window & typeof globalThis = window,
): NetworkRequestTracker | null {
  if (installed) return null;
  installed = true;
  const tracker = new NetworkRequestTracker();
  installFetchTracking(tracker, win);
  if (typeof win.XMLHttpRequest === "function") {
    installXhrTracking(tracker, win.XMLHttpRequest);
  }
  const mount = (): void => {
    mountNetworkOverlay(tracker, win.document);
  };
  if (win.document.body) mount();
  else win.document.addEventListener("DOMContentLoaded", mount, { once: true });
  return tracker;
}
