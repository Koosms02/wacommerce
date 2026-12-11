// Bundles each Lambda handler into dist/<name>/index.mjs.
// template.yaml points each function's CodeUri at its dist/<name> folder,
// so `sam deploy` uploads small, self-contained bundles.
import { build } from "esbuild";
import { readdirSync, rmSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const handlersDir = fileURLToPath(new URL("../src/handlers/", import.meta.url));
const distDir = fileURLToPath(new URL("../dist/", import.meta.url));

rmSync(distDir, { recursive: true, force: true });

const handlers = readdirSync(handlersDir).filter((f) => f.endsWith(".ts"));

await Promise.all(
  handlers.map((file) =>
    build({
      entryPoints: [join(handlersDir, file)],
      outfile: join(distDir, basename(file, ".ts"), "index.mjs"),
      bundle: true,
      platform: "node",
      target: "node22",
      format: "esm",
      minify: true,
      sourcemap: false,
      // The AWS SDK is bundled (not taken from the runtime) so versions are pinned and tested.
      // Some CommonJS deps call require(); give ESM bundles a working require.
      banner: {
        js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
      },
    }),
  ),
);

console.log(`Built ${handlers.length} handler(s): ${handlers.join(", ")}`);
