/**
 * Browser noise that says nothing about a game fault: layout-loop notices and
 * opaque cross-origin "Script error." messages (the error details are hidden
 * by the browser). Neither should open the blocking error panel.
 */
const BENIGN_MESSAGES = [
  /^ResizeObserver loop (?:limit exceeded|completed with undelivered notifications)\.?$/i,
  /^Script error\.?$/,
];

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "";
}

/** True for browser noise that should not open the error panel. */
export function isBenignRuntimeError(error: unknown): boolean {
  const message = messageOf(error);
  return BENIGN_MESSAGES.some((pattern) => pattern.test(message));
}

export type RuntimeErrorWatch = {
  /** Stop listening for uncaught errors. */
  dispose: () => void;
};

/**
 * Listen for uncaught errors and unhandled promise rejections during play.
 * The callback runs at most once per session, and a throw inside it is
 * swallowed so the reporter can never loop into itself.
 */
export function installRuntimeErrorWatch(
  report: (error: unknown) => boolean | undefined,
): RuntimeErrorWatch {
  let reported = false;
  const reportOnce = (error: unknown): void => {
    if (reported || isBenignRuntimeError(error)) return;
    reported = true;
    try {
      // A reporter that returns false could not show the error yet (for
      // example, no active scene); keep listening for the next one.
      if (report(error) === false) reported = false;
    } catch (reportError) {
      console.error("Runtime error reporter failed", reportError);
    }
  };
  const onError = (event: ErrorEvent): void => {
    reportOnce(event.error ?? event.message);
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    reportOnce(event.reason);
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return {
    dispose: () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    },
  };
}
