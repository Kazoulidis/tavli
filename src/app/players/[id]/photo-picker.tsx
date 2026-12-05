"use client";

import { useRef, useState, useTransition } from "react";
import { removeAvatar, uploadAvatar } from "@/app/actions/users";

const SIZE = 384;

/** Crops the picked image to a centred square and shrinks it before upload. */
async function toSquareJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  canvas.getContext("2d")!.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    SIZE,
    SIZE,
  );
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read that picture."))), "image/jpeg", 0.85),
  );
}

export function PhotoPicker({ userId, hasPhoto }: { userId: number; hasPhoto: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          start(async () => {
            setError(null);
            try {
              const blob = await toSquareJpeg(file);
              const fd = new FormData();
              fd.set("userId", String(userId));
              fd.set("photo", new File([blob], "photo.jpg", { type: "image/jpeg" }));
              const res = await uploadAvatar(fd);
              if (res.error) setError(res.error);
            } catch {
              setError("Could not read that picture.");
            }
          });
        }}
      />
      <button className="btn-secondary min-h-9 px-3 py-1.5" disabled={pending} onClick={() => input.current?.click()}>
        {pending ? "Saving…" : hasPhoto ? "Change photo" : "Add photo"}
      </button>
      {hasPhoto && (
        <button
          className="min-h-9 rounded-lg px-2 text-sm font-semibold text-danger hover:bg-danger-soft"
          disabled={pending}
          onClick={() => {
            if (confirm("Remove this photo?")) start(async () => void (await removeAvatar(userId)));
          }}
        >
          Remove
        </button>
      )}
      {error && <span className="w-full text-sm text-danger">{error}</span>}
    </div>
  );
}
