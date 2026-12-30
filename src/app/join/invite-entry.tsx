"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/components/i18n";

/** For someone who was sent an invite link but opened the sign-in page: paste it here. */
export function InviteEntry() {
  const t = useT();
  const router = useRouter();
  const [text, setText] = useState("");
  const token = /(?:[?&]invite=)?([\w-]{20,})(?:&.*)?$/.exec(text.trim())?.[1];
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (token) router.push(`/join?invite=${encodeURIComponent(token)}`);
      }}
    >
      <label className="block">
        <span className="label">{t("Have an invite link? Paste it here")}</span>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} inputMode="url" autoCapitalize="none" autoComplete="off" />
      </label>
      <button className="btn-primary w-full" disabled={!token}>{t("Continue")}</button>
    </form>
  );
}
