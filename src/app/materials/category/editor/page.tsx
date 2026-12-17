"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { TireIqCategoryEditor } from "@/admin/materials/TireIqCategoryEditor";

function CategoryEditorRoute() {
  const id = useSearchParams().get("id") ?? "";
  return <TireIqCategoryEditor id={id} />;
}

export default function Page() {
  return <Suspense fallback={<main>Загружаем категорию…</main>}><CategoryEditorRoute /></Suspense>;
}
