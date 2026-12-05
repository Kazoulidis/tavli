"use client";

import { useRef, useState } from "react";

/** Download a full backup, or restore one (which replaces everything). */
export function BackupPanel() {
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
      const data = await res.json().catch(() => ({ error: `Merge failed (${res.status}).` }));
      if (!res.ok || data.error) {
        setMergeMsg({ ok: false, text: data.error ?? `Merge failed (${res.status}).` });
        return;
      }
      setMergeMsg({
        ok: true,
        text: `Added ${data.matchesAdded} matches (${data.matchesSkipped} already here). ${data.playersCreated} new players, ${data.playersMatched} matched by name.`,
      });
    } catch {
      setMergeMsg({ ok: false, text: "Merge failed: could not reach the server." });
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!file) return;
    if (!confirm(`Replace ALL players, matches and photos with the contents of ${file.name}? You will be signed out.`)) return;
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/backup/import", { method: "POST", body });
      const data = await res.json().catch(() => ({ error: `Restore failed (${res.status}).` }));
      if (!res.ok || data.error) {
        setError(data.error ?? `Restore failed (${res.status}).`);
        return;
      }
      alert(`Restored ${data.users} people, ${data.matches} matches and ${data.rounds} rounds. Sign in again.`);
      // A full page load on purpose: every cached page now shows data that no longer exists.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/login";
    } catch {
      setError("Restore failed: could not reach the server.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          One JSON file with every player (including logins), photo, match and round.
        </p>
        <a href="/backup/export" className="btn-primary" download>
          Download backup
        </a>
      </div>
      <div className="space-y-2 border-t border-line pt-4">
        <p className="text-sm text-muted">
          Restoring replaces everything with the file&apos;s contents. The current data is saved first to{" "}
          <code className="text-xs">data/backups/</code> on the server.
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
            {file ? "Choose another file" : "Choose backup file"}
          </button>
          {file && <span className="min-w-0 truncate text-sm">{file.name}</span>}
          <button className="btn-danger" onClick={restore} disabled={!file || busy}>
            {busy ? "Restoring…" : "Restore"}
          </button>
        </div>
        {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      </div>
      <div className="space-y-2 border-t border-line pt-4">
        <p className="text-sm text-muted">
          <b className="text-ink">Merge a backup</b> adds its matches to the ones already here and changes nothing else:
          the way to bring matches from the Android app&apos;s offline mode onto the server. Players are matched by name;
          merging the same file twice adds nothing the second time.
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
          {busy ? "Working…" : "Merge a backup"}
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
