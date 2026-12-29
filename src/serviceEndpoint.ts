// A fixed same-origin function address is the only relative service route.
export const VERCEL_PROXY = "/api/alpha";
export function serviceOrigin(value: string | undefined, proxy = false): string {
  if (proxy) return VERCEL_PROXY;
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && url.origin === value.replace(/\/$/, "") &&
        !url.username && !url.password) return url.origin;
  } catch { /* never attach authentication to an invalid origin */ }
  return "";
}
export function serviceUrl(origin: string, path: string) {
  return origin === VERCEL_PROXY
    ? VERCEL_PROXY + "?route=" + encodeURIComponent(path)
    : origin + path;
}
