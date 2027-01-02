"use client";

import { useSyncExternalStore } from "react";
import { useT } from "@/components/i18n";

const never = () => () => {};
/** An iPhone or iPad (which says it is a Mac), in the browser and not already opened from the Home Screen. */
const onApple = () =>
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) &&
  !window.matchMedia("(display-mode: standalone)").matches;

/** iPhones never offer to install a website themselves, so this says how. */
export function AddToHome() {
  const t = useT();
  if (!useSyncExternalStore(never, onApple, () => false)) return null;
  return (
    <div className="card p-5" id="add-to-home">
      <h2 className="mb-2 font-bold">{t("Use it like an app")}</h2>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
        <li>{t("Open this page in Safari and tap the Share button.")}</li>
        <li>{t("Choose “Add to Home Screen”, then “Add”.")}</li>
        <li>{t("Open Tavli from its new icon. You sign in there once more.")}</li>
      </ol>
    </div>
  );
}
