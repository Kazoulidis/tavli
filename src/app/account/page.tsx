import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getLang, getT, getTheme, requirePage } from "@/lib/auth";
import { isPlayerRole, ROLE_NAME } from "@/lib/constants";
import { LanguageSwitch } from "@/components/language-switch";
import { ConnectApp } from "./connect-app";
import { ApiKeys } from "./api-keys";
import { listApiKeys } from "@/lib/api-keys";
import { logout } from "@/app/actions/auth";
import { PageHeader } from "@/components/ui";
import { AccountForm, NameForm, SoundPicker, ThemePicker } from "./account-forms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Account") };
}

export default async function AccountPage() {
  const viewer = await requirePage("guest");
  if (viewer.anonymous || viewer.id === null) redirect("/login");
  const me = getDb()
    .select({ username: schema.users.username })
    .from(schema.users)
    .where(eq(schema.users.id, viewer.id))
    .get();
  const t = await getT();

  return (
    <div className="mx-auto max-w-md space-y-4">
      <PageHeader title={t("Your account")} subtitle={`${viewer.name} · ${t(ROLE_NAME[viewer.role])}`} />
      {isPlayerRole(viewer.role) && (
        <Link href={`/players/${viewer.id}`} className="block text-sm font-semibold text-felt hover:underline">
          {t("View your player profile →")}
        </Link>
      )}
      <div className="card p-5">
        <h2 className="mb-1 font-bold">{t("Display name")}</h2>
        <p className="mb-3 text-sm text-muted">{t("How everyone sees you: leaderboard, matches, head-to-head.")}</p>
        <NameForm name={viewer.name} />
      </div>
      <div className="card p-5">
        <h2 className="mb-1 font-bold">{t("Sign-in details")}</h2>
        <AccountForm username={me?.username ?? ""} />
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
      {me?.username && (
        <div className="card p-5">
          <h2 className="mb-3 font-bold">{t("Connect the Android app")}</h2>
          <ConnectApp username={me.username} />
        </div>
      )}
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
