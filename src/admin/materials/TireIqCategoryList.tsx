"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { browserAdminClient } from "@/admin/client/localStore";
import type { TireIqCategoryDraft } from "@/admin/domain/types";
import styles from "@/admin/ui/catalog.module.css";

export function TireIqCategoryList() {
  const [categories, setCategories] = useState<TireIqCategoryDraft[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [uncategorized, setUncategorized] = useState<{ id: string; title: string; status: string }[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function reload() {
    setLoading(true);
    try {
      const client = browserAdminClient();
      const [nextCategories, materials] = await Promise.all([client.listTireIqCategories(), client.listMaterials()]);
      setCategories(nextCategories);
      setCounts(Object.fromEntries(nextCategories.map((category) => [category.id, materials.filter((item) => item.categoryId === category.id).length])));
      setUncategorized(materials.filter((item) => !item.categoryId));
      setError("");
    } catch {
      setError("Не удалось загрузить категории Tire IQ.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void reload(); }, []);

  return <main>
    <header className={styles.pageHead}><div><h1>Tire IQ</h1><p className="subheading">Категории базы знаний и статьи внутри них.</p></div><div><Link href="/materials/category/editor/">Добавить категорию</Link></div></header>
    {error ? <p role="alert">{error}</p> : null}
    {loading ? <p>Загружаем категории…</p> : categories.length === 0 ? <p>Категорий пока нет.</p> : <ul className={styles.catalogList}>
      {categories.map((category) => <li key={category.id} className={styles.catalogRow}>
        <div><h2><Link href={`/materials/category/?id=${encodeURIComponent(category.id)}`}>{category.name}</Link></h2><p>{counts[category.id] ?? 0} статей · {category.status === "on_site" ? "опубликована" : category.status === "hidden" ? "скрыта" : "черновик"}{category.hasUnpublishedDraft ? " · есть изменения" : ""}</p></div>
        <Link href={`/materials/category/editor/?id=${encodeURIComponent(category.id)}`}>Изменить</Link>
        {category.status === "on_site" && !category.hasUnpublishedDraft
          ? <button type="button" onClick={async () => { await browserAdminClient().hideTireIqCategory(category.id); await reload(); }}>Скрыть</button>
          : <button type="button" onClick={async () => { await browserAdminClient().publishTireIqCategory(category.id); await reload(); }}>{category.status === "on_site" ? "Опубликовать изменения" : "Опубликовать категорию"}</button>}
      </li>)}
    </ul>}
    {uncategorized.length ? <section><h2>Без категории</h2><ul className={styles.catalogList}>{uncategorized.map((article) => <li className={styles.catalogRow} key={article.id}><Link href={`/materials/editor/?id=${encodeURIComponent(article.id)}`}>{article.title}</Link><span>{article.status}</span></li>)}</ul></section> : null}
  </main>;
}
