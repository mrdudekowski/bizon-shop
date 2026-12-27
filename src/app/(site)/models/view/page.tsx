import { TireModelRuntimeRoute } from "@/components/catalog/TireModelRuntimeRoute";
import { createPageMetadata } from "@/lib/seo/metadata";

// The static shell is shared by every query. The loaded model supplies its canonical URL.
export const metadata = {
  ...createPageMetadata({ title: "Модель шины", path: "/models/view/" }),
  alternates: null,
};

export default function RuntimeTireModelPage() {
  return <TireModelRuntimeRoute />;
}
