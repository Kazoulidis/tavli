import type { Metadata } from "next";
import Link from "next/link";
import { asc, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { PLAYER_ROLES } from "@/lib/constants";
import { requirePage } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { PastMatchForm } from "./past-match-form";

export const metadata: Metadata = { title: "Add a past match" };

export default async function AddPastMatchPage() {
  await requirePage("admin");
  const players = getDb()
    .select({ id: schema.users.id, name: schema.users.name })
    .from(schema.users)
    .where(inArray(schema.users.role, PLAYER_ROLES))
    .orderBy(asc(schema.users.name))
    .all();

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-1 text-sm">
        <Link href="/matches" className="text-muted hover:text-felt">← Match History</Link>
      </div>
      <PageHeader
        title="Add a past match"
        subtitle="For a match played without the app. Enter the rounds in the order they were played; the playing time is the sum of their durations."
      />
      <PastMatchForm players={players} />
    </div>
  );
}
