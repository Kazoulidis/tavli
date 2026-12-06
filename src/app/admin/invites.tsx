"use client";

import { useState, useTransition } from "react";
import { adminCreateInvite } from "@/app/actions/users";
import { CopyButton, QrCode } from "@/components/qr-code";
import { useT } from "@/components/i18n";

function useInvite() {
  const [pending, start] = useTransition();
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const make = (role: string, claimId: number | null) =>
    start(async () => {
      const res = await adminCreateInvite(role, claimId);
      setError(res.error ?? null);
      setLink(res.token ? `${window.location.origin}/join?invite=${encodeURIComponent(res.token)}` : null);
    });
  return { pending, link, error, make };
}

function InviteLink({ link }: { link: string }) {
  const t = useT();
  return (
    <div className="mt-3 flex flex-wrap items-start gap-4 rounded-lg bg-surface-2 p-3">
      <QrCode value={link} label={t("Invite link as a QR code")} size={148} />
      <div className="min-w-0 flex-1 space-y-2 text-sm">
        <p className="break-all font-mono text-xs">{link}</p>
        <CopyButton text={link} label={t("Copy link")} done={t("Copied")} />
        <p className="text-muted">{t("Send it, or let them scan the code with their phone's camera. It works for 7 days.")}</p>
      </div>
    </div>
  );
}

/** A link that lets new people make their own account with the chosen role. */
export function InvitePanel({ signupsOpen }: { signupsOpen: boolean }) {
  const t = useT();
  const [role, setRole] = useState("player");
  const { pending, link, error, make } = useInvite();
  return (
    <div>
      <p className="mb-3 text-sm text-muted">
        {signupsOpen
          ? t("Sign-up is open on this server (ALLOW_SIGNUPS), so anyone can join as a player from the sign-in page. Invite links can also give other roles.")
          : t("Sign-up is closed on this server (ALLOW_SIGNUPS is off). Invite links let people make their own account anyway.")}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label>
          <span className="label">{t("They join as")}</span>
          <select className="input" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="player">{t("Player")}</option>
            <option value="referee">{t("Referee")}</option>
            <option value="guest">{t("Guest")}</option>
          </select>
        </label>
        <button className="btn-primary" disabled={pending} onClick={() => make(role, null)}>
          {t("Make invite link")}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-danger">{t(error)}</p>}
      {link && <InviteLink link={link} />}
    </div>
  );
}

/** For a player profile without a login: a link that lets that person add their own username and password. */
export function ClaimInvite({ id }: { id: number }) {
  const t = useT();
  const { pending, link, error, make } = useInvite();
  return (
    <div className="mt-3 border-t border-line pt-3">
      <button className="btn-secondary px-3 py-1.5" disabled={pending} onClick={() => make("player", id)}>
        {t("Invite link for this player")}
      </button>
      {error && <p className="mt-2 text-sm text-danger">{t(error)}</p>}
      {link && <InviteLink link={link} />}
    </div>
  );
}
