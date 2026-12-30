import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getT } from "@/lib/auth";
import { needsSetup } from "@/lib/setup";
import { lastNameRequired } from "@/lib/settings";
import { setupAdmin } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { NewLoginForm } from "@/components/new-login-form";

export const metadata: Metadata = { title: "Set up" };

/** A new server has no accounts; the first visitor creates the admin here. */
export default async function SetupPage() {
  if (!needsSetup()) redirect("/login");
  const t = await getT();
  return (
    <AuthShell subtitle={t("Welcome! Create the admin account for this server.")}>
      <p className="mb-4 text-sm text-muted">
        {t("The admin adds players, decides who may register and can correct finished matches. Do this right after starting the server: until then, anyone who opens the site could create the admin.")}
      </p>
      <NewLoginForm action={setupAdmin} submit={t("Create admin account")} lastRequired={lastNameRequired()} />
    </AuthShell>
  );
}
