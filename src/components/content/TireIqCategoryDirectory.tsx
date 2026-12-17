import Link from "next/link";
import { Suspense } from "react";
import { PageHero } from "@/components/content/PageHero";
import { TireIqLegacyTopicRedirect } from "@/components/content/TireIqLegacyTopicRedirect";
import type { CmsTireIqCategory } from "@/lib/content/types";
import styles from "./TireIqCategoryDirectory.module.css";

export function TireIqCategoryDirectory({ categories }: { categories: CmsTireIqCategory[] }) {
  return <div data-main-chrome-tone="light">
    <Suspense fallback={null}><TireIqLegacyTopicRedirect /></Suspense>
    <PageHero
      kicker="Инженерные решения для подбора и эксплуатации"
      title="Tire IQ"
      description="Методики подбора, диагностики и эксплуатации шин для fleet-операторов и технических специалистов."
      breadcrumbs={[{ href: "/", label: "Главная" }, { href: "/tire-iq", label: "Tire IQ" }]}
    />
    <main className={styles.body}>
      <h2>Категории базы знаний</h2>
      {categories.length ? <ul className={styles.grid}>{categories.map((category) => <li key={category.id}>
        <Link href={`/tire-iq/${category.slug}`} className={styles.card}>
          <h3>{category.name}</h3>
          <span>{category.articleCount} статей</span>
        </Link>
      </li>)}</ul> : <p>Категории Tire IQ скоро появятся.</p>}
    </main>
  </div>;
}
