import type { Metadata } from "next";
import { getT, requirePage } from "@/lib/auth";
import { lastNameRequired } from "@/lib/settings";
import { playedInTurn, playersToPick } from "@/lib/stats";
import { PageHeader } from "@/components/ui";
import { NewMatchForm } from "./new-match-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("New Match") };
}

export default async function NewMatchPage() {
  const viewer = await requirePage("player");
  const players = playersToPick(viewer.id);
  const t = await getT();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("New Match")} subtitle={t("Pick the two players, an optional target and the first game.")} />
      <NewMatchForm players={players} defaultPlayer1={viewer.id ?? undefined} defaultInTurn={playedInTurn(viewer.id)} lastRequired={lastNameRequired()} />
    </div>
  );
}
