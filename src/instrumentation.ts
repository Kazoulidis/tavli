export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Opens the database (running migrations and seeding the first admin),
  // then rebuilds the cached totals so they can never drift.
  const { getDb } = await import("./db");
  const { rebuildAllStats } = await import("./lib/match-service");
  getDb();
  rebuildAllStats();
  // One full backup a day into data/backups (see auto-backup.ts).
  const { startAutoBackups } = await import("./lib/auto-backup");
  startAutoBackups();
}
