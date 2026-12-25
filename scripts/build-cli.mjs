import { build } from "esbuild"

// Standalone output has no node_modules a script can import from, so the
// reader command ships as one self-contained file.
await build({
  entryPoints: ["scripts/set-password.ts"],
  outfile: ".next/standalone/set-password.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  logLevel: "warning",
})
