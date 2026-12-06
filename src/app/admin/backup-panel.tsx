"use client";

import { useRef, useState } from "react";
import { useT } from "@/components/i18n";

/** Download a full backup, or restore one (which replaces everything). */
export function BackupPanel() {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mergeInput = useRef<HTMLInputElement>(null);
  const [mergeMsg, setMergeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const merge = async (picked: File) => {
    setBusy(true);
    setMergeMsg(null);
    try {
      const body = new FormData();
      body.set("file", picked);
      const res = await fetch("/backup/merge", { method: "POST", body });
      const data = await res.json().catch(() => ({ error: t("Merge failed ({0}).", res.status) }));
      if (!res.ok || data.error) {
        setMergeMsg({ ok: false, text: data.error ? t(data.error) : t("Merge failed ({0}).", res.status) });
        return;
      }
      setMergeMsg({
        ok: true,
        text: t("Added {0} matches ({1} already here). {2} new players, {3} matched by name.", data.matchesAdded, data.matchesSkipped, data.playersCreated, data.playersMatched),
      });
    } catch {
      setMergeMsg({ ok: false, text: t("Merge failed: could not reach the server.") });
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!file) return;
    if (!confirm(t("Replace ALL players, matches and photos with the contents of {0}? You will be signed out.", file.name))) return;
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/backup/import", { method: "POST", body });
      const data = await res.json().catch(() => ({ error: t("Restore failed ({0}).", res.status) }));
      if (!res.ok || data.error) {
        setError(data.error ? t(data.error) : t("Restore failed ({0}).", res.status));
        return;
      }
      alert(t("Restored {0} people, {1} matches and {2} rounds. Sign in again.", data.users, data.matches, data.rounds));
      // A full page load on purpose: every cached page now shows data that no longer exists.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/login";
    } catch {
      setError(t("Restore failed: could not reach the server."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {t("One JSON file with every player (including logins), photo, match and round.")}
        </p>
        <a href="/backup/export" className="btn-primary" download>
          {t("Download backup")}
        </a>
      </div>
      <div className="space-y-2 border-t border-line pt-4">
        <p className="text-sm text-muted">
          {t("Restoring replaces everything with the file's contents. The current data is saved first to {0} on the server.", "data/backups/")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={input}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <button className="btn-secondary" onClick={() => input.current?.click()} disabled={busy}>
            {file ? t("Choose another file") : t("Choose backup file")}
          </button>
          {file && <span className="min-w-0 truncate text-sm">{file.name}</span>}
          <button className="btn-danger" onClick={restore} disabled={!file || busy}>
            {busy ? t("Restoring…") : t("Restore")}
          </button>
        </div>
        {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      </div>
      <div className="space-y-2 border-t border-line pt-4">
        <p className="text-sm text-muted">
          <b className="text-ink">{t("Merge a backup")}</b>{" "}
          {t("adds its matches to the ones already here and changes nothing else: the way to bring matches from the Android app's offline mode onto the server. Players are matched by name; merging the same file twice adds nothing the second time.")}
        </p>
        <input
          ref={mergeInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            e.target.value = "";
            if (picked) void merge(picked);
          }}
        />
        <button className="btn-secondary" onClick={() => mergeInput.current?.click()} disabled={busy}>
          {busy ? t("Working…") : t("Merge a backup")}
        </button>
        {mergeMsg && (
          <p className={`rounded-lg px-3 py-2 text-sm ${mergeMsg.ok ? "bg-felt-soft text-felt" : "bg-danger-soft text-danger"}`}>
            {mergeMsg.text}
          </p>
        )}
      </div>
    </div>
  );
}
