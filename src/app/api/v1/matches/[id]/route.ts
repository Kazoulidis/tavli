import { handle, matchIdOf, oneMatch } from "@/lib/api-v1";

/** GET ?rounds=0 leaves out the list of rounds, for a smaller answer. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(req, "read", () => ({ match: oneMatch(matchIdOf(id), new URL(req.url).searchParams.get("rounds") !== "0") }));
}
