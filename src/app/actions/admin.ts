"use server";

import { revalidatePath } from "next/cache";
import { requireAction } from "@/lib/auth";
import { attempt, UserError, type ActionResult } from "@/lib/action-result";
import { revertAdminChange } from "@/lib/admin-history";
import { runAutoBackup } from "@/lib/auto-backup";

export async function adminRevertChange(id: number): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("admin");
    revertAdminChange(id, viewer.id);
  });
  revalidatePath("/", "layout");
  return result;
}

export async function adminBackupNow(): Promise<ActionResult> {
  const result = await attempt(async () => {
    await requireAction("admin");
    if (!runAutoBackup(true)) throw new UserError("Automatic backups are switched off (TAVLI_AUTO_BACKUPS=0).");
  });
  revalidatePath("/admin");
  return result;
}
