"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { TIRE_IQ_TAXONOMY } from "@/lib/content/tireIqTaxonomy";

export function TireIqLegacyTopicRedirect() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const topic = searchParams.get("topic");
  useEffect(() => {
    if (topic && TIRE_IQ_TAXONOMY.some((item) => item.value === topic)) {
      router.replace(`/tire-iq/${encodeURIComponent(topic)}`);
    }
  }, [router, topic]);
  return null;
}
