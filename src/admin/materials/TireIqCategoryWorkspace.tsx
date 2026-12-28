"use client";

import Link from "next/link";
import { Icon } from "@/admin/ui/Icon";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { browserAdminClient } from "@/admin/client/localStore";
import type { TireIqCategoryDraft } from "@/admin/domain/types";
import styles from "@/admin/ui/catalog.module.css";
import categoryStyles from "./TireIqCategoryEditor.module.css";

export function TireIqCategoryWorkspace({ id }: { id: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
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
    if (!category || !title.trim() || creating) return;
    setCreating(true);
    setCreateError("");
    try {
      const client = browserAdminClient();
      const material = await client.createMaterial({ title: title.trim(), kind: "article", categoryId: id });
      router.push(`/materials/editor/?id=${encodeURIComponent(material.id)}`);
    } catch {
      setCreateError("Не удалось создать статью. Повторите попытку.");
      setCreating(false);
    }
  }

  if (error) return <main><p role="alert">{error}</p></main>;
  if (!category) return <main><p>Загружаем категорию…</p></main>;
  return <main>
    <Link className={categoryStyles.back} href="/materials/"><Icon name="back" size={18} />К категориям Tire IQ</Link>
    <header className={styles.pageHead}><div><h1>{category.name}</h1><p className="subheading">Статьи в этой категории.</p></div><button className="primary" type="button" onClick={() => dialog.current?.showModal()}><Icon name="plus" size={18} />Добавить статью</button></header>
    {articles.length === 0 ? <p>В категории пока нет статей. <Link href="/materials/?view=articles">Показать все статьи и черновики без категории</Link>.</p> : <ul className={styles.catalogList}>{articles.map((item) => <li className={styles.catalogRow} key={item.id}><div className={styles.rowBody}><strong><Link href={`/materials/editor/?id=${encodeURIComponent(item.id)}`}>{item.title}</Link></strong><span className={styles.rowMeta}>{item.status === "on_site" ? "Опубликовано" : item.status === "hidden" ? "Скрыто" : "Черновик"}</span></div></li>)}</ul>}
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="article-heading"
      onCancel={(event) => { if (creating) event.preventDefault(); }}
      onClose={() => { setTitle(""); setCreateError(""); }}>
      <form onSubmit={(event) => { event.preventDefault(); void createArticle(); }}>
        <h2 id="article-heading">Новая статья</h2>
        <label className={categoryStyles.titleField}>Название статьи
          <input required value={title} disabled={creating} onChange={(event) => setTitle(event.target.value)} />
        </label>
        {createError ? <p role="alert">{createError}</p> : null}
        <div className={styles.dialogActions}>
          <button type="button" disabled={creating} onClick={() => dialog.current?.close()}>Отмена</button>
          <button type="submit" className="primary" disabled={!title.trim() || creating}>{creating ? "Создаём…" : "Создать"}</button>
        </div>
      </form>
    </dialog>
  </main>;
}
