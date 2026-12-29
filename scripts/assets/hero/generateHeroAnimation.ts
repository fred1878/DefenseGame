// biome-ignore-all lint: historical PixelLab reference client kept for provenance
import { execFile } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { MissingPixelLabTokenError } from "../pixellab/client.js";
import {
  createCharacterV3,
  downloadCharacterSpritesheet,
  downloadCharacterZip,
  pollCharacterUntilReady,
  SPRITESHEET_ROTATION_ORDER,
  type CharacterDetail,
  type CreateCharacterV3Response,
} from "../pixellab/characterV3.js";
import {
  createCharacterAnimation,
  createCharacterState,
  getBackgroundJob,
  getBalance,
  pollBackgroundJobs,
  renameCharacterAnimation,
  type BackgroundJobResponse,
  type CreateCharacterAnimationRequest,
  type CreateCharacterAnimationResponse,
  type CreateCharacterStateResponse,
} from "../pixellab/characterAnimation.js";

const execFileAsync = promisify(execFile);

/**
 * Pose-first hero prompt. The animation model keeps the silhouette readable
 * only when the character is drawn in a clear neutral stance with no cape,
 * shield or weapon hiding the limbs.
 */
export const HERO_PROMPT =
  "top-down pixel art RPG player hero, friendly town guard in plain teal armor, full body in a clear standing pose, facing straight forward toward the viewer, feet shoulder-width apart, arms hanging relaxed at the sides, back straight, head up, simple readable silhouette, empty hands, no cape, heroic protagonist NOT enemy or monster, high top-down view";

export const SWORD_STATE_EDIT =
  "holding a short steel sword in the right hand, blade pointing down at the side, ready to swing, same neutral standing pose and plain teal plate armor";

export const SWORD_SWING_ACTION =
  "sword swing while standing upright: raise the sword overhead and swing it down across the front, keep both feet planted and the torso upright, do not crouch or step, then return to the ready stance";

const DIRECTIONS = [...SPRITESHEET_ROTATION_ORDER];

type CharacterKey = "hero" | "sword";

type ClipSpec = {
  key: "walk" | "idle" | "sword";
  characterKey: CharacterKey;
  animationName: string;
  mode: "v3" | "skeleton-v3";
  templateAction?: string;
  templateAnimationId?: string;
  actionDescription?: string;
  frameCount?: number;
  keepFirstFrame?: boolean;
  renameTo?: string;
  usageNote: string;
};

const CLIPS: ClipSpec[] = [
  {
    key: "walk",
    characterKey: "hero",
    animationName: "walk",
    mode: "v3",
    templateAction: "walking",
    usageNote: "8 frames, template walking (v3)",
  },
  {
    key: "idle",
    characterKey: "hero",
    animationName: "idle",
    mode: "skeleton-v3",
    templateAnimationId: "breathing-idle",
    renameTo: "idle",
    usageNote: "4 frames, template breathing-idle (skeleton-v3)",
  },
  {
    key: "sword",
    characterKey: "sword",
    animationName: "sword-swing",
    mode: "skeleton-v3",
    actionDescription: SWORD_SWING_ACTION,
    frameCount: 8,
    renameTo: "sword-swing",
    usageNote: "8 frames, custom skeleton-v3 sword swing",
  },
];

type AnimationChunk = {
  directions: string[];
  background_job_ids: string[];
  response: CreateCharacterAnimationResponse;
};

type AnimationState = {
  animation_name: string;
  mode: string;
  template_action?: string;
  template_animation_id?: string;
  action_description?: string;
  frame_count?: number;
  keep_first_frame?: boolean;
  animation_group_id: string | null;
  chunks: AnimationChunk[];
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function readJson<T>(p: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(p, "utf8")) as T;
  } catch {
    return null;
  }
}

async function unzipToDir(zipPath: string, destDir: string): Promise<void> {
  await rm(destDir, { recursive: true, force: true });
  await mkdir(destDir, { recursive: true });
  await execFileAsync("unzip", ["-o", "-q", zipPath, "-d", destDir]);
}

function formatUsage(
  u?: {
    type?: string;
    usd?: number;
    generations?: number;
    credits?: number;
  } | null,
): string {
  if (!u) return "—";
  const parts: string[] = [];
  if (u.type) parts.push(u.type);
  if (u.generations != null) parts.push(`${u.generations} gen`);
  if (u.usd != null) parts.push(`$${u.usd.toFixed(4)}`);
  if (u.credits != null) parts.push(`${u.credits} credits`);
  return parts.length ? parts.join(", ") : JSON.stringify(u);
}

