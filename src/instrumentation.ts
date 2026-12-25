export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  const { migrateOrExit } = await import("@/lib/db/boot")
  await migrateOrExit()
}
