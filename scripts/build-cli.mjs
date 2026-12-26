import { build } from "esbuild"

// Standalone output has no node_modules a script can import from, so each
// operator command ships as one self-contained file.
for (const command of ["set-password", "delete-reader"]) {
  await build({
    entryPoints: [`scripts/${command}.ts`],
    outfile: `.next/standalone/${command}.mjs`,
    bundle: true,
    platform: "node",
    format: "esm",
    logLevel: "warning",
  })
}
