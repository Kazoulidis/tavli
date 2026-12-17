"use server";

import { revalidatePath } from "next/cache";
import { requireAction } from "@/lib/auth";
import { attempt, int, str, type ActionResult } from "@/lib/action-result";
import { createApiKey, deleteApiKey, parseScope } from "@/lib/api-keys";

export async function makeApiKey(_prev: (ActionResult & { key?: string }) | null, formData: FormData): Promise<ActionResult & { key?: string }> {
  let key = "";
  const result = await attempt(async () => {
    // Admins only: a key outlives the browser session, and an admin decides which devices get in.
    const viewer = await requireAction("admin");
    const scope = parseScope(formData.get("scope"));
    key = createApiKey(viewer.id, str(formData.get("name")), scope);
  });
  revalidatePath("/account");
  return result.error ? result : { ok: true, key };
}

export async function removeApiKey(id: number): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("admin");
    deleteApiKey(viewer.id, int(String(id), "Key"));
  });
  revalidatePath("/account");
  return result;
}
