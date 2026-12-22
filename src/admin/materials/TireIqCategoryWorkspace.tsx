"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { browserAdminClient } from "@/admin/client/localStore";
import type { TireIqCategoryDraft } from "@/admin/domain/types";
import styles from "@/admin/ui/catalog.module.css";

export function TireIqCategoryWorkspace({ id }: { id: string }) {
  const router = useRouter();
  const [category, setCategory] = useState<TireIqCategoryDraft | null>(null);
  const [articles, setArticles] = useState<{ id: string; title: string; status: string }[]>([]);
  const [error, setError] = useState("");

  async function reload() {
    try {
      const client = browserAdminClient();
      const [categories, materials] = await Promise.all([client.listTireIqCategories(), client.listMaterials()]);
      setCategory(categories.find((item) => item.id === id) ?? null);
      setArticles(materials.filter((item) => item.categoryId === id));
    } catch { setError("Не удалось загрузить категорию."); }
  }
  useEffect(() => { void reload(); }, [id]);

  async function createArticle() {
    if (!category) return;
    const title = window.prompt("Название статьи");
    if (!title?.trim()) return;
    try {
      const client = browserAdminClient();
      const material = await client.createMaterial({ title: title.trim(), kind: "article", categoryId: id });
      router.push(`/materials/editor/?id=${encodeURIComponent(material.id)}`);
    } catch { setError("Не удалось создать статью."); }
  }

  if (error) return <main><p role="alert">{error}</p></main>;
  if (!category) return <main><p>Загружаем категорию…</p></main>;
  return <main>
    <Link href="/materials/">← К категориям Tire IQ</Link>
    <header className={styles.pageHead}><div><h1>{category.name}</h1><p className="subheading">Статьи в этой категории.</p></div><button className="primary" type="button" onClick={() => void createArticle()}>Добавить статью</button></header>
    {articles.length === 0 ? <p>В категории пока нет статей. <Link href="/materials/?view=articles">Показать все статьи и черновики без категории</Link>.</p> : <ul className={styles.catalogList}>{articles.map((item) => <li className={styles.catalogRow} key={item.id}><Link href={`/materials/editor/?id=${encodeURIComponent(item.id)}`}>{item.title}</Link><span>{item.status === "on_site" ? "Опубликовано" : item.status === "hidden" ? "Скрыто" : "Черновик"}</span></li>)}</ul>}
  </main>;
}
