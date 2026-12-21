import { build } from "esbuild";
import { cpSync, rmSync } from "node:fs";
rmSync("dist", { recursive: true, force: true });
cpSync("public", "dist", { recursive: true, filter: path => !/[0-8]\.jpg$/.test(path) });
await build({
  entryPoints: ["src/page.tsx"],
  bundle: true,
  jsx: "automatic",
  minify: true,
  outfile: "dist/app.js",
  define: { "process.env.NODE_ENV": '"production"' },
});
