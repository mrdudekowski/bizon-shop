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
  const [attempt, setAttempt] = useState(0);
  return <main>
    <Link className={categoryStyles.back} href="/materials/"><Icon name="back" size={18} />К категориям Tire IQ</Link>
    <CategoryContents key={`${id}:${attempt}`} id={id} onRetry={() => setAttempt((current) => current + 1)} />
  </main>;
}

type CategoryResult =
  | { state: "loading" | "missing" | "error" }
  | { state: "ready"; category: TireIqCategoryDraft; articles: { id: string; title: string; status: string }[] };

function CategoryContents({ id, onRetry }: { id: string; onRetry: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [result, setResult] = useState<CategoryResult>({ state: id ? "loading" : "missing" });

  useEffect(() => {
    if (!id) return;
    let active = true;
    async function load() {
      try {
        const client = browserAdminClient();
        const [categories, materials] = await Promise.all([client.listTireIqCategories(), client.listMaterials()]);
        if (!active) return;
        const category = categories.find((item) => item.id === id);
        setResult(category
          ? { state: "ready", category, articles: materials.filter((item) => item.categoryId === id) }
          : { state: "missing" });
      } catch {
        if (active) setResult({ state: "error" });
      }
    }
    void load();
    return () => { active = false; };
  }, [id]);

  if (result.state === "loading") return <p role="status">Загружаем категорию…</p>;
  if (result.state !== "ready") {
    return <section className={styles.empty}>
      <h1>{result.state === "missing" ? "Категория не найдена" : "Не удалось загрузить категорию"}</h1>
      {result.state === "missing"
        ? <p>Вернитесь к списку категорий и выберите другую.</p>
        : <p role="alert">Проверьте соединение и повторите попытку.</p>}
      {id && <button type="button" onClick={onRetry}>Повторить загрузку</button>}
    </section>;
  }

  const { category, articles } = result;
  const editorHref = (articleId: string) =>
    `/materials/editor/?id=${encodeURIComponent(articleId)}&fromCategory=${encodeURIComponent(id)}`;

  async function createArticle() {
    if (!title.trim() || creating) return;
    setCreating(true);
    setCreateError("");
    try {
      const client = browserAdminClient();
      const material = await client.createMaterial({ title: title.trim(), kind: "article", categoryId: id });
      router.push(editorHref(material.id));
    } catch {
      setCreateError("Не удалось создать статью. Повторите попытку.");
      setCreating(false);
    }
  }

  return <>
    <header className={styles.pageHead}><div><h1>{category.name}</h1><p className="subheading">Статьи в этой категории.</p></div><button className="primary" type="button" onClick={() => dialog.current?.showModal()}><Icon name="plus" size={18} />Добавить статью</button></header>
    {articles.length === 0 ? (
      <p>В категории пока нет статей. <Link href="/materials/?view=articles">Показать все статьи и черновики без категории</Link>.</p>
    ) : (
      <ul className={styles.catalogList}>
        {articles.map((item) => (
          <li key={item.id}>
            <Link className={styles.catalogRow} href={editorHref(item.id)}>
              <span className={styles.rowBody}>
                <strong>{item.title}</strong>
                <span className={styles.rowMeta}>{item.status === "on_site" ? "Опубликовано" : item.status === "hidden" ? "Скрыто" : "Черновик"}</span>
              </span>
              <Icon name="arrow" className={styles.rowArrow} size={18} />
            </Link>
          </li>
        ))}
      </ul>
    )}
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
  </>;
}
