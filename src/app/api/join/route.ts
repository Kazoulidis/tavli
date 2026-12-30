import { json, meJson, signApiToken } from "@/lib/api-auth";
import { register, REGISTRATION_CLOSED } from "@/lib/accounts";
import { UserError } from "@/lib/action-result";
import { INVITE_DEAD, readLink, signTicket } from "@/lib/links";
import { clientAddress } from "@/lib/rate-limit";
import { smallJson } from "@/lib/small-json";
import { lastNameRequired, registrationOpen } from "@/lib/settings";
import { needsSetup } from "@/lib/setup";

const text = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * Registering from the Android app, as /join does on the website.
 *  - { action: "look", token? }: may this person register, as whom, and with a last name? The ticket lets them finish the form
 *    even when the link runs out meanwhile.
 *  - { action: "join", firstName, lastName, password, confirm, token?, ticket? }: makes the account and signs in.
 */
export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = await smallJson(req);
  } catch {
    return json({ error: "Send JSON." }, 400);
  }
  if (b.action === "look") {
    if (needsSetup()) return json({ error: "This server is not set up yet." }, 400);
    if (!b.token) return registrationOpen() ? json({ ok: true, role: "player", lastNameRequired: lastNameRequired() }) : json({ error: REGISTRATION_CLOSED, closed: true }, 403);
    const invite = await readLink("invite", text(b.token));
    if (!invite) return json({ error: INVITE_DEAD }, 410);
    return json({
      ok: true,
      role: invite.role,
      firstName: invite.person?.firstName ?? null,
      lastName: invite.person?.lastName ?? null,
      forPlayer: !!invite.person,
      lastNameRequired: lastNameRequired(),
      ticket: await signTicket(invite),
    });
  }
  if (b.action !== "join") return json({ error: "Unknown action." }, 400);
  try {
    const user = await register(
      { firstName: text(b.firstName), lastName: text(b.lastName), password: text(b.password), confirm: text(b.confirm) },
      { token: text(b.token), ticket: text(b.ticket) },
      clientAddress(req.headers),
    );
    return json({ token: await signApiToken(user.id, user.passwordHash), user: meJson(user) });
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    throw e;
  }
}
