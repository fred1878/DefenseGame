# FX guard pattern

Production callers of combat FX must check the specific textures they use before
playing the effect. Whole-pack gates (`*PackLoaded`) are for choosing a
preferred texture at load time, not for gating a single effect.

## Shared helper

Use `fxTextureGuard` / `fxAudioGuard` from `src/content/fxGuard.ts`:

```ts
if (!fxTextureGuard(scene, [PVFX_TEXTURE.fireballImpact], "SpellFireBoltImpactFx")) return;
```

The helper returns `true` only when every key exists. On a miss it:

- increments a per-label counter (telemetry: `fxGuardBailoutCounts()`),
- logs a `console.warn` in development builds.

## Boot-time manifest check

`verifyDefenseFxAssets(scene)` (in `GameAssetLoader`) reports any deferred FX
texture that failed to load after the FX batch finishes. It never blocks the
night start; it makes missing packs visible.

## Tests

- Direct/content tests may still call `assert*Ready` to check animations.
- Production code should rely on `fxTextureGuard` and treat `false` as "skip".

## Naming

- `*PackLoaded(scene)` — whole pack present (use for texture selection).
- `fxTextureGuard(scene, keys, label)` — per-caller guard.
- `assert*Ready(scene, context)` — test/direct readiness check, may throw.
```