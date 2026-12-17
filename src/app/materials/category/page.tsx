"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { TireIqCategoryWorkspace } from "@/admin/materials/TireIqCategoryWorkspace";

function CategoryRoute() {
  const id = useSearchParams().get("id") ?? "";
  return <TireIqCategoryWorkspace id={id} />;
}

export default function Page() {
  return <Suspense fallback={<main>Загружаем категорию…</main>}><CategoryRoute /></Suspense>;
}
