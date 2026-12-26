// Only used when an embedded Cloud preview cannot return its session cookie.
let previewToken = "";
export function usePreviewToken(token: string) {
  previewToken = token;
}
export function api(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  if (previewToken) headers.set("x-tik-session", previewToken);
  return fetch("/api/v1/" + path, { ...options, headers, cache: "no-store" });
}
