import type { Metadata } from "next";
import { asc, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { PLAYER_ROLES } from "@/lib/constants";
import { getT, requirePage } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { NewMatchForm } from "./new-match-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("New Match") };
}

export default async function NewMatchPage() {
  const viewer = await requirePage("player");
  const players = getDb()
    .select({ id: schema.users.id, name: schema.users.name })
    .from(schema.users)
    .where(inArray(schema.users.role, PLAYER_ROLES))
    .orderBy(asc(schema.users.name))
    .all();
  const t = await getT();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("New Match")} subtitle={t("Pick the two players, an optional target and the first game.")} />
      <NewMatchForm players={players} defaultPlayer1={viewer.id ?? undefined} />
    </div>
  );
}
