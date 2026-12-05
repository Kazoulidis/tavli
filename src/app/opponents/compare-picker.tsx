"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function ComparePicker({ players }: { players: { id: number; name: string }[] }) {
  const router = useRouter();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (a && b && a !== b) router.push(`/opponents/${a}/${b}`);
      }}
    >
      <div className="label">Compare two players</div>
      {/* The two pickers stay side by side with "vs" between them; Show sits under them on a phone. */}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <select aria-label="Player" className="input" value={a} onChange={(e) => setA(e.target.value)}>
            <option value="">Player…</option>
            {players.map((p) => <option key={p.id} value={p.id} disabled={String(p.id) === b}>{p.name}</option>)}
          </select>
          <span className="text-sm font-semibold text-muted">vs</span>
          <select aria-label="Opponent" className="input" value={b} onChange={(e) => setB(e.target.value)}>
            <option value="">Player…</option>
            {players.map((p) => <option key={p.id} value={p.id} disabled={String(p.id) === a}>{p.name}</option>)}
          </select>
        </div>
        <button className="btn-primary" disabled={!a || !b || a === b}>Show</button>
      </div>
    </form>
  );
}
