import Link from "next/link";
import { Suspense } from "react";
import type { ReactNode } from "react";
import { PageHero } from "@/components/content/PageHero";
import { TireIqLegacyTopicRedirect } from "@/components/content/TireIqLegacyTopicRedirect";
import type { CmsTireIqCategory } from "@/lib/content/types";
import styles from "./TireIqCategoryDirectory.module.css";

export function formatArticleCount(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  const word = mod100 >= 11 && mod100 <= 14 ? "статей" : mod10 === 1 ? "статья" : mod10 >= 2 && mod10 <= 4 ? "статьи" : "статей";
  return `${count} ${word}`;
}

export function TireIqCategoryDirectory({ categories, actions }: { categories: CmsTireIqCategory[]; actions?: ReactNode }) {
  const orderedCategories = [...categories].sort((a, b) => Number(b.articleCount > 0) - Number(a.articleCount > 0));
  return <div data-main-chrome-tone="light">
    <Suspense fallback={null}><TireIqLegacyTopicRedirect /></Suspense>
    <PageHero
      kicker="Инженерные решения для подбора и эксплуатации"
      title="Tire IQ"
      description="Методики подбора, диагностики и эксплуатации шин для fleet-операторов и технических специалистов."
      breadcrumbs={[{ href: "/", label: "Главная" }, { href: "/tire-iq", label: "Tire IQ" }]}
      actions={actions}
      density="compact"
    />
    <main className={styles.body}>
      <h2>Категории базы знаний</h2>
      {categories.length ? <ul className={styles.grid}>{orderedCategories.map((category) => <li key={category.id}>
        <Link href={`/tire-iq/${category.slug}`} className={styles.card}>
          <h3>{category.name}</h3>
          <span>{formatArticleCount(category.articleCount)}</span>
        </Link>
      </li>)}</ul> : <p>Категории Tire IQ скоро появятся.</p>}
    </main>
  </div>;
}
