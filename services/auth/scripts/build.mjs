// Bundles the auth Lambda into dist/auth/index.mjs (auth.yaml points CodeUri there).
// Do not run `sam build`; run `npm run deploy:auth` from the repo root.
import { build } from "esbuild";
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
rmSync(`${root}dist`, { recursive: true, force: true });

await build({
  entryPoints: [`${root}src/handler.ts`],
  outfile: `${root}dist/auth/index.mjs`,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  minify: true,
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});

console.log("Built auth handler");
