"use client";

import { useSyncExternalStore } from "react";
import { QrCode } from "@/components/qr-code";
import { useT } from "@/components/i18n";

const noop = () => () => {};

/**
 * Connects the Android app to this server: the app reads the address (and the
 * username) from the code, so only the password is left to type.
 */
export function ConnectApp({ username }: { username: string }) {
  const t = useT();
  const origin = useSyncExternalStore(noop, () => window.location.origin, () => "");
  if (!origin) return null;
  const link = `tavliscore://connect?server=${encodeURIComponent(origin)}&user=${encodeURIComponent(username)}`;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <QrCode value={link} label={t("Server address as a QR code")} size={160} />
      <div className="min-w-0 flex-1 space-y-2 text-sm">
        <p>{t("In the Tavli Score app: Settings → Advanced → Own server → Scan QR code. Or scan it with the phone's camera.")}</p>
        <p className="text-muted">{t("It holds only this address and your username, not your password.")}</p>
        <p className="break-all font-mono text-xs text-muted">{origin}</p>
      </div>
    </div>
  );
}
