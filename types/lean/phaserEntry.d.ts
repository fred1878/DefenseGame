/**
 * Module entry for `tsconfig.lean-stub.json`.
 *
 * `phaser.d.ts` only declares the module ambiently (`declare module "phaser"`),
 * which TypeScript ignores when `node_modules/phaser` ships real typings — so
 * on the full install CI uses, a `src/**` import of `phaser` never touches the
 * lean stub, and a stub missing a name (`FILE_COMPLETE`, `ANIMATION_REPEAT`)
 * went unnoticed until an agent on the lean tree hit it.
 *
 * That config maps the `phaser` import to this file, which re-exports the
 * ambient namespace as a real module, so `npm run typecheck:lean` typechecks
 * `src/**` against the stub on any install. Never add this file to
 * `tsconfig.json`: on a full install it would shadow the real typings.
 */
export = Phaser;
