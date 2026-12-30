import type { Metadata } from "next";
import { adminToolsOn, getT, requirePage } from "@/lib/auth";
import { openInvites } from "@/lib/links";
import { tagOf } from "@/lib/names";
import { inviteLimits, lastNameRequired, registrationOpen } from "@/lib/settings";
import { listPeople } from "@/lib/user-ops";
import { playersToPick } from "@/lib/stats";
import { InviteSomeone } from "@/components/invite";
import { InviteLimitsForm, LastNameSwitch, RegistrationSwitch } from "./registration";
import { PageHeader, Section } from "@/components/ui";
import { BackupPanel } from "./backup-panel";
import { ChangeHistory, SavedBackups } from "./history-panel";
import { listAdminChanges } from "@/lib/admin-history";
import { keepCount, listBackupFiles } from "@/lib/auto-backup";
import { AdminToolsToggle, CreateUserForm, MergePlayersForm, PeopleList, RebuildStatsButton } from "./user-forms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Admin Panel") };
}

export default async function AdminPage() {
  const viewer = await requirePage("admin");
  const t = await getT();
  const people = listPeople();
  const met = new Map(playersToPick(viewer.id).map((p) => [p.id, p]));
  const toName = people.filter((p) => p.needsNames).length;
  const lastRequired = lastNameRequired();
  const actor = { id: viewer.id!, role: viewer.role };

  return (
    <>
      <PageHeader
        title={t("Admin Panel")}
        subtitle={t("Manage who can sign in, and switch on the tools for correcting finished matches.")}
      />
      {toName > 0 && (
        <a href="#people" className="card mb-6 flex items-center gap-3 border-danger/40 bg-danger-soft p-4 text-sm">
          <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-danger font-black text-white">!</span>
          <span>
            <b>{t.plural(toName, "player needs a first and last name", "players need a first and last name")}.</b>{" "}
            {t("They are marked below: open Edit on each one and fill in both names.")}
          </span>
        </a>
      )}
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
      <Section title={t("Registration & invites")}>
        <div className="card divide-y divide-line">
          <div className="p-4 sm:p-5"><RegistrationSwitch open={registrationOpen()} /></div>
          <div className="p-4 sm:p-5"><LastNameSwitch required={lastRequired} /></div>
          <div className="p-4 sm:p-5"><InviteLimitsForm limits={inviteLimits()} /></div>
          <div className="p-4 sm:p-5">
            <InviteSomeone
              roles
              use={null}
              open={openInvites(actor).map((l) => ({ id: l.id, forName: l.forName, until: t.dateWith(l.expiresAt, { hour: "2-digit", minute: "2-digit" }) }))}
            />
          </div>
        </div>
      </Section>
      <Section title={t("Add a person")}>
        <div className="card p-4 sm:p-5">
          <CreateUserForm lastRequired={lastRequired} />
        </div>
      </Section>
      <Section title={t("People ({0})", people.length)}>
        <div id="people" className="scroll-mt-20">
          <PeopleList people={people} selfId={viewer.id!} lastRequired={lastRequired} />
        </div>
      </Section>
      <Section title={t("Merge duplicate players")}>
        <div className="card space-y-3 p-4 sm:p-5">
          <p className="text-sm text-muted">
            {t("Someone ended up with two profiles? Pick the duplicate and the one to keep. Every match and round moves to the kept profile, its stats and head-to-head records are recalculated, and the duplicate is deleted.")}
          </p>
          <MergePlayersForm
            selfId={viewer.id!}
            people={people
              .filter((u) => u.role !== "guest" || u.hasPassword)
              .map((u) => ({
                id: u.id, name: u.fullName, publicLastName: null, tag: tagOf(u.username, u.id), avatar: met.get(u.id)?.avatar ?? null,
                together: met.get(u.id)?.together ?? 0, lastMet: met.get(u.id)?.lastMet ?? 0, me: u.id === viewer.id, matches: u.matches, account: u.hasPassword,
              }))}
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
              kind: f.auto ? "daily" : f.update ? "update" : "restore",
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
