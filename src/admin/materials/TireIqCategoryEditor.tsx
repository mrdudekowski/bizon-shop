"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { browserAdminClient } from "@/admin/client/localStore";
import type { TireIqCategoryDraft } from "@/admin/domain/types";
import styles from "./TireIqCategoryEditor.module.css";

export function TireIqCategoryEditor({ id }: { id: string }) {
  const [category, setCategory] = useState<TireIqCategoryDraft | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [sortOrder, setSortOrder] = useState(0);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!id) return;
    void browserAdminClient().listTireIqCategories().then((items) => {
      const current = items.find((item) => item.id === id) ?? null;
      setCategory(current);
      if (current) { setName(current.name); setSlug(current.slug); setSortOrder(current.sortOrder); }
    }).catch(() => setMessage("Не удалось загрузить категорию."));
  }, [id]);

  async function save() {
    setMessage("");
    try {
      const client = browserAdminClient();
      const currentId = id || category?.id;
      const saved = currentId
        ? await client.saveTireIqCategory(currentId, { id: currentId, name, slug, sortOrder, status: category?.status ?? "draft" })
        : await client.createTireIqCategory({ name, slug });
      setCategory(saved);
      setMessage("Категория сохранена.");
    } catch { setMessage("Не удалось сохранить категорию. Проверьте название и адрес."); }
  }

  return <main className={styles.page}>
    <Link href="/materials/">← К категориям Tire IQ</Link>
    <h1>{id ? "Категория Tire IQ" : "Новая категория"}</h1>
    <section className={styles.fields}>
      <label>Название<input value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label>Адрес<input value={slug} onChange={(event) => setSlug(event.target.value)} /><span className="fieldHint">Часть ссылки на категорию. После публикации изменение адреса поменяет её URL.</span></label>
      <details><summary>Порядок отображения</summary><label>Порядок<input type="number" value={sortOrder} onChange={(event) => setSortOrder(Number(event.target.value))} /><span className="fieldHint">Категории с меньшим числом идут выше.</span></label></details>
    </section>
    {message ? <p role="status">{message}</p> : null}
    <div className={styles.actions}><button className="primary" type="button" onClick={() => void save()}>Сохранить</button>
      {category ? <Link href={`/materials/category/?id=${encodeURIComponent(category.id)}`}>Открыть статьи категории</Link> : null}</div>
  </main>;
}
