import { redirect } from "next/navigation";
import { createPageMetadata } from "@/lib/seo/metadata";

export const metadata = createPageMetadata({
  title: "Заявка Bizon",
  description: "Оставьте заявку на шины BIZON.",
  path: "/cart",
  noIndex: true,
});

export default function CartRoutePage() {
  redirect("/contact");
}
