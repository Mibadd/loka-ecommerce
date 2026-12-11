const BASE = "http://loka.local";

/**
 * Only same-origin destinations are allowed after login. Relative paths are always
 * candidates; an absolute URL is accepted only when `origin` is given and matches it
 * exactly (scheme, host and port). Returns the normalized path, or `fallback`.
 */
export function safeCallbackUrl(v: string | string[] | undefined | null, origin?: string | null, fallback = "/"): string {
  if (typeof v !== "string") return fallback;
  if (origin && !v.startsWith("/")) {
    if (/[\x00-\x1f\x7f]/.test(v)) return fallback;
    let abs: URL;
    let own: URL;
    try {
      abs = new URL(v);
      own = new URL(origin);
    } catch {
      return fallback;
    }
    if (abs.origin === "null" || abs.origin !== own.origin || abs.username || abs.password) return fallback;
    return safeCallbackUrl(abs.pathname + abs.search + abs.hash, null, fallback);
  }
  if (!v.startsWith("/") || v.startsWith("//") || v.includes("\\")) return fallback;
  // Control characters (tab, CR, LF, ...) are stripped by URL parsers and can turn "/\t/evil.com" into "//evil.com".
  if (/[\x00-\x1f\x7f]/.test(v)) return fallback;
  let url: URL;
  try {
    url = new URL(v, BASE);
  } catch {
    return fallback;
  }
  if (url.origin !== BASE) return fallback;
  const out = url.pathname + url.search + url.hash;
  return out.startsWith("//") ? fallback : out;
}

/** The request's own origin from forwarded/host headers (for `safeCallbackUrl`). */
export function originFromHeaders(h: { get(name: string): string | null }): string | null {
  const host = (h.get("x-forwarded-host") ?? h.get("host"))?.split(",")[0].trim();
  if (!host) return null;
  const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0].trim();
  return `${proto === "https" ? "https" : "http"}://${host}`;
}
