export type BackToTopMode = "near-footer" | "floating";

export function getBackToTopMode(pathname: string | null | undefined): BackToTopMode {
  const normalizedPath = pathname?.replace(/\/+$/, "") || "/";
  return normalizedPath === "/" ? "near-footer" : "floating";
}

export function shouldShowBackToTop(pathname: string | null | undefined, scrollY: number): boolean {
  return getBackToTopMode(pathname) === "near-footer" || scrollY > 0;
}
