import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getT, getViewer } from "@/lib/auth";
import { needsSetup } from "@/lib/setup";
import { readInvite, signupsOpen } from "@/lib/accounts";
import { join } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { NewLoginForm } from "@/components/new-login-form";

export const metadata: Metadata = { title: "Join" };

/** Open sign-up (ALLOW_SIGNUPS=true) or an invite link: /join?invite=… */
export default async function JoinPage({ searchParams }: PageProps<"/join">) {
  if (needsSetup()) redirect("/setup");
  const viewer = await getViewer();
  if (viewer && !viewer.anonymous) redirect("/");
  const t = await getT();
  const { invite: token } = await searchParams;
  const invite = typeof token === "string" ? await readInvite(token) : null;
  const signIn = (
    <p className="mt-4 text-center text-sm">
      <Link href="/login" className="text-muted hover:text-felt hover:underline">
        {t("Already have an account? Sign in")}
      </Link>
    </p>
  );

  if (typeof token === "string" && !invite) {
    return (
      <AuthShell below={signIn}>
        <p className="text-sm">{t("This invite link has expired or was already used. Ask for a new one.")}</p>
      </AuthShell>
    );
  }
  if (!invite && !signupsOpen()) {
    return (
      <AuthShell below={signIn}>
        <p className="text-sm">{t("Sign-up is closed on this server. Ask an admin for an invite link.")}</p>
      </AuthShell>
    );
  }

  const ROLE_TEXT: Record<string, string> = {
    player: t("You are joining as a player."),
    referee: t("You are joining as a referee: you can start and score matches."),
    guest: t("You are joining as a guest: you can look but not score."),
  };
  return (
    <AuthShell
      subtitle={invite?.claim ? t("Hi {0}! Pick a username and password.", invite.claim.name) : t("Create your account")}
      below={signIn}
    >
      <p className="mb-4 text-sm text-muted">
        {invite?.claim
          ? t("Your matches so far stay on your profile. Keep your display name or change it.")
          : ROLE_TEXT[invite?.role ?? "player"]}
      </p>
      <NewLoginForm
        action={join}
        submit={t("Create account")}
        hidden={typeof token === "string" ? { invite: token } : undefined}
        name={invite?.claim?.name}
        username={invite?.claim ? invite.claim.name.toLowerCase().replace(/[^a-z0-9._-]/g, "") : ""}
      />
    </AuthShell>
  );
}
