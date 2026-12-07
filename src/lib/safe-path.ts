/**
 * The page to open after signing in, kept on this site. The value is parsed the way a
 * browser would read it, so "//host", "/\host" and tricks such as "/<tab>/host"
 * (browsers drop tabs and newlines inside URLs) all fall back to the home page.
 */
export function sameSitePath(next: string) {
  if (!next.startsWith("/")) return "/";
  try {
    const url = new URL(next, "http://same.invalid");
    return url.origin === "http://same.invalid" ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}
