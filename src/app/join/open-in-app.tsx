"use client";

import { useSyncExternalStore } from "react";
import { useT } from "@/components/i18n";

const noop = () => () => {};
const isAndroid = () => /Android/i.test(navigator.userAgent);

/** On an Android phone: carries on with the same invite in the Tavli Score app, if it is installed. */
export function OpenInApp({ token }: { token: string }) {
  const t = useT();
  const show = useSyncExternalStore(noop, isAndroid, () => false);
  if (!show) return null;
  const link = `tavliscore://join?server=${encodeURIComponent(window.location.origin)}&invite=${encodeURIComponent(token)}`;
  return (
    <div className="mb-4 border-b border-line pb-4">
      <a href={link} className="btn-secondary w-full">{t("Open in the Tavli Score app")}</a>
      <p className="mt-1 text-center text-xs text-muted">{t("If you have it installed. Or register here.")}</p>
    </div>
  );
}
