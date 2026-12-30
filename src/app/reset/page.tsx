import type { Metadata } from "next";
import Link from "next/link";
import { getT } from "@/lib/auth";
import { readLink, RESET_DEAD, signTicket } from "@/lib/links";
import { setNewPassword } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { NewLoginForm } from "@/components/new-login-form";

export const metadata: Metadata = { title: "New password", referrer: "no-referrer" };

/** /reset?token=…: a new password, with a link an admin made in the Admin Panel. */
export default async function ResetPage({ searchParams }: PageProps<"/reset">) {
  const t = await getT();
  const { token } = await searchParams;
  const reset = typeof token === "string" ? await readLink("reset", token) : null;
  if (!reset?.person || typeof token !== "string") {
    return (
      <AuthShell
        below={
          <p className="mt-4 text-center text-sm">
            <Link href="/login" className="text-muted hover:text-felt hover:underline">{t("Go to sign in")}</Link>
          </p>
        }
      >
        <p className="text-sm">{t(RESET_DEAD)}</p>
      </AuthShell>
    );
  }
  return (
    <AuthShell subtitle={t("New password for {0}", reset.person.name)}>
      <p className="mb-4 text-sm text-muted">{t("Your other devices will be signed out.")}</p>
      <NewLoginForm action={setNewPassword} submit={t("Save and sign in")} hidden={{ token, ticket: await signTicket(reset) }} names={false} />
    </AuthShell>
  );
}
