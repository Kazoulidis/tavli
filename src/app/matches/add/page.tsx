import type { Metadata } from "next";
import Link from "next/link";
import { getT, requirePage } from "@/lib/auth";
import { lastNameRequired } from "@/lib/settings";
import { playersToPick } from "@/lib/stats";
import { PageHeader } from "@/components/ui";
import { PastMatchForm } from "./past-match-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Add a past match") };
}

export default async function AddPastMatchPage() {
  const viewer = await requirePage("admin");
  const players = playersToPick(viewer.id);
  const t = await getT();

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-1 text-sm">
        <Link href="/matches" className="text-muted hover:text-felt">{t("← Match History")}</Link>
      </div>
      <PageHeader
        title={t("Add a past match")}
        subtitle={t("For a match played without the app. Enter the rounds in the order they were played; the playing time is the sum of their durations.")}
      />
      <PastMatchForm players={players} lastRequired={lastNameRequired()} />
    </div>
  );
}
