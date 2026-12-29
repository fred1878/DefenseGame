// biome-ignore-all lint: historical PixelLab reference client kept for provenance
import {
  formatApiError,
  PIXELLAB_API_BASE,
  requirePixelLabToken,
  type FetchLike,
} from "./client.js";
import type { PixelLabErrorBody } from "./types.js";

export type CharacterDirection =
  | "south"
  | "south-east"
  | "east"
  | "north-east"
  | "north"
  | "north-west"
  | "west"
  | "south-west";

export type UsageInfo = {
  type?: string;
  usd?: number;
  generations?: number;
  credits?: number;
};

export type CreateCharacterAnimationRequest = {
  character_id: string;
  animation_name?: string;
  action_description?: string;
  template_action?: string;
  mode?: "skeleton-v3" | "v3" | "pixminimax" | "pro";
  template_animation_id?: string;
  directions?: CharacterDirection[];
  frame_count?: number;
  keep_first_frame?: boolean;
  enhance_prompt?: boolean;
  animation_group_id?: string;
};

export type CreateCharacterAnimationResponse = {
  background_job_ids: string[];
  directions: string[];
  animation_group_id?: string | null;
  status?: string;
  enhanced_prompt?: string | null;
  enhance_usage?: UsageInfo | null;
  note?: string | null;
};

export type BackgroundJobResponse = {
  id: string;
  status: string;
  created_at: string;
  usage?: UsageInfo | null;
  last_response?: Record<string, unknown> | null;
};

export type CreateCharacterStateRequest = {
  character_id: string;
  edit_description?: string;
  state_name?: string;
  override_frame_size?: { width: number; height: number };
  no_background?: boolean;
  use_color_palette_from_reference?: boolean;
  seed?: number;
};

export type CreateCharacterStateResponse = {
  usage?: UsageInfo | null;
  background_job_id: string;
  character_id: string;
  status?: string;
};

type ClientOptions = {
  apiToken?: string;
  fetchImpl?: FetchLike;
  baseUrl?: string;
};

async function readJsonBody(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { message: text.slice(0, 200) };
  }
}

async function assertOk(response: Response): Promise<void> {
  if (response.ok) return;
  const body = (await readJsonBody(response)) as PixelLabErrorBody;
  throw new Error(formatApiError(response.status, body));
}

