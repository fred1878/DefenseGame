/**
 * Tracks in-flight network requests for the `?netdebug=1` overlay.
 *
 * Pure bookkeeping with an injected clock, so the overlay and the fetch / XHR
 * hooks stay thin and the logic is unit-testable without a browser.
 */

export type NetworkRequestKind = "fetch" | "xhr";

export type NetworkRequestStatus = "loading" | "done" | "failed";

export interface NetworkRequest {
  readonly id: number;
  readonly kind: NetworkRequestKind;
  readonly method: string;
  readonly url: string;
  readonly startedAt: number;
  loaded: number;
  /** Total bytes when the server declared them, otherwise `null`. */
  total: number | null;
  status: NetworkRequestStatus;
  /** HTTP status once the response headers arrived. */
  httpStatus: number | null;
  /** When the request settled (done or failed). */
  endedAt: number | null;
  /** Why it failed (HTTP status, "network error", "aborted", ...). */
  error: string | null;
}

/** How long a finished or failed request stays listed, so stalls and failures are easy to spot. */
export const SETTLED_VISIBLE_MS = 4_000;

/** Most rows the overlay lists; older settled rows drop first. */
export const MAX_TRACKED_REQUESTS = 200;

export class NetworkRequestTracker {
  private readonly requests = new Map<number, NetworkRequest>();
  private nextId = 1;
  private listeners = new Set<() => void>();
  private readonly now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  start(kind: NetworkRequestKind, method: string, url: string): number {
    const id = this.nextId++;
    this.requests.set(id, {
      id,
      kind,
      method: method.toUpperCase(),
      url,
      startedAt: this.now(),
      loaded: 0,
      total: null,
      status: "loading",
      httpStatus: null,
      endedAt: null,
      error: null,
    });
    this.trim();
    this.emit();
    return id;
  }

  /** Records the HTTP status as soon as the response headers are in. */
  headers(id: number, httpStatus: number, total: number | null): void {
    const req = this.requests.get(id);
    if (req?.status !== "loading") return;
    req.httpStatus = httpStatus;
    if (total !== null && total > 0) req.total = total;
    this.emit();
  }

  progress(id: number, loaded: number, total: number | null): void {
    const req = this.requests.get(id);
    if (req?.status !== "loading") return;
    req.loaded = Math.max(req.loaded, loaded);
    if (total !== null && total > 0) req.total = total;
    this.emit();
  }

  done(id: number, httpStatus: number | null = null): void {
    const req = this.requests.get(id);
    if (req?.status !== "loading") return;
    if (httpStatus !== null) req.httpStatus = httpStatus;
    // A 4xx/5xx response is a completed transfer but a failed request.
    const failed = req.httpStatus !== null && req.httpStatus >= 400;
    req.status = failed ? "failed" : "done";
    if (failed) req.error = `HTTP ${req.httpStatus}`;
    if (req.total === null && req.loaded > 0) req.total = req.loaded;
    req.endedAt = this.now();
    this.emit();
  }

  fail(id: number, error: string): void {
    const req = this.requests.get(id);
    if (req?.status !== "loading") return;
    req.status = "failed";
    req.error = error;
    req.endedAt = this.now();
    this.emit();
  }

  /** Requests to show: in flight first (oldest first), then recently settled. */
  snapshot(): NetworkRequest[] {
    const now = this.now();
    const active: NetworkRequest[] = [];
    const settled: NetworkRequest[] = [];
    for (const req of this.requests.values()) {
      if (req.status === "loading") {
        active.push(req);
      } else if (
        req.endedAt !== null &&
        now - req.endedAt <= SETTLED_VISIBLE_MS
      ) {
        settled.push(req);
      } else if (req.endedAt !== null) {
        this.requests.delete(req.id);
      }
    }
    settled.sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));
    return [...active, ...settled];
  }

  nowMs(): number {
    return this.now();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private trim(): void {
    if (this.requests.size <= MAX_TRACKED_REQUESTS) return;
    for (const req of this.requests.values()) {
      if (this.requests.size <= MAX_TRACKED_REQUESTS) break;
      if (req.status !== "loading") this.requests.delete(req.id);
    }
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}
