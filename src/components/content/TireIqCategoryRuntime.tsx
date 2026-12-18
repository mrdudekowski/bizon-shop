"use client";

import { useEffect, useState } from "react";
import { TireIqCategoryDirectory } from "@/components/content/TireIqCategoryDirectory";
import { fetchBrowserPublishedList } from "@/lib/content/browserPublishedClient";
import type { CmsTireIqCategory } from "@/lib/content/types";
import { TireIqPrimaryActions } from "./TireIqPrimaryActions";

export function TireIqCategoryRuntime({ categories: initialCategories }: { categories: CmsTireIqCategory[] }) {
  const [categories, setCategories] = useState(initialCategories);

  useEffect(() => {
    const controller = new AbortController();
    void fetchBrowserPublishedList<CmsTireIqCategory>("/v1/tire-iq/categories", controller.signal)
      .then(setCategories)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) console.warn("Could not refresh Tire IQ categories; showing generated content.", error);
      });
    return () => controller.abort();
  }, []);

  return <>
    <TireIqPrimaryActions hasKnowledge={categories.length > 0} />
    <TireIqCategoryDirectory categories={categories} />
  </>;
}
