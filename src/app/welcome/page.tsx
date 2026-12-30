import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { canPlay, getT, requirePage } from "@/lib/auth";
import { tagOf } from "@/lib/names";
import { AuthShell } from "@/components/auth-shell";

export const metadata: Metadata = { title: "Welcome" };

/** Right after registering: the username and number they were given, and how to sign in next time. */
export default async function WelcomePage() {
  const viewer = await requirePage("guest");
  if (viewer.id === null) redirect("/login");
  const me = getDb().select().from(schema.users).where(eq(schema.users.id, viewer.id)).get()!;
  const t = await getT();
  return (
    <AuthShell subtitle={t("Welcome, {0}!", me.firstName ?? me.name)}>
      <div className="text-center">
        <p className="text-sm text-muted">{t("Your username and number")}</p>
        <p className="mt-1 break-all text-2xl font-bold tracking-tight text-felt">{tagOf(me.username, me.id)}</p>
      </div>
      <ul className="mt-5 space-y-3 text-sm">
        <li>{me.lastName ? t("Sign in with your first and last name, or with your username.") : t("Sign in with your first name and the last name left empty, or with your username.")}</li>
        <li>{me.lastName ? t("Other players see you as “{0}”. Your account settings can also show your last name on your profile.", me.name) : t("Other players see you as “{0}”.", me.name)}</li>
      </ul>
      <div className="mt-6 space-y-2">
        <Link href="/" className="btn-primary w-full">{t("Start")}</Link>
        {canPlay(viewer) && <Link href={`/players/${me.id}`} className="btn-secondary w-full">{t("Add a photo")}</Link>}
      </div>
    </AuthShell>
  );
}
