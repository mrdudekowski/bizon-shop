export type ResponsiveBreakpoint = "tablet-layout" | "wide-layout";
export type BreakpointEdge = "below" | "at-or-above";

/** Reads the emitted Tailwind theme token so runtime behavior shares CSS breakpoints. */
export function matchResponsiveBreakpoint(
  breakpoint: ResponsiveBreakpoint,
  edge: BreakpointEdge,
): MediaQueryList | null {
  if (typeof window === "undefined" || typeof document === "undefined") return null;

  const value = window.getComputedStyle(document.documentElement)
    .getPropertyValue(`--breakpoint-${breakpoint}`)
    .trim();

  if (!value) return null;

  const operator = edge === "below" ? "<" : ">=";
  return window.matchMedia(`(width ${operator} ${value})`);
}