function authHeaders(apiToken: string, json = true): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiToken}`,
    Accept: "application/json",
  };
  if (json) headers["Content-Type"] = "application/json";
  return headers;
}

export async function createCharacterAnimation(
  request: CreateCharacterAnimationRequest,
  options: ClientOptions = {},
): Promise<CreateCharacterAnimationResponse> {
  const apiToken = requirePixelLabToken(options.apiToken);
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = options.baseUrl ?? PIXELLAB_API_BASE;

  const response = await fetchImpl(`${baseUrl}/characters/animations`, {
    method: "POST",
    headers: authHeaders(apiToken),
    body: JSON.stringify({ async_mode: true, ...request }),
  });

  await assertOk(response);
  return (await readJsonBody(response)) as CreateCharacterAnimationResponse;
}

export async function createCharacterState(
  request: CreateCharacterStateRequest,
  options: ClientOptions = {},
): Promise<CreateCharacterStateResponse> {
  const apiToken = requirePixelLabToken(options.apiToken);
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = options.baseUrl ?? PIXELLAB_API_BASE;

  const response = await fetchImpl(`${baseUrl}/create-character-state`, {
    method: "POST",
    headers: authHeaders(apiToken),
    body: JSON.stringify(request),
  });

  await assertOk(response);
  return (await readJsonBody(response)) as CreateCharacterStateResponse;
}

export async function renameCharacterAnimation(
  characterId: string,
  animationGroupId: string,
  displayName: string,
  options: ClientOptions = {},
): Promise<unknown> {
  const apiToken = requirePixelLabToken(options.apiToken);
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = options.baseUrl ?? PIXELLAB_API_BASE;

  const response = await fetchImpl(
    `${baseUrl}/characters/${encodeURIComponent(characterId)}/animations/${encodeURIComponent(animationGroupId)}`,
    {
      method: "PATCH",
      headers: authHeaders(apiToken),
      body: JSON.stringify({ display_name: displayName }),
    },
  );

  await assertOk(response);
  return readJsonBody(response);
}

export async function deleteCharacterAnimation(
  characterId: string,
  animationGroupId: string,
  options: ClientOptions = {},
): Promise<unknown> {
  const apiToken = requirePixelLabToken(options.apiToken);
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = options.baseUrl ?? PIXELLAB_API_BASE;

  const response = await fetchImpl(
    `${baseUrl}/characters/${encodeURIComponent(characterId)}/animations/${encodeURIComponent(animationGroupId)}`,
    {
      method: "DELETE",
      headers: authHeaders(apiToken, false),
    },
  );

  await assertOk(response);
  return readJsonBody(response);
}

export async function getBackgroundJob(
  jobId: string,
  options: ClientOptions = {},
): Promise<BackgroundJobResponse> {
  const apiToken = requirePixelLabToken(options.apiToken);
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = options.baseUrl ?? PIXELLAB_API_BASE;

  const response = await fetchImpl(
    `${baseUrl}/background-jobs/${encodeURIComponent(jobId)}`,
    {
      method: "GET",
      headers: authHeaders(apiToken, false),
    },
  );

  await assertOk(response);
  return (await readJsonBody(response)) as BackgroundJobResponse;
}

export async function pollBackgroundJobs(
  jobIds: string[],
  options: ClientOptions & {
    intervalMs?: number;
    maxAttempts?: number;
    label?: string;
    onPoll?: (jobs: BackgroundJobResponse[], attempt: number) => void;
  } = {},
): Promise<BackgroundJobResponse[]> {
  const intervalMs = options.intervalMs ?? 5000;
  const maxAttempts = options.maxAttempts ?? 240;
  const label = options.label ?? "animation";
  const terminalFailure = new Set(["failed", "cancelled", "canceled"]);

  let jobs: BackgroundJobResponse[] = [];
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    jobs = await Promise.all(
      jobIds.map((id) =>
        getBackgroundJob(id, {
          apiToken: options.apiToken,
          fetchImpl: options.fetchImpl,
          baseUrl: options.baseUrl,
        }),
      ),
    );
    options.onPoll?.(jobs, attempt);
    const failed = jobs.find((j) =>
      terminalFailure.has((j.status ?? "").toLowerCase()),
    );
    if (failed) {
      throw new Error(
        `PixelLab ${label} job ${failed.id} failed: ${JSON.stringify(failed.last_response ?? {}).slice(0, 500)}`,
      );
    }
    if (jobs.every((j) => (j.status ?? "").toLowerCase() === "completed")) {
      return jobs;
    }
    if (attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }

  const pending = jobs
    .filter((j) => (j.status ?? "").toLowerCase() !== "completed")
    .map((j) => `${j.id}:${j.status}`);
  throw new Error(
    `Timed out waiting for PixelLab ${label} jobs after ${maxAttempts} attempts (${pending.join(", ")})`,
  );
}

export type BalanceResponse = {
  credits?: { type?: string; usd?: number };
  subscription?: {
    type?: string;
    status?: string;
    plan?: string;
    generations?: number;
    total?: number;
  };
};

export async function getBalance(
  options: ClientOptions = {},
): Promise<BalanceResponse> {
  const apiToken = requirePixelLabToken(options.apiToken);
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = options.baseUrl ?? PIXELLAB_API_BASE;

  const response = await fetchImpl(`${baseUrl}/balance`, {
    method: "GET",
    headers: authHeaders(apiToken, false),
  });

  await assertOk(response);
  return (await readJsonBody(response)) as BalanceResponse;
}
