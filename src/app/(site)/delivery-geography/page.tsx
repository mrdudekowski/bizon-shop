import { StaticRedirect, staticRedirectMetadata } from "@/components/seo/StaticRedirect";

const TARGET = "/recovery/";

export const metadata = staticRedirectMetadata(TARGET, "Восстановление и утилизация", "Переход на страницу восстановления и утилизации.");

export default function DeliveryGeographyPage() {
  return <StaticRedirect href={TARGET} label="Восстановление и утилизация" />;
}