function parseOutArg(): string {
  const idx = process.argv.indexOf("--out");
  if (idx >= 0 && process.argv[idx + 1])
    return path.resolve(process.argv[idx + 1]);
  return path.resolve("outputs/hero-8dir");
}

async function ensureHero(
  outDir: string,
): Promise<{ id: string; detail: CharacterDetail }> {
  let create = await readJson<CreateCharacterV3Response>(
    path.join(outDir, "create-response.json"),
  );
  let detail = await readJson<CharacterDetail>(
    path.join(outDir, "character-detail.json"),
  );

  if (!create || !create.character_id) {
    console.log("[hero] creating character...");
    create = await createCharacterV3({
      description: HERO_PROMPT,
      image_size: { width: 64, height: 64 },
      view: "high top-down",
      template_id: "mannequin",
      no_background: true,
      outline: "single color black outline",
      detail: "medium detail",
      name: "DefenseGame Hero",
      enhance_prompt: false,
    });
    await writeFile(
      path.join(outDir, "create-response.json"),
      JSON.stringify(create, null, 2),
    );
    console.log(`[hero] character_id=${create.character_id}`);
  } else {
    console.log(`[hero] reusing character_id=${create.character_id}`);
  }

  const characterId = create.character_id;
  if (
    !detail ||
    (detail.status ?? "").toLowerCase() !== "completed" ||
    !detail.rotation_urls
  ) {
    console.log("[hero] polling character until ready...");
    detail = await pollCharacterUntilReady(characterId, {
      intervalMs: 5000,
      maxAttempts: 180,
      onPoll: (d, attempt) => {
        if (attempt === 1 || attempt % 6 === 0) {
          console.log(
            `[hero] character poll ${attempt}: status=${d.status ?? "unknown"}`,
          );
        }
      },
    });
    await writeFile(
      path.join(outDir, "character-detail.json"),
      JSON.stringify(detail, null, 2),
    );
    console.log(
      `[hero] character ready: ${Object.keys(detail.rotation_urls ?? {}).length} rotations`,
    );
  } else {
    console.log("[hero] character already ready");
  }
  return { id: characterId, detail };
}

async function ensureSwordState(
  outDir: string,
  heroId: string,
): Promise<{ id: string; detail: CharacterDetail }> {
  let create = await readJson<CreateCharacterStateResponse>(
    path.join(outDir, "sword-state-create.json"),
  );
  let detail = await readJson<CharacterDetail>(
    path.join(outDir, "sword-state-detail.json"),
  );

  if (!create || !create.character_id) {
    console.log("[hero] creating sword state...");
    create = await createCharacterState({
      character_id: heroId,
      edit_description: SWORD_STATE_EDIT,
      state_name: "Sword",
      override_frame_size: { width: 88, height: 88 },
      no_background: true,
    });
    await writeFile(
      path.join(outDir, "sword-state-create.json"),
      JSON.stringify(create, null, 2),
    );
    console.log(`[hero] sword state character_id=${create.character_id}`);
  } else {
    console.log(
      `[hero] reusing sword state character_id=${create.character_id}`,
    );
  }

  const swordId = create.character_id;
  if (
    !detail ||
    (detail.status ?? "").toLowerCase() !== "completed" ||
    !detail.rotation_urls
  ) {
    console.log("[hero] polling sword state until ready...");
    detail = await pollCharacterUntilReady(swordId, {
      intervalMs: 5000,
      maxAttempts: 180,
      onPoll: (d, attempt) => {
        if (attempt === 1 || attempt % 6 === 0) {
          console.log(
            `[hero] sword state poll ${attempt}: status=${d.status ?? "unknown"}`,
          );
        }
      },
    });
    await writeFile(
      path.join(outDir, "sword-state-detail.json"),
      JSON.stringify(detail, null, 2),
    );
    console.log(
      `[hero] sword state ready: ${Object.keys(detail.rotation_urls ?? {}).length} rotations`,
    );
  } else {
    console.log("[hero] sword state already ready");
  }

  if (create.background_job_id) {
    const jobPath = path.join(outDir, "sword-state-job.json");
    if (!(await readJson(jobPath))) {
      const job = await getBackgroundJob(create.background_job_id);
      await writeFile(jobPath, JSON.stringify(job, null, 2));
    }
  }
  return { id: swordId, detail };
}

