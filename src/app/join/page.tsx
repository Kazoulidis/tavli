import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getT, getViewer } from "@/lib/auth";
import { needsSetup } from "@/lib/setup";
import { REGISTRATION_CLOSED } from "@/lib/accounts";
import { INVITE_DEAD, readLink, signTicket } from "@/lib/links";
import { lastNameRequired, registrationOpen } from "@/lib/settings";
import { join } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { NewLoginForm } from "@/components/new-login-form";
import { OpenInApp } from "./open-in-app";
import { InviteEntry } from "./invite-entry";

export const metadata: Metadata = { title: "Register" };

/** Registering: with an invite link (/join?invite=…), or without one when an admin has that switched on. */
export default async function JoinPage({ searchParams }: PageProps<"/join">) {
  if (needsSetup()) redirect("/setup");
  const viewer = await getViewer();
  if (viewer && !viewer.anonymous) redirect("/");
  const t = await getT();
  const { invite: asked } = await searchParams;
  const token = typeof asked === "string" && asked ? asked : null;
  const invite = await readLink("invite", token);
  const signIn = (
    <p className="mt-4 text-center text-sm">
      <Link href="/login" className="text-muted hover:text-felt hover:underline">
        {t("Already have an account? Sign in")}
      </Link>
    </p>
  );

  if ((token && !invite) || (!token && !registrationOpen())) {
    return (
      <AuthShell subtitle={t("Create your account")} below={signIn}>
        <p className="mb-4 text-sm">{t(token ? INVITE_DEAD : REGISTRATION_CLOSED)}</p>
        <InviteEntry />
      </AuthShell>
    );
  }

  const person = invite?.person;
  return (
    <AuthShell subtitle={person ? t("Hi {0}! Create your account.", person.firstName) : t("Create your account")} below={signIn}>
      {token && <OpenInApp token={token} />}
      {(person || (invite && invite.role !== "player")) && (
        <p className="mb-4 text-sm text-muted">
          {person
            ? t("Your matches so far stay on your profile. Check that your name is right.")
            : invite?.role === "referee"
              ? t("You are joining as a referee: you can start and score matches.")
              : t("You are joining as a guest: you can look but not score.")}
        </p>
      )}
      <NewLoginForm
        action={join}
        submit={t("Create account")}
        hidden={invite && token ? { token, ticket: await signTicket(invite) } : undefined}
        names={person ? { first: person.firstName, last: person.lastName } : undefined}
        lastRequired={lastNameRequired()}
      />
    </AuthShell>
  );
}
