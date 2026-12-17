// Next 15 static export rejects an empty parameter list for a dynamic route.
// This reserved value is outside the CMS slug alphabet and always resolves to notFound().
export const EMPTY_TIRE_IQ_SLUG = "__empty_tire_iq__";

/**
 * @template { { slug: string } } T
 * @param {T[]} paths
 * @param {T} fallback
 * @returns {T[]}
 */
export function tireIqStaticParams(paths, fallback) {
  return paths.length > 0 ? paths : [fallback];
}
