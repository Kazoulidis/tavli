import type { Metadata } from "next";
import Link from "next/link";
import { asc, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { PLAYER_ROLES } from "@/lib/constants";
import { adminToolsOn, canPlay, getT, requirePage } from "@/lib/auth";
import { listMatches } from "@/lib/stats";
import { MatchList } from "@/components/match-list";
import { PageHeader } from "@/components/ui";
import { PlayerFilter } from "@/components/player-filter";
import { Icon } from "@/components/nav-links";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Match History") };
}

export default async function MatchesPage({ searchParams }: PageProps<"/matches">) {
  const viewer = await requirePage("guest");
  const sp = await searchParams;
  const status = sp.status === "active" || sp.status === "completed" ? sp.status : undefined;
  const playerId = Number(sp.player) || undefined;

  const players = getDb()
    .select({ id: schema.users.id, name: schema.users.name })
    .from(schema.users)
    .where(inArray(schema.users.role, PLAYER_ROLES))
    .orderBy(asc(schema.users.name))
    .all();
  const matches = listMatches({ status, playerId });
  const t = await getT();

  const chip = (label: string, href: string, on: boolean) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${on ? "border-felt bg-felt-soft text-felt" : "border-line text-muted hover:text-ink"}`}
    >
      {label}
    </Link>
  );
  const qs = (s?: string) => {
    const p = new URLSearchParams();
    if (s) p.set("status", s);
    if (playerId) p.set("player", String(playerId));
    const q = p.toString();
    return q ? `/matches?${q}` : "/matches";
  };

  return (
    <>
      <PageHeader
        title={t("Match History")}
        subtitle={t.plural(matches.length, "match", "matches")}
        actions={
          <>
            <Link href="/calendar" className="btn-secondary">
              <Icon name="calendar" className="h-4 w-4" />
              {t("Calendar")}
            </Link>
            {(await adminToolsOn(viewer)) && (
              <Link href="/matches/add" className="btn-secondary">
                {t("+ Add past match")}
              </Link>
            )}
            {canPlay(viewer) && <Link href="/matches/new" className="btn-primary">{t("+ New Match")}</Link>}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {chip(t("All"), qs(), !status)}
        {chip(t("Live"), qs("active"), status === "active")}
        {chip(t("Finished"), qs("completed"), status === "completed")}
        <div className="ml-auto">
          <PlayerFilter players={players} />
        </div>
      </div>
      <MatchList matches={matches} empty={t("No matches match this filter.")} />
    </>
  );
}

