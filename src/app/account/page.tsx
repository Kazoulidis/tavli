import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getTheme, requirePage } from "@/lib/auth";
import { isPlayerRole } from "@/lib/constants";
import { logout } from "@/app/actions/auth";
import { PageHeader } from "@/components/ui";
import { AccountForm, SoundPicker, ThemePicker } from "./account-forms";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const viewer = await requirePage("guest");
  if (viewer.anonymous || viewer.id === null) redirect("/login");
  const me = getDb()
    .select({ username: schema.users.username })
    .from(schema.users)
    .where(eq(schema.users.id, viewer.id))
    .get();

  return (
    <div className="mx-auto max-w-md space-y-4">
      <PageHeader title="Your account" subtitle={<>{viewer.name} · <span className="capitalize">{viewer.role}</span></>} />
      {isPlayerRole(viewer.role) && (
        <Link href={`/players/${viewer.id}`} className="block text-sm font-semibold text-felt hover:underline">
          View your player profile →
        </Link>
      )}
      <div className="card p-5">
        <h2 className="mb-1 font-bold">Sign-in details</h2>
        {viewer.passwordIsDefault && (
          <p className="mb-3 text-sm text-danger">This account still has the default password. Pick your own username and password.</p>
        )}
        <AccountForm username={me?.username ?? ""} mustChange={viewer.passwordIsDefault} />
      </div>
      <div className="card p-5">
        <h2 className="mb-3 font-bold">Appearance</h2>
        <div className="label">Light or dark</div>
        <ThemePicker theme={await getTheme()} />
        <div className="label mt-4">Table sounds on this device</div>
        <SoundPicker />
      </div>
      <form action={logout}>
        <button className="btn-secondary w-full">Sign out</button>
      </form>
    </div>
  );
}
