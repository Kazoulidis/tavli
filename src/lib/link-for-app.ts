import "server-only";
import QRCode from "qrcode";

/**
 * A one-time link as the Android app shows it: the address, and its QR code as rows of 0 and 1 (the app has
 * no QR library of its own). `base` is the server's address as the app knows it.
 */
export function linkForApp(link: { id: number; token: string; expiresAt: number }, path: "/join?invite=" | "/reset?token=", base: unknown, req: Request) {
  const origin = typeof base === "string" && /^https?:\/\/[^/?#\s]+$/.test(base) ? base : new URL(req.url).origin;
  const url = origin + path + encodeURIComponent(link.token);
  const { size, data } = QRCode.create(url, { errorCorrectionLevel: "M" }).modules;
  const qr = Array.from({ length: size }, (_, y) => Array.from(data.slice(y * size, (y + 1) * size), (v) => (v ? "1" : "0")).join(""));
  return { ...link, url, qr };
}
