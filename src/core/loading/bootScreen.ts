/**
 * Early boot screen: plain DOM, no Phaser. If the app chunk or Phaser fails to
 * load, or the loading splash just sits there, the player gets a message and a
 * Reload button instead of a "Loading…" line that never changes.
 */
import { isBenignRuntimeError } from "./runtimeErrorWatch";

/** How long the splash may sit unchanged before it offers a Reload button. */
export const BOOT_SLOW_MS = 20_000;

const SPLASH_ID = "loading-splash";
const NOTICE_CLASS = "boot-notice";
const ERROR_TITLE = "The game could not start.";
const ERROR_HINT = "Check your connection, then reload.";
const SLOW_HINT =
  "This is taking longer than usual. Check your connection, or reload.";

export type BootWatch = {
  /** Show the error screen for a failed boot attempt (only the first time). */
  fail: (error: unknown) => void;
  /** Stop watching without touching the splash. */
  dismiss: () => void;
};

let activeWatch: BootWatch | null = null;

function splashElement(): HTMLElement | null {
  return document.getElementById(SPLASH_ID);
}

function noticeLine(className: string, text: string): HTMLParagraphElement {
  const line = document.createElement("p");
  line.className = className;
  line.textContent = text;
  return line;
}

function reloadButton(reload: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "boot-notice__reload";
  button.textContent = "Reload";
  button.addEventListener("click", reload);
  return button;
}

function renderBootError(
  splash: HTMLElement,
  error: unknown,
  reload: () => void,
): void {
  console.error("Game failed to start", error);
  splash.classList.add(NOTICE_CLASS);
  splash.replaceChildren(
    noticeLine("boot-notice__title", ERROR_TITLE),
    noticeLine("boot-notice__hint", ERROR_HINT),
    reloadButton(reload),
  );
}

function renderBootSlow(splash: HTMLElement, reload: () => void): void {
  splash.classList.add(NOTICE_CLASS);
  const slow = document.createElement("div");
  slow.className = "boot-notice__slow";
  slow.append(noticeLine("boot-notice__hint", SLOW_HINT), reloadButton(reload));
  splash.append(slow);
}

function createBootWatch(reload: () => void): BootWatch {
  let failed = false;
  let dismissed = false;
  let slowTimer: ReturnType<typeof setTimeout> | undefined;

  function stop(): void {
    if (slowTimer !== undefined) {
      clearTimeout(slowTimer);
      slowTimer = undefined;
    }
    window.removeEventListener("error", onWindowError);
    window.removeEventListener("unhandledrejection", onWindowRejection);
  }

  function fail(error: unknown): void {
    if (failed || dismissed) return;
    const splash = splashElement();
    if (!splash) return;
    failed = true;
    stop();
    renderBootError(splash, error, reload);
  }

  function onWindowError(event: ErrorEvent): void {
    const error = event.error ?? event.message;
    if (isBenignRuntimeError(error)) return;
    event.preventDefault();
    fail(error);
  }

  function onWindowRejection(event: PromiseRejectionEvent): void {
    if (isBenignRuntimeError(event.reason)) return;
    event.preventDefault();
    fail(event.reason);
  }

  window.addEventListener("error", onWindowError);
  window.addEventListener("unhandledrejection", onWindowRejection);
  slowTimer = setTimeout(() => {
    slowTimer = undefined;
    const splash = splashElement();
    if (splash) renderBootSlow(splash, reload);
  }, BOOT_SLOW_MS);

  return {
    fail,
    dismiss: () => {
      dismissed = true;
      stop();
    },
  };
}

/**
 * Start watching the splash: failures (window error, unhandled rejection or a
 * direct `fail`) show the error screen once; a long wait adds the slow notice.
 * `reload` runs when the player taps the Reload button.
 */
export function installBootWatch(reload: () => void): BootWatch {
  activeWatch?.dismiss();
  const watch = createBootWatch(reload);
  activeWatch = watch;
  return watch;
}

/** The game is up (or the splash was removed): hide it and stop watching. */
export function dismissBootScreen(): void {
  activeWatch?.dismiss();
  activeWatch = null;
  document.getElementById(SPLASH_ID)?.remove();
}

/** Drop watchers between tests. */
export function resetBootScreenForTests(): void {
  activeWatch?.dismiss();
  activeWatch = null;
}