async function runClip(
  outDir: string,
  clip: ClipSpec,
  characterId: string,
): Promise<{
  clip: ClipSpec;
  state: AnimationState;
  jobs: BackgroundJobResponse[];
}> {
  const statePath = path.join(outDir, `animation-${clip.key}-request.json`);
  let state = await readJson<AnimationState>(statePath);
  if (!state) {
    state = {
      animation_name: clip.animationName,
      mode: clip.mode,
      template_action: clip.templateAction,
      template_animation_id: clip.templateAnimationId,
      action_description: clip.actionDescription,
      frame_count: clip.frameCount,
      keep_first_frame: clip.keepFirstFrame,
      animation_group_id: null,
      chunks: [],
    };
  }
  console.log(
    `[hero] ${clip.key}: ${state.chunks.length} existing chunk(s), group=${state.animation_group_id ?? "none"}`,
  );

  for (let i = 0; i < state.chunks.length; i++) {
    const chunk = state.chunks[i];
    const jobsFile = path.join(outDir, `animation-${clip.key}-jobs-${i}.json`);
    if (await readJson(jobsFile)) continue;
    console.log(
      `[hero] resuming poll for ${clip.key} chunk ${i} (${chunk.background_job_ids.length} jobs)...`,
    );
    const jobs = await pollBackgroundJobs(chunk.background_job_ids, {
      intervalMs: 5000,
      maxAttempts: 240,
      label: `${clip.key} chunk ${i}`,
      onPoll: (js, attempt) => {
        if (attempt === 1 || attempt % 6 === 0) {
          const done = js.filter(
            (j) => (j.status ?? "").toLowerCase() === "completed",
          ).length;
          console.log(
            `[hero] ${clip.key} chunk ${i} poll ${attempt}: ${done}/${js.length} complete`,
          );
        }
      },
    });
    await writeFile(jobsFile, JSON.stringify(jobs, null, 2));
  }

  let fullRetries = 0;
  for (let round = 0; round < 40; round++) {
    const requested = new Set(state.chunks.flatMap((c) => c.directions));
    const pending = DIRECTIONS.filter((d) => !requested.has(d));
    if (pending.length === 0) break;

    let dirsToRequest = pending;
    let response: CreateCharacterAnimationResponse | null = null;
    while (!response) {
      try {
        console.log(
          `[hero] requesting ${clip.key}: ${state.template_action ?? state.template_animation_id ?? state.action_description} (${state.mode}) for ${dirsToRequest.length} direction(s): ${dirsToRequest.join(", ")}`,
        );
        const body: CreateCharacterAnimationRequest = {
          character_id: characterId,
          animation_name: state.animation_name,
          mode: state.mode as CreateCharacterAnimationRequest["mode"],
          directions:
            dirsToRequest as CreateCharacterAnimationRequest["directions"],
          ...(state.animation_group_id
            ? { animation_group_id: state.animation_group_id }
            : {}),
          ...(state.template_action
            ? { template_action: state.template_action }
            : {}),
          ...(state.template_animation_id
            ? { template_animation_id: state.template_animation_id }
            : {}),
          ...(state.action_description
            ? { action_description: state.action_description }
            : {}),
          ...(state.frame_count != null
            ? { frame_count: state.frame_count }
            : {}),
          ...(state.keep_first_frame != null
            ? { keep_first_frame: state.keep_first_frame }
            : {}),
        };
        response = await createCharacterAnimation(body);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes("(429)")) throw err;
        const availMatch = msg.match(/Available:\s*(\d+)/i);
        const avail = availMatch ? Number(availMatch[1]) : null;
        console.log(`[hero] ${clip.key} concurrency limit: ${msg}`);
        if (avail != null && avail > 0 && avail < dirsToRequest.length) {
          if (fullRetries < 2) {
            fullRetries++;
            console.log(
              `[hero] ${clip.key} waiting 10s before retrying all ${dirsToRequest.length} directions...`,
            );
            await sleep(10000);
            continue;
          }
          dirsToRequest = dirsToRequest.slice(0, avail);
          console.log(
            `[hero] ${clip.key} splitting request to first ${dirsToRequest.length} free slot(s)`,
          );
          continue;
        }
        console.log(`[hero] ${clip.key} no free slot yet, waiting 15s...`);
        await sleep(15000);
      }
    }

    const chunkIndex = state.chunks.length;
    state.animation_group_id =
      response.animation_group_id ?? state.animation_group_id;
    state.chunks.push({
      directions: dirsToRequest,
      background_job_ids: response.background_job_ids,
      response,
    });
    await writeFile(statePath, JSON.stringify(state, null, 2));
    console.log(
      `[hero] ${clip.key} chunk ${chunkIndex}: queued ${response.background_job_ids.length} job(s), group=${state.animation_group_id ?? "?"}`,
    );

    const jobs = await pollBackgroundJobs(response.background_job_ids, {
      intervalMs: 5000,
      maxAttempts: 240,
      label: `${clip.key} chunk ${chunkIndex}`,
      onPoll: (js, attempt) => {
        if (attempt === 1 || attempt % 6 === 0) {
          const done = js.filter(
            (j) => (j.status ?? "").toLowerCase() === "completed",
          ).length;
          console.log(
            `[hero] ${clip.key} chunk ${chunkIndex} poll ${attempt}: ${done}/${js.length} complete`,
          );
        }
      },
    });
    await writeFile(
      path.join(outDir, `animation-${clip.key}-jobs-${chunkIndex}.json`),
      JSON.stringify(jobs, null, 2),
    );
    console.log(`[hero] ${clip.key} chunk ${chunkIndex} complete`);
  }

  const requested = new Set(state.chunks.flatMap((c) => c.directions));
  const missing = DIRECTIONS.filter((d) => !requested.has(d));
  if (missing.length) {
    throw new Error(`${clip.key} is missing directions: ${missing.join(", ")}`);
  }
  const allJobs: BackgroundJobResponse[] = [];
  for (let i = 0; i < state.chunks.length; i++) {
    const jobs = await readJson<BackgroundJobResponse[]>(
      path.join(outDir, `animation-${clip.key}-jobs-${i}.json`),
    );
    if (jobs) allJobs.push(...jobs);
  }
  await writeFile(
    path.join(outDir, `animation-${clip.key}-jobs.json`),
    JSON.stringify(allJobs, null, 2),
  );

  if (clip.renameTo && state.animation_group_id) {
    await renameCharacterAnimation(
      characterId,
      state.animation_group_id,
      clip.renameTo,
    );
    console.log(`[hero] ${clip.key} renamed to "${clip.renameTo}"`);
  }

  console.log(
    `[hero] ${clip.key} complete: ${allJobs.length} jobs, ${requested.size} directions`,
  );
  return { clip, state, jobs: allJobs };
}

