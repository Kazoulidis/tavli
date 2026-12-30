/** More than any sign-in or registration needs. */
const MAX_BYTES = 16 * 1024;

/**
 * The JSON object of a request from someone who has not signed in. Reading stops at a small size, so nobody can
 * fill the server's memory with an endless body. Throws when it is too large or not a JSON object.
 */
export async function smallJson(req: Request): Promise<Record<string, unknown>> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error("Too large.");
    }
    chunks.push(value);
  }
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!value || typeof value !== "object") throw new Error("Not an object.");
  return value as Record<string, unknown>;
}
