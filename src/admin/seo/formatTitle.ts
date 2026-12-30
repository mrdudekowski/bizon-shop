export const SITE_NAME = "Bizon Tires";

export function formatTitle(title?: string): string {
  if (title === undefined) return `${SITE_NAME} — Премиальная большегрузная резина`;

  const plain = title.trim().replace(/(?:\s*\|\s*Bizon Tires)+$/iu, "").trim();
  return !plain || /^Bizon Tires$/iu.test(plain) ? SITE_NAME : `${plain} | ${SITE_NAME}`;
}
