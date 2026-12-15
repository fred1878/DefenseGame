/**
 * Module entry for `tsconfig.lean-stub.json`.
 *
 * `phaser.d.ts` declares the module only ambiently, and TypeScript ignores
 * that when `node_modules/phaser` ships real typings — so on CI's full install
 * a `phaser` import never reads the stub. That config maps the import here, a
 * real module re-exporting the same namespace, so `npm run typecheck:lean`
 * checks the stub on any install.
 */
export = Phaser;
