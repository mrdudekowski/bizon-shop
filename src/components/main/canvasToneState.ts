export type CanvasTone = "light" | "dark";

type MarkerRect = Pick<DOMRectReadOnly, "top" | "bottom">;

type CanvasMarkerRects = {
  homeShop?: MarkerRect | null;
  categories?: MarkerRect | null;
  shopFooter?: MarkerRect | null;
};

export function getCanvasTone(
  pathname: string | null | undefined,
  markers: CanvasMarkerRects,
  viewportHeight: number,
): CanvasTone | null {
  const normalizedPath = pathname?.replace(/\/+$/, "") || "/";

  if (normalizedPath === "/") {
    const section = markers.homeShop;
    if (!section) return null;
    const exitThreshold = viewportHeight * 0.12;
    return section.bottom > exitThreshold && section.top < viewportHeight ? "dark" : "light";
  }

  if (normalizedPath === "/shop") {
    const categories = markers.categories;
    const footer = markers.shopFooter;
    if (!categories || !footer) return null;
    return categories.bottom <= 0 && footer.top > viewportHeight ? "light" : "dark";
  }

  return null;
}
