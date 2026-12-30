"use client";

import { useState, useTransition } from "react";
import { adminBackupNow, adminClearHistory, adminDeleteBackup, adminRevertChange } from "@/app/actions/admin";
import { useT } from "@/components/i18n";

export type ChangeRow = { id: number; at: string; actorName: string; summary: string; reverted: string | null };
export type BackupRow = { name: string; size: string; at: string; kind: "daily" | "restore" | "update" };

/** Recent admin corrections, newest first, each with an Undo while it still applies. */
export function ChangeHistory({ changes }: { changes: ChangeRow[] }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  if (changes.length === 0) return <p className="p-4 text-sm text-muted">{t("No admin changes yet.")}</p>;
  return (
    <div>
      {message && <p className={`px-4 pt-3 text-sm ${message.ok ? "text-felt" : "text-danger"}`}>{message.text}</p>}
      <ul className="divide-y divide-line">
        {changes.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 p-3 sm:px-4">
            <div className="min-w-0 text-sm">
              <div className={c.reverted ? "text-muted line-through" : "font-semibold"}>{t(c.summary)}</div>
              <div className="text-xs text-muted">
                {c.actorName} · {c.at}
                {c.reverted && <> · {t("undone {0}", c.reverted)}</>}
              </div>
            </div>
            {!c.reverted && (
              <button
                className="btn-secondary shrink-0"
                disabled={pending}
                onClick={() => {
                  setBusyId(c.id);
                  start(async () => {
                    const res = await adminRevertChange(c.id);
                    setMessage(res.error ? { ok: false, text: t(res.error) } : { ok: true, text: t("Undone: {0}", t(c.summary)) });
                    setBusyId(null);
                  });
                }}
              >
                {pending && busyId === c.id ? t("Undoing…") : t("Undo")}
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="border-t border-line p-3 text-right sm:px-4">
        <button
          className="btn-danger px-3 py-1.5"
          disabled={pending}
          onClick={() => {
            if (!confirm(t("Clear the whole list? The changes themselves stay, but none of them can be undone any more."))) return;
            start(async () => {
              const res = await adminClearHistory();
              setMessage(res.error ? { ok: false, text: t(res.error) } : null);
            });
          }}
        >
          {t("Clear history")}
        </button>
      </div>
    </div>
  );
}

/** The server's saved backups: one a day, plus the copies made before each restore and update. */
export function SavedBackups({ files, keep }: { files: BackupRow[]; keep: number }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {keep > 0
            ? t("A full backup is saved on the server once a day, keeping the last {0}.", keep)
            : t("Daily backups are switched off (TAVLI_AUTO_BACKUPS=0).")}
        </p>
        {keep > 0 && (
          <button
            className="btn-secondary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await adminBackupNow();
                setMessage(res.error ? t(res.error) : t("Saved today's backup."));
              })
            }
          >
            {pending ? t("Saving…") : t("Back up now")}
          </button>
        )}
      </div>
      {message && <p className="text-sm text-felt">{message}</p>}
      {files.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {files.map((f) => (
            <li key={f.name} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="truncate font-semibold">{f.kind === "daily" ? t("Daily backup") : f.kind === "update" ? t("Before an update") : t("Before a restore")}</div>
                <div className="text-xs text-muted">{f.at} · {f.size}</div>
              </div>
              <div className="flex shrink-0 gap-4">
                <a href={`/backup/files/${f.name}`} className="font-semibold text-felt hover:underline">{t("Download")}</a>
                <button
                  className="font-semibold text-danger hover:underline"
                  disabled={pending}
                  onClick={() => {
                    if (!confirm(t("Delete the backup from {0}? It cannot be brought back.", f.at))) return;
                    start(async () => {
                      const res = await adminDeleteBackup(f.name);
                      setMessage(res.error ? t(res.error) : t("Backup deleted."));
                    });
                  }}
                >
                  {t("Delete")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
