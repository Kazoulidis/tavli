import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getLang, getT, getTheme, requirePage } from "@/lib/auth";
import { isPlayerRole, ROLE_NAME } from "@/lib/constants";
import { LanguageSwitch } from "@/components/language-switch";
import { AddToHome } from "./add-to-home";
import { ConnectApp } from "./connect-app";
import { ApiKeys } from "./api-keys";
import { listApiKeys } from "@/lib/api-keys";
import { logout } from "@/app/actions/auth";
import { PageHeader } from "@/components/ui";
import { InviteSomeone } from "@/components/invite";
import { inviteUse, openInvites } from "@/lib/links";
import { splitName, tagOf } from "@/lib/names";
import { lastNameRequired } from "@/lib/settings";
import { ApprovalsForm, NameForm, PasswordForm, SoundPicker, ThemePicker } from "./account-forms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Account") };
}

export default async function AccountPage() {
  const viewer = await requirePage("guest");
  if (viewer.anonymous || viewer.id === null) redirect("/login");
  const me = getDb().select().from(schema.users).where(eq(schema.users.id, viewer.id)).get()!;
  const t = await getT();
  const tag = tagOf(me.username, me.id);
  const actor = { id: viewer.id, role: viewer.role };
  const before = splitName(me.name); // an account from before 1.8, to start the form with

  return (
    <div className="mx-auto max-w-md space-y-4">
      <PageHeader title={t("Your account")} subtitle={`${tag} · ${t(ROLE_NAME[viewer.role])}`} />
      {isPlayerRole(viewer.role) && (
        <Link href={`/players/${viewer.id}`} className="block text-sm font-semibold text-felt hover:underline">
          {t("View your player profile →")}
        </Link>
      )}
      <div className="card p-5">
        <h2 className="mb-1 font-bold">{t("Your name")}</h2>
        <p className="mb-3 text-sm text-muted">{t("Everyone sees you as “{0}”. Your username follows your first name, and your number stays the same.", viewer.name)}</p>
        <NameForm first={me.firstName ?? before.first} last={me.lastName ?? (me.firstName ? "" : before.last)} lastRequired={lastNameRequired()} lastPublic={me.lastNamePublic} tag={tag} username={me.username ?? ""} />
      </div>
      {isPlayerRole(viewer.role) && (
        <div className="card p-5" id="invite">
          <h2 className="mb-1 font-bold">{t("Invite someone")}</h2>
          <InviteSomeone
            roles={viewer.role === "admin"}
            use={inviteUse(actor)}
            open={openInvites(actor).map((l) => ({ id: l.id, forName: l.forName, until: t.dateWith(l.expiresAt, { hour: "2-digit", minute: "2-digit" }) }))}
          />
        </div>
      )}
      {isPlayerRole(viewer.role) && (
        <div className="card p-5" id="approvals">
          <h2 className="mb-1 font-bold">{t("Approvals")}</h2>
          <p className="mb-3 text-sm text-muted">{t("You are asked here and on your phone, and nothing changes until you answer. Changes also count in a match being played: switching one off accepts a point or final score that was waiting for you.")}</p>
          <ApprovalsForm choices={{ askJoin: me.askJoin, askFinal: me.askFinal, askPoints: me.askPoints, askMatch: me.askMatch }} />
        </div>
      )}
      <div className="card p-5">
        <h2 className="mb-3 font-bold">{t("Password")}</h2>
        <PasswordForm />
      </div>
      <div className="card p-5">
        <h2 className="mb-3 font-bold">{t("Appearance")}</h2>
        <div className="label">{t("Language")}</div>
        <LanguageSwitch lang={await getLang()} wide />
        <div className="label mt-4">{t("Light or dark")}</div>
        <ThemePicker theme={await getTheme()} />
        <div className="label mt-4">{t("Table sounds on this device")}</div>
        <SoundPicker />
      </div>
      <AddToHome />
      <div className="card p-5">
        <h2 className="mb-3 font-bold">{t("Connect the Android app")}</h2>
        <ConnectApp username={tag} />
      </div>
      {viewer.role === "admin" && (
        <div className="card p-5">
          <h2 className="mb-2 font-bold">{t("API keys")}</h2>
          <ApiKeys keys={listApiKeys(viewer.id)} />
        </div>
      )}
      <form action={logout}>
        <button className="btn-secondary w-full">{t("Sign out")}</button>
      </form>
    </div>
  );
}
