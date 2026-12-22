import type { Metadata } from "next";
import Link from "next/link";
import { adminToolsOn, canPlay, getT, requirePage } from "@/lib/auth";
import { countMatches, listMatches, listPlayers } from "@/lib/stats";
import { MatchList } from "@/components/match-list";
import { PageHeader } from "@/components/ui";
import { PlayerFilter } from "@/components/player-filter";
import { Icon } from "@/components/nav-links";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Match History") };
}

/** Rows shown at first, and added by each "Show more matches". */
const PAGE = 100;

export default async function MatchesPage({ searchParams }: PageProps<"/matches">) {
  const viewer = await requirePage("guest");
  const sp = await searchParams;
  const status = sp.status === "active" || sp.status === "completed" ? sp.status : undefined;
  const playerId = Number(sp.player) || undefined;

  const players = listPlayers();
  const total = countMatches({ status, playerId });
  const shown = Math.max(PAGE, Math.floor(Number(sp.show)) || 0);
  const matches = listMatches({ status, playerId, limit: shown });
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
  const qs = (s?: string, show?: number) => {
    const p = new URLSearchParams();
    if (show) p.set("show", String(show));
    if (s) p.set("status", s);
    if (playerId) p.set("player", String(playerId));
    const q = p.toString();
    return q ? `/matches?${q}` : "/matches";
  };

  return (
    <>
      <PageHeader
        title={t("Match History")}
        subtitle={t.plural(total, "match", "matches")}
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
      {total > matches.length && (
        <Link href={qs(status, shown + PAGE)} scroll={false} className="btn-secondary mt-3 w-full">
          {t("Show more matches")}
        </Link>
      )}
    </>
  );
}

