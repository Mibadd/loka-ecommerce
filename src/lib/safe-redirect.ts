const BASE = "http://loka.local";

/** Only same-origin relative paths are allowed as post-login destinations. Returns the normalized path. */
export function safeCallbackUrl(v: string | string[] | undefined | null, fallback = "/"): string {
  if (typeof v !== "string" || !v.startsWith("/") || v.startsWith("//") || v.includes("\\")) return fallback;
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
