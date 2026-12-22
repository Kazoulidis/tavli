import type { Metadata } from "next";
import { count, eq, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { adminToolsOn, getT, requirePage } from "@/lib/auth";
import { signupsOpen } from "@/lib/accounts";
import { InvitePanel } from "./invites";
import { PageHeader, Section } from "@/components/ui";
import { BackupPanel } from "./backup-panel";
import { ChangeHistory, SavedBackups } from "./history-panel";
import { listAdminChanges } from "@/lib/admin-history";
import { keepCount, listBackupFiles } from "@/lib/auto-backup";
import { byName } from "@/lib/stats";
import { AdminToolsToggle, CreateUserForm, MergePlayersForm, RebuildStatsButton, UserRow } from "./user-forms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Admin Panel") };
}

export default async function AdminPage() {
  const viewer = await requirePage("admin");
  const t = await getT();
  const db = getDb();
  const { users, matches } = schema;
  const list = db.select().from(users).orderBy(byName).all();
  const played = new Map(
    list.map((u) => [
      u.id,
      db
        .select({ n: count() })
        .from(matches)
        .where(or(eq(matches.player1Id, u.id), eq(matches.player2Id, u.id)))
        .get()!.n,
    ]),
  );

  return (
    <>
      <PageHeader
        title={t("Admin Panel")}
        subtitle={t("Manage who can sign in, and switch on the tools for correcting finished matches.")}
      />
      <Section title={t("Admin tools")}>
        <div className="card flex items-center justify-between gap-4 p-4">
          <div className="text-sm">
            <div className="font-semibold">{t("Show admin tools on match pages")}</div>
            <div className="text-muted">
              {t("Edit or delete rounds of finished matches, change times, re-open or delete matches. Applies to this device only; leave it off for everyday scoring.")}
            </div>
          </div>
          <AdminToolsToggle on={await adminToolsOn(viewer)} />
        </div>
      </Section>
      <Section title={t("Invite people")}>
        <div className="card p-4 sm:p-5">
          <InvitePanel signupsOpen={signupsOpen()} />
        </div>
      </Section>
      <Section title={t("Add a person")}>
        <div className="card p-4 sm:p-5">
          <CreateUserForm />
        </div>
      </Section>
      <Section title={t("People ({0})", list.length)}>
        <div className="space-y-2">
          {list.map((u) => (
            <UserRow
              key={u.id}
              user={{ id: u.id, name: u.name, username: u.username, role: u.role, hasPassword: !!u.passwordHash }}
              matches={played.get(u.id) ?? 0}
              isSelf={u.id === viewer.id}
            />
          ))}
        </div>
      </Section>
      <Section title={t("Merge duplicate players")}>
        <div className="card space-y-3 p-4 sm:p-5">
          <p className="text-sm text-muted">
            {t("Someone ended up with two profiles? Pick the duplicate and the one to keep. Every match and round moves to the kept profile, its stats and head-to-head records are recalculated, and the duplicate is deleted.")}
          </p>
          <MergePlayersForm
            selfId={viewer.id!}
            people={list
              .filter((u) => u.role !== "guest" || u.username)
              .map((u) => ({ id: u.id, name: u.name, matches: played.get(u.id) ?? 0, login: u.username }))}
          />
        </div>
      </Section>
      <Section title={t("Backup & restore")}>
        <div className="card p-4 sm:p-5">
          <BackupPanel />
        </div>
      </Section>
      <Section title={t("Recent admin changes")}>
        <div className="card">
          <p className="px-4 pt-3 text-sm text-muted">
            {t("Corrections made with the admin tools, from the website or the app. Undo puts the matches or people back as they were, as long as nothing has changed them since.")}
          </p>
          <ChangeHistory
            changes={listAdminChanges().map((c) => ({
              id: c.id,
              at: t.date(new Date(c.at)),
              actorName: c.actorName,
              summary: c.summary,
              reverted: c.revertedAt ? t("{0} by {1}", t.date(new Date(c.revertedAt)), c.revertedBy) : null,
            }))}
          />
        </div>
      </Section>
      <Section title={t("Saved backups")}>
        <div className="card p-4 sm:p-5">
          <SavedBackups
            keep={keepCount()}
            files={listBackupFiles().map((f) => ({
              name: f.name,
              auto: f.auto,
              at: t.date(new Date(f.at)),
              size: f.size > 1_000_000 ? `${(f.size / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1000))} KB`,
            }))}
          />
        </div>
      </Section>
      <Section title={t("Maintenance")}>
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-muted">
            {t("Recalculate every match total and head-to-head record from the raw rounds. This also runs on every start.")}
          </p>
          <RebuildStatsButton />
        </div>
      </Section>
    </>
  );
}
