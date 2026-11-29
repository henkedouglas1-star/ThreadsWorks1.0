/** Detect installed web apps without relying on a spoofable browser user agent. */
export function isStandaloneWebApp(
  view: Pick<Window, "matchMedia"> | undefined = typeof window === "undefined" ? undefined : window,
  browser: (Navigator & { standalone?: boolean }) | undefined = typeof navigator === "undefined" ? undefined : navigator,
): boolean {
  if (browser?.standalone === true) return true;
  try { return view?.matchMedia("(display-mode: standalone)").matches === true; }
  catch { return false; }
}
