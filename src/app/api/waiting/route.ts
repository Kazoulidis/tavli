import { json } from "@/lib/api-auth";
import { getViewer } from "@/lib/auth";
import { expireStaleMatches } from "@/lib/match-expiry";
import { questionsFor } from "@/lib/questions";

/** What the signed-in person of this website has to approve, for the pop-up (components/approvals.tsx). */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer?.id) return json({ questions: [] });
  expireStaleMatches();
  return json({ questions: questionsFor(viewer.id) });
}
