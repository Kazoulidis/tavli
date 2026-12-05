import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { calendarMatches } from "@/lib/stats";
import { dayKey } from "@/lib/format";
import { serverNow } from "@/lib/timer";
import { PageHeader } from "@/components/ui";
import { MatchCalendar } from "@/components/match-calendar";

export const metadata: Metadata = { title: "Calendar" };

export default async function CalendarPage() {
  await requirePage("guest");
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-1 text-sm">
        <Link href="/matches" className="text-muted hover:text-felt">← Match History</Link>
      </div>
      <PageHeader title="Calendar" subtitle="Tap a day to see the matches played on it." />
      <MatchCalendar matches={calendarMatches()} perspective={{ kind: "all" }} today={dayKey(serverNow())} />
    </div>
  );
}
