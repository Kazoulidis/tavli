"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/nav-links";
import { drawResult, type ResultCard } from "@/lib/result-card";

/** Makes a picture of the result and hands it to the phone's share menu, or saves it where there is none. */
export function ShareResult({ card, fileName }: { card: ResultCard; fileName: string }) {
  const t = useT();
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);

  // Drawn first and shared with a second tap: iPhones only open the share menu right after one.
  const open = async () => {
    setFailed(false);
    const blob = await drawResult(card, getComputedStyle(document.body).fontFamily).catch(() => null);
    if (!blob) return setFailed(true);
    const file = new File([blob], fileName, { type: "image/png" });
    setPicture({ file, url: URL.createObjectURL(blob) });
    dialog.current?.showModal();
  };
  const canShare = !!picture && !!navigator.canShare?.({ files: [picture.file] });

  return (
    <div className="mt-3">
      <button className="btn-secondary w-full" onClick={open}>
        <Icon name="share" className="h-5 w-5" /> {t("Share result")}
      </button>
      {failed && <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t("The picture could not be made.")}</p>}
      <dialog
        ref={dialog}
        aria-label={t("Share result")}
        className="m-auto max-h-[calc(100dvh-1rem)] w-[min(28rem,calc(100vw-2rem))] overflow-auto rounded-2xl border border-line bg-surface p-4 text-ink shadow-xl backdrop:bg-black/50"
      >
        {picture && (
          // eslint-disable-next-line @next/next/no-img-element -- drawn in this page a moment ago
          <img src={picture.url} alt={t("Picture of the result")} className="mx-auto max-h-[65dvh] w-auto rounded-xl border border-line" />
        )}
        <div className="mt-3 flex gap-2">
          <button className="btn-secondary flex-1" onClick={() => dialog.current?.close()}>{t("Close")}</button>
          {picture && (
            <a className={`${canShare ? "btn-secondary" : "btn-primary"} flex-1`} href={picture.url} download={fileName}>{t("Save")}</a>
          )}
          {canShare && (
            // Closing the share menu without choosing anything is not an error.
            <button className="btn-primary flex-1" onClick={() => void navigator.share({ files: [picture.file] }).catch(() => {})}>{t("Share")}</button>
          )}
        </div>
      </dialog>
    </div>
  );
}
