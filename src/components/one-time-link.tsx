"use client";

import { useEffect, useState, useTransition } from "react";
import type { LinkResult } from "@/app/actions/users";
import { CopyButton, QrCode } from "./qr-code";
import { useT } from "./i18n";

const MINUTES = 15;

function useSecondsLeft(until: number | null) {
  const [left, setLeft] = useState(MINUTES * 60);
  useEffect(() => {
    if (until === null) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return left;
}

/**
 * A button that makes a link which works once and for 15 minutes (an invite, or a password reset), then
 * shows it as text and QR code with the time it has left.
 */
export function OneTimeLink({
  label,
  path,
  make,
  secondary = false,
}: {
  label: string;
  /** What the token goes behind, e.g. "/join?invite=". */
  path: string;
  /** Makes a link; `replaces` is the id of the one shown until now. */
  make: (replaces: number | null) => Promise<LinkResult>;
  secondary?: boolean;
}) {
  const t = useT();
  const [pending, start] = useTransition();
  const [link, setLink] = useState<{ id: number; url: string; until: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const left = useSecondsLeft(link?.until ?? null);
  const run = () =>
    start(async () => {
      const res = await make(link?.id ?? null);
      setError(res.error ?? null);
      // Timed by this device's own clock, which may differ from the server's.
      setLink(res.link ? { id: res.link.id, url: window.location.origin + path + encodeURIComponent(res.link.token), until: Date.now() + MINUTES * 60_000 } : null);
    });

  return (
    <div>
      {!link && (
        <button type="button" className={secondary ? "btn-secondary px-3 py-1.5" : "btn-primary"} disabled={pending} onClick={run}>
          {label}
        </button>
      )}
      {error && <p className="mt-2 text-sm text-danger">{t(error)}</p>}
      {link && (
        <div className="rounded-lg bg-surface-2 p-3">
          <p className={`mb-3 rounded-lg px-3 py-2 text-center text-sm font-bold tabular-nums ${left > 120 ? "bg-wood-soft text-wood" : "bg-danger-soft text-danger"}`} role="timer">
            {left > 0 ? t("Expires in {0} · works once", `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`) : t("This link has expired.")}
          </p>
          <div className={`flex flex-wrap items-start gap-4 ${left > 0 ? "" : "opacity-30"}`}>
            <QrCode value={link.url} label={t("Link as a QR code")} size={148} />
            <div className="min-w-0 flex-1 basis-40 space-y-2 text-sm">
              <p className="break-all font-mono text-xs">{link.url}</p>
              {left > 0 && <CopyButton text={link.url} label={t("Copy link")} done={t("Copied")} />}
              <p className="text-muted">{t("Send it, or let them scan the code with their phone's camera. They must open it within 15 minutes.")}</p>
            </div>
          </div>
          <button type="button" className="btn-secondary mt-3 w-full" disabled={pending} onClick={run}>{t("Make a new link")}</button>
        </div>
      )}
    </div>
  );
}
