import { json, meJson, signApiToken } from "@/lib/api-auth";
import { signIn } from "@/lib/accounts";
import { clientAddress } from "@/lib/rate-limit";
import { smallJson } from "@/lib/small-json";

const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : undefined);

/**
 * The Android app signs in here and keeps the returned token. Send firstName and lastName, or username
 * (with or without its number), and the password. 409 with needNumber means the name and password fit
 * more than one account: send it again with the number.
 */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await smallJson(req);
  } catch {
    return json({ error: "Send JSON with a name or username, and a password." }, 400);
  }
  const byName = body.username === undefined;
  const result = await signIn(
    {
      ...(byName ? { firstName: text(body.firstName) ?? "", lastName: text(body.lastName) ?? "" } : { username: text(body.username) ?? "" }),
      number: text(body.number),
      password: text(body.password) ?? "",
    },
    clientAddress(req.headers),
  );
  if ("error" in result) {
    return json({ error: result.error, needNumber: result.needNumber }, result.locked ? 429 : result.needNumber ? 409 : 401);
  }
  const { user } = result;
  return json({ token: await signApiToken(user.id, user.passwordHash), user: meJson(user) });
}
