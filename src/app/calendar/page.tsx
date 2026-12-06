import type { Metadata } from "next";
import Link from "next/link";
import { getT, requirePage } from "@/lib/auth";
import { calendarMatches } from "@/lib/stats";
import { dayKey } from "@/lib/format";
import { serverNow } from "@/lib/timer";
import { PageHeader } from "@/components/ui";
import { MatchCalendar } from "@/components/match-calendar";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Calendar") };
}

export default async function CalendarPage() {
  await requirePage("guest");
  const t = await getT();
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-1 text-sm">
        <Link href="/matches" className="text-muted hover:text-felt">{t("← Match History")}</Link>
      </div>
      <PageHeader title={t("Calendar")} subtitle={t("Tap a day to see the matches played on it.")} />
      <MatchCalendar matches={calendarMatches()} perspective={{ kind: "all" }} today={dayKey(serverNow())} />
    </div>
  );
}
