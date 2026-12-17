/**
 * Updates only the named catalog filter parameters. Tracking and other query
 * parameters stay intact when a visitor changes or clears catalog filters.
 */
export function patchFilterSearchParams(
  current: URLSearchParams,
  filterKeys: readonly string[],
  values: Record<string, string | string[] | undefined>,
): string {
  const next = new URLSearchParams(current);

  for (const key of filterKeys) {
    const rawValue = values[key];
    const value = (Array.isArray(rawValue) ? rawValue : [rawValue ?? ""])
      .map((item) => item.trim())
      .filter(Boolean);
    next.delete(key);
    for (const item of value) next.append(key, item);
  }

  return next.toString();
}
