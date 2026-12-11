/** Only same-origin relative paths are allowed as post-login destinations. */
export function safeCallbackUrl(v: string | string[] | undefined | null, fallback = "/"): string {
  if (typeof v !== "string" || !v.startsWith("/") || v.startsWith("//") || v.includes("\\") || /[\r\n]/.test(v)) {
    return fallback;
  }
  return v;
}
