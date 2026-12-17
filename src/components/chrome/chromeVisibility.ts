export type ChromeVisibility = "shown" | "hidden";

export function nextChromeVisibility(
  current: ChromeVisibility,
  scrollY: number,
  previousScrollY: number,
  topRevealZone: number,
): ChromeVisibility {
  const delta = scrollY - previousScrollY;
  if (delta > 0) return "hidden";
  if (scrollY <= topRevealZone && (delta < 0 || current === "shown")) return "shown";
  return current;
}
