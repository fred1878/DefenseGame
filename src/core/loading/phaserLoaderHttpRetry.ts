import type Phaser from "phaser";
import {
  HTTP_LOAD_ATTEMPTS,
  bustUrlForRetry,
  httpRetryDelayMs,
  isRetryableHttpStatus,
  waitMs,
} from "./httpRetry";

export type LoaderFile = {
  url: string;
  xhrLoader?: XMLHttpRequest | null;
  resetXHR?: () => void;
  load: () => void;
  __httpRetryLeft?: number;
};

let installed = false;

/** Image-tag loads have no xhr status; network drops are still worth retrying. */
export function shouldRetryLoaderFile(file: LoaderFile): boolean {
  const status = file.xhrLoader?.status;
  if (status === undefined || status === 0) return true;
  return isRetryableHttpStatus(status);
}

export function scheduleLoaderFileRetry(file: LoaderFile): boolean {
  if (file.__httpRetryLeft === undefined) {
    file.__httpRetryLeft = HTTP_LOAD_ATTEMPTS - 1;
  }
  const left = file.__httpRetryLeft;
  if (left <= 0) return false;
  file.__httpRetryLeft = left - 1;
  file.resetXHR?.();
  const attempt = HTTP_LOAD_ATTEMPTS - file.__httpRetryLeft;
  file.url = bustUrlForRetry(file.url, attempt);
  void waitMs(httpRetryDelayMs(attempt)).then(() => file.load());
  return true;
}

/**
 * Phaser retries only network `onerror`, not HTTP 5xx/429, and the jsdom
 * harness loads images with `HTMLImageElement` where failures look like
 * opaque errors. Retry from `nextFile` so both paths share backoff + cache bust.
 */
export function installPhaserLoaderHttpRetry(
  PhaserRuntime: typeof Phaser,
): void {
  if (installed) return;
  const proto = PhaserRuntime.Loader?.LoaderPlugin?.prototype as unknown as
    | {
        nextFile: (file: LoaderFile, success: boolean) => void;
      }
    | undefined;
  if (!proto?.nextFile) return;
  installed = true;

  const originalNextFile = proto.nextFile;
  proto.nextFile = function patchedNextFile(
    this: Phaser.Loader.LoaderPlugin,
    file: LoaderFile,
    success: boolean,
  ): void {
    if (
      !success &&
      shouldRetryLoaderFile(file) &&
      scheduleLoaderFileRetry(file)
    ) {
      return;
    }
    if (success) delete file.__httpRetryLeft;
    originalNextFile.call(this, file, success);
  };
}

/** Clear the install guard for unit tests. */
export function resetPhaserLoaderHttpRetryForTests(): void {
  installed = false;
}
