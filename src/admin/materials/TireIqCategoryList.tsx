"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { browserAdminClient } from "@/admin/client/localStore";
import type { DocumentStatus, TireIqCategoryDraft } from "@/admin/domain/types";
import { Icon } from "@/admin/ui/Icon";
import { useAdminRole } from "@/admin/ui/DocumentUI";
import styles from "@/admin/ui/catalog.module.css";
import categoryStyles from "./TireIqCategoryEditor.module.css";

type ArticleRow = { id: string; title: string; status: DocumentStatus; categoryId?: string | null; hasUnpublishedDraft: boolean };
type Section = "categories" | "articles";

const STATUS_LABEL: Record<DocumentStatus, string> = {
  draft: "Черновик",
  on_site: "Опубликовано",
  hidden: "Скрыто",
};

function articleCount(articles: ArticleRow[], categoryId: string) {
  const grouped = articles.filter((article) => article.categoryId === categoryId);
  const published = grouped.filter((article) => article.status === "on_site").length;
  const drafts = grouped.filter((article) => article.status === "draft").length;
  const hidden = grouped.filter((article) => article.status === "hidden").length;
  return `Опубликовано: ${published} · Черновики: ${drafts}${hidden ? ` · Скрыто: ${hidden}` : ""}`;
}

export function TireIqCategoryList() {
  const [role] = useAdminRole();
  const [section, setSection] = useState<Section>("categories");
  const [categories, setCategories] = useState<TireIqCategoryDraft[]>([]);
  const [articles, setArticles] = useState<ArticleRow[]>([]);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState("all");

  async function reload() {
    setLoading(true);
    try {
      const client = browserAdminClient();
      const [nextCategories, materials] = await Promise.all([client.listTireIqCategories(), client.listMaterials()]);
      setCategories(nextCategories);
      setArticles(materials);
      setError("");
      setActionError("");
    } catch {
      setError("Не удалось загрузить Tire IQ. Проверьте соединение и попробуйте ещё раз.");
    } finally { setLoading(false); }
  }

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") === "articles") setSection("articles");
    void reload();
  }, []);

  async function changeCategory(category: TireIqCategoryDraft) {
    const hide = category.status === "on_site" && !category.hasUnpublishedDraft;
    if (!window.confirm(hide ? "Скрыть категорию с сайта?" : "Опубликовать категорию и её сохранённые изменения?")) return;
    setBusyId(category.id);
    try {
      if (hide) await browserAdminClient().hideTireIqCategory(category.id);
      else await browserAdminClient().publishTireIqCategory(category.id);
      await reload();
    } catch {
      setActionError(hide ? "Не удалось скрыть категорию." : "Не удалось опубликовать категорию.");
    } finally { setBusyId(null); }
  }

  const filteredArticles = articles.filter((article) =>
    article.title.toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru"))
    && (statusFilter === "all" || article.status === statusFilter)
    && (categoryFilter === "all" || (categoryFilter === "none" ? !article.categoryId : article.categoryId === categoryFilter))
  );

  return <main>
    <header className={styles.pageHead}><div><h1>Tire IQ</h1><p className="subheading">Категории базы знаний и статьи внутри них.</p></div><Link className={`primary ${categoryStyles.create}`} href="/materials/category/editor/"><Icon name="plus" size={18} />Добавить категорию</Link></header>
    <div className={`${styles.pageTabs} ${styles.pageTabsTwo}`} role="group" aria-label="Разделы Tire IQ">
      <button type="button" className={styles.pageTab} aria-pressed={section === "categories"} onClick={() => setSection("categories")}>Категории ({categories.length})</button>
      <button type="button" className={styles.pageTab} aria-pressed={section === "articles"} onClick={() => setSection("articles")}>Статьи ({articles.length})</button>
    </div>
    {!loading && !error && section === "articles" ? <div className={styles.filters}>
      <label>Поиск статьи<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Название статьи" /></label>
      <label>Статус<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as DocumentStatus | "all")}><option value="all">Все</option><option value="on_site">Опубликовано</option><option value="draft">Черновик</option><option value="hidden">Скрыто</option></select></label>
      <label>Категория<select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">Все категории</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}<option value="none">Без категории</option></select></label>
    </div> : null}
    {error ? <p role="alert">{error}</p> : null}
    {actionError ? <p role="alert">{actionError}</p> : null}
    {loading ? <p>Загружаем Tire IQ…</p> : error ? null : section === "categories" ? (
      categories.length === 0 ? <p>Категорий пока нет. Добавьте категорию, чтобы размещать в ней статьи.</p> :
      <ul className={styles.catalogList} aria-label="Категории Tire IQ">{categories.map((category) => <li key={category.id} className={`${styles.catalogRow} ${styles.catalogRowActionable}`}>
        <div className={styles.rowBody}><strong><Link href={`/materials/category/?id=${encodeURIComponent(category.id)}`}>{category.name}</Link></strong><span className={styles.rowMeta}>{articleCount(articles, category.id)} · {STATUS_LABEL[category.status]}{category.hasUnpublishedDraft ? " · есть изменения" : ""}</span></div>
        <div className={styles.rowActions}><details className={styles.rowActionMenu}><summary aria-label={`Действия категории ${category.name}`} title="Действия"><Icon name="more" size={20} /></summary><div><Link href={`/materials/category/editor/?id=${encodeURIComponent(category.id)}`}>Изменить</Link>{role === "admin" ? <button type="button" disabled={busyId === category.id} onClick={() => void changeCategory(category)}>{category.status === "on_site" && !category.hasUnpublishedDraft ? "Скрыть" : <><Icon name="upload" size={18} />Опубликовать</>}</button> : null}</div></details></div>
      </li>)}</ul>
    ) : (
      articles.length === 0 ? <p>Статей пока нет. Откройте категорию и добавьте первую статью.</p> : filteredArticles.length === 0 ? <p>По выбранным условиям статьи не найдены.</p> :
      <ul className={styles.catalogList} aria-label="Статьи Tire IQ">{filteredArticles.map((article) => <li className={styles.catalogRow} key={article.id}>
        <div className={styles.rowBody}><strong><Link href={`/materials/editor/?id=${encodeURIComponent(article.id)}`}>{article.title}</Link></strong><span className={styles.rowMeta}>{categories.find((category) => category.id === article.categoryId)?.name ?? "Без категории"} · {STATUS_LABEL[article.status]}{article.hasUnpublishedDraft ? " · есть изменения" : ""}</span></div>
      </li>)}</ul>
    )}
  </main>;
}