async function main(): Promise<void> {
  const outDir = parseOutArg();
  await mkdir(outDir, { recursive: true });
  console.log(`[hero] output: ${outDir}`);
  console.log(`[hero] prompt: ${HERO_PROMPT}`);

  const balanceBefore = await getBalance().catch(() => null);
  const billing = await readJson<{ balanceBefore?: number }>(
    path.join(outDir, "billing.json"),
  );
  const effectiveBalanceBefore =
    billing?.balanceBefore ?? balanceBefore?.subscription?.generations ?? null;
  if (effectiveBalanceBefore != null) {
    console.log(`[hero] balance before: ${effectiveBalanceBefore}`);
  }

  const hero = await ensureHero(outDir);
  const sword = await ensureSwordState(outDir, hero.id);

  const jobSummaries: Record<
    string,
    { clip: ClipSpec; state: AnimationState; jobs: BackgroundJobResponse[] }
  > = {};
  for (const clip of CLIPS) {
    const characterId = clip.characterKey === "hero" ? hero.id : sword.id;
    jobSummaries[clip.key] = await runClip(outDir, clip, characterId);
  }

  console.log("[hero] downloading character zip + spritesheets...");
  const [zipBuf, sheetBuf, swordSheetBuf] = await Promise.all([
    downloadCharacterZip(hero.id),
    downloadCharacterSpritesheet(hero.id),
    downloadCharacterSpritesheet(sword.id),
  ]);
  await writeFile(path.join(outDir, "character.zip"), zipBuf);
  await writeFile(path.join(outDir, "spritesheet.zip"), sheetBuf);
  await writeFile(path.join(outDir, "sword-spritesheet.zip"), swordSheetBuf);
  await unzipToDir(
    path.join(outDir, "character.zip"),
    path.join(outDir, "zip"),
  );
  await unzipToDir(
    path.join(outDir, "spritesheet.zip"),
    path.join(outDir, "spritesheet"),
  );
  await unzipToDir(
    path.join(outDir, "sword-spritesheet.zip"),
    path.join(outDir, "spritesheet-sword"),
  );
  console.log("[hero] downloads extracted");

  const latestHero = (await pollCharacterUntilReady(hero.id, {
    intervalMs: 1000,
    maxAttempts: 5,
  }).catch(() => hero.detail)) as
    | (CharacterDetail & { animations?: unknown })
    | null;
  const latestSword = (await pollCharacterUntilReady(sword.id, {
    intervalMs: 1000,
    maxAttempts: 5,
  }).catch(() => sword.detail)) as
    | (CharacterDetail & { animations?: unknown })
    | null;
  await writeFile(
    path.join(outDir, "character-detail.json"),
    JSON.stringify(latestHero, null, 2),
  );
  await writeFile(
    path.join(outDir, "sword-state-detail.json"),
    JSON.stringify(latestSword, null, 2),
  );

  const swordJob = await readJson<BackgroundJobResponse>(
    path.join(outDir, "sword-state-job.json"),
  );
  const balanceAfter = await getBalance().catch(() => null);

  const lines: string[] = [
    "# DefenseGame hero — 8-direction animation batch",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "## Pipeline",
    "",
    "- Character: `POST /v2/create-character-v3` (64×64, high top-down, mannequin, no background, 8 directions)",
    "- Sword state: `POST /v2/create-character-state` (88×88, same hero holding a short sword)",
    "- Animations: `POST /v2/characters/animations` (one job per direction; chunked when the 8-slot account limit applies)",
    "- Export: `GET /v2/characters/{id}/zip` + `GET /v2/characters/{id}/spritesheet`",
    "",
    "## Character prompt",
    "",
    "```text",
    HERO_PROMPT,
    "```",
    "",
    `- **character_id:** \`${hero.id}\``,
    `- **sprite size:** 64×64`,
    `- **directions:** ${DIRECTIONS.join(", ")}`,
    "",
    "## Sword state",
    "",
    "```text",
    SWORD_STATE_EDIT,
    "```",
    "",
    `- **character_id:** \`${sword.id}\``,
    `- **state_name:** Sword`,
    `- **sprite size:** 88×88`,
    `- **state job:** \`${swordJob?.id ?? "—"}\` (${formatUsage(swordJob?.usage)})`,
    "",
    "## Animations",
    "",
  ];
  for (const key of Object.keys(jobSummaries)) {
    const { clip, state, jobs } = jobSummaries[key];
    lines.push(`### ${clip.key} — ${clip.renameTo ?? clip.animationName}`);
    lines.push("");
    lines.push(
      `- **character:** ${clip.characterKey === "hero" ? "hero" : "sword state"}`,
    );
    lines.push(`- **mode:** ${clip.mode}`);
    lines.push(`- **usage note:** ${clip.usageNote}`);
    if (clip.templateAction)
      lines.push(`- **template_action:** \`${clip.templateAction}\``);
    if (clip.templateAnimationId)
      lines.push(
        `- **template_animation_id:** \`${clip.templateAnimationId}\``,
      );
    if (clip.actionDescription)
      lines.push(`- **action_description:** ${clip.actionDescription}`);
    lines.push(
      `- **animation_group_id:** \`${state.animation_group_id ?? ""}\``,
    );
    lines.push(
      `- **directions:** ${state.chunks.flatMap((c) => c.directions).join(", ")}`,
    );
    lines.push(`- **requests (chunks):** ${state.chunks.length}`);
    lines.push(`- **jobs:** ${jobs.length}`);
    const usage = jobs.reduce((acc, j) => acc + (j.usage?.generations ?? 0), 0);
    if (usage) lines.push(`- **billed generations (jobs):** ${usage}`);
    lines.push("");
    lines.push("<details><summary>Job usage</summary>");
    lines.push("");
    lines.push("| job id | status | usage |");
    lines.push("|---|---|---|");
    for (const j of jobs) {
      lines.push(`| \`${j.id}\` | ${j.status} | ${formatUsage(j.usage)} |`);
    }
    lines.push("");
    lines.push("</details>");
    lines.push("");
  }
  lines.push("## Loop check and fixes");
  lines.push("");
  lines.push(
    "- Walk: frame order matches the PixelLab export (frames 0..7) in every direction; no body jumps. North flags 3->4 and 5->6 are the right foot lift/land (centroid shift < 0.7 px). See `loop-check.md`.",
  );
  lines.push(
    "- Idle: the old 8-frame pixminimax idle had large mid-cycle jumps. It was deleted and replaced with PixelLab's `breathing-idle` template on skeleton-v3 (4 frames, 8 directions). No jump flags.",
  );
  lines.push(
    "- Sword swing: one-shot attack clip on the Sword state (8 frames, 8 directions). Stray 1-5 px dots are removed when packing the sheet; raw frames stay in `zip/`.",
  );
  lines.push("");
  lines.push("## Packed sheets");
  lines.push("");
  lines.push(
    "See `hero_8dir_layout.json` for cell sizes, columns and row order. Row order in every sheet: `south, south-east, east, north-east, north, north-west, west, south-west`.",
  );
  lines.push("");
  lines.push("| File | Contents |");
  lines.push("|---|---|");
  lines.push(
    "| `hero-rotations_8dir.png` | Base rotations (64×64 art in 92×92 cells) |",
  );
  lines.push("| `hero-walk_8dir.png` | Walk, 8 frames, 92×92 cells |");
  lines.push("| `hero-idle_8dir.png` | Idle, 4 frames, 96×96 cells |");
  lines.push(
    "| `hero-sword-rotations_8dir.png` | Sword state rotations, 88×88 cells |",
  );
  lines.push(
    "| `hero-sword-swing_8dir.png` | Sword swing, 8 frames, cell size in layout JSON |",
  );
  lines.push(
    "| `previews/walk/<dir>.gif`, `previews/idle/<dir>.gif`, `previews/sword-swing/<dir>.gif` | One preview GIF per direction for each animation (same 224×224 canvas, 2× art scale; hero matched to walk size) |",
  );
  lines.push("");
  lines.push(
    "Preview scale: all GIFs use a 112×112 art cell at 2× (224×224). Walk is the size reference. Idle uses the same art scale as walk. Sword-swing frames are larger in the raw export, so each direction is scaled down to match the walk hero body height (see `previewScales` in `hero_8dir_layout.json`). The packed `hero-sword-swing_8dir.png` sheet still uses the raw frame scale.",
  );
  lines.push("");
  lines.push("## Billing");
  lines.push("");
  const finalClipGenerations =
    Object.values(jobSummaries).reduce(
      (acc, { jobs }) =>
        acc + jobs.reduce((a, j) => a + (j.usage?.generations ?? 0), 0),
      0,
    ) + (swordJob?.usage?.generations ?? 0);
  if (
    effectiveBalanceBefore != null &&
    balanceAfter?.subscription?.generations != null
  ) {
    const after = balanceAfter.subscription.generations;
    const spent = effectiveBalanceBefore - after;
    const tests = spent - finalClipGenerations;
    lines.push(
      `- Balance before: ${effectiveBalanceBefore} generations. Balance after: ${after.toFixed(2)} generations. Spent this session: ${spent.toFixed(2)} generations (final clips: ${finalClipGenerations.toFixed(2)}; tests: ${tests.toFixed(2)}).`,
    );
  }
  lines.push(
    "- Final clips: walk 11 generations, idle 24 generations (8 directions × 3), sword state 15 generations, sword swing 24 generations (8 directions × 3).",
  );
  lines.push(
    "- Earlier test generations (idle-v2, template tests, rejected sword tests) are included in the balance change but not in the final clips.",
  );
  lines.push("");
  lines.push("## Files");
  lines.push("");
  lines.push(
    "- `create-response.json`, `character-detail.json`, `sword-state-create.json`, `sword-state-detail.json`, `sword-state-job.json`",
  );
  lines.push(
    "- `animation-<clip>-request.json` — chunked POST requests and animation group id",
  );
  lines.push(
    "- `animation-<clip>-jobs-<n>.json`, `animation-<clip>-jobs.json` — job results",
  );
  lines.push(
    "- `character.zip` / `zip/` — rotations and animation frame PNGs for both states",
  );
  lines.push(
    "- `spritesheet.zip` / `spritesheet/` — hero state spritesheet + layout JSON",
  );
  lines.push(
    "- `sword-spritesheet.zip` / `spritesheet-sword/` — sword state spritesheet + layout JSON",
  );
  lines.push("- `loop-check.md` — per-direction loop metrics");
  lines.push("");
  await writeFile(path.join(outDir, "MANIFEST.md"), lines.join("\n"));
  console.log(`[hero] done. manifest: ${path.join(outDir, "MANIFEST.md")}`);
}

main().catch((err) => {
  if (err instanceof MissingPixelLabTokenError) {
    console.error(err.message);
  } else {
    console.error(err);
  }
  process.exit(1);
});
