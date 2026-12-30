"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AdminClientError } from "@/admin/client/errors";
import { browserAdminClient } from "@/admin/client/localStore";
import { canEditorPerform } from "@/admin/domain/editorPermissions";
import type { DocumentStatus, SeoCollection, SeoRow } from "@/admin/domain/types";
import { AdminLoading } from "@/admin/ui/AdminLoading";
import { SectionAccessNotice } from "@/admin/ui/SectionAccessNotice";
import { diagnose, editHref, normalize, type Version } from "./diagnostics";
import styles from "./SeoOverview.module.css";

const sections: Record<SeoCollection, string> = {
  pages: "Страницы",
  materials: "Статьи Tire IQ",
  "tire-iq-categories": "Категории Tire IQ",
  "tire-directions": "Направления шин",
  "tire-models": "Модели шин",
  "wheel-types": "Типы дисков",
  "wheel-models": "Модели дисков",
  "shop-categories": "Категории Shop",
  "shop-products": "Товары Shop",
};
const statuses: Record<DocumentStatus, string> = { draft: "Черновик", on_site: "Опубликован", hidden: "Скрыт" };
const surfaces = { shared: "Общие страницы", tires: "BIZON TIRES", shop: "BIZON SHOP" };
const problems = {
  automatic: "Автоматические поля", duplicate: "Дубли", long: "Длинные значения", changed: "Изменения SEO",
};
const pageSize = 25;
const clearFilters = { search: "", section: "", status: "", problem: "" };
type Item = ReturnType<typeof diagnose>["items"][number];
type LoadState = { status: "loading" | "error" | "forbidden" } | { status: "ready"; rows: SeoRow[]; admin: boolean };

export function SeoOverview() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const client = browserAdminClient();
        const session = await client.getSession();
        if (!active) return;
        if (!canEditorPerform(session, "edit_site_pages") && !canEditorPerform(session, "edit_catalog")) {
          setState({ status: "forbidden" });
          return;
        }
        const rows = await client.getSeoOverview();
        if (active) setState({ status: "ready", rows, admin: session.role === "admin" });
      } catch (error) {
        if (!active) return;
        const denied = error instanceof AdminClientError && (error.code === "forbidden" || error.code === "unauthorized");
        setState({ status: denied ? "forbidden" : "error" });
      }
    }
    void load();
    return () => { active = false; };
  }, [attempt]);

  if (state.status === "forbidden") return <SectionAccessNotice title="SEO" icon="list" />;
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>SEO</h1>
        {state.status === "ready" && state.admin && <p>Данные сборки недоступны</p>}
      </header>
      {state.status === "loading" && <AdminLoading label="Загружаем данные SEO…" />}
      {state.status === "error" && <div className={styles.header}>
        <p role="alert">Не удалось загрузить данные SEO.</p>
        <button type="button" onClick={() => { setState({ status: "loading" }); setAttempt(n => n + 1); }}>Повторить</button>
      </div>}
      {state.status === "ready" && <Documents rows={state.rows} />}
    </main>
  );
}

function matchesProblem(item: Item, problem: string) {
  switch (problem) {
    case "automatic": return item.titleAuto || item.descriptionAuto;
    case "duplicate": return item.titleDuplicate || item.descriptionDuplicate;
    case "long": return item.longTitle || item.longDescription;
    case "changed": return item.row.hasUnpublishedSeo;
    default: return true;
  }
}

function Documents({ rows }: { rows: SeoRow[] }) {
  const [version, setVersion] = useState<Version>("saved");
  const [filters, setFilters] = useState(clearFilters);
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const { items, counts } = useMemo(() => diagnose(rows, version), [rows, version]);
  const available = useMemo(() => new Set(rows.map(row => row.collection)), [rows]);
  const query = normalize(filters.search);
  const filtered = items.filter(item =>
    (!filters.section || filters.section === item.row.collection) &&
    (!filters.status || filters.status === item.row.status) &&
    matchesProblem(item, filters.problem) &&
    (!query || normalize(item.row.name).includes(query))
  );
  const pages = Math.ceil(filtered.length / pageSize);
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);

  function changeFilters(patch: Partial<typeof filters>) {
    setFilters(current => ({ ...current, ...patch }));
    setPage(1);
  }
  function changeVersion(next: Version) {
    if (version === next) return;
    setVersion(next);
    changeFilters({ status: "" });
  }
  function changePage(next: number) {
    setPage(next);
    heading.current?.focus();
  }

  if (!items.length && version === "saved") return <p role="status">Нет доступных документов.</p>;
  return <>
    <div className={styles.switcher} role="group" aria-label="Версия в CMS">
      <button type="button" aria-pressed={version === "saved"} onClick={() => changeVersion("saved")}>Сохранено</button>
      <button type="button" aria-pressed={version === "published"} onClick={() => changeVersion("published")}>Опубликовано</button>
    </div>
    <dl className={styles.counts} aria-label="Сводка по версии в CMS">
      <div><dt>Документы</dt><dd>{counts.documents}</dd></div>
      <div><dt>Автоматические поля</dt><dd>{counts.automatic}</dd></div>
      <div><dt>Дубли полей</dt><dd>{counts.duplicate}</dd></div>
      <div><dt>Длинные значения</dt><dd>{counts.long}</dd></div>
      <div><dt>Изменения SEO</dt><dd>{counts.changed}</dd></div>
    </dl>
    <div className={styles.filters}>
      <label>Поиск по названию
        <input type="search" value={filters.search} onChange={e => changeFilters({ search: e.target.value })} />
      </label>
      <label>Раздел
        <select value={filters.section} onChange={e => changeFilters({ section: e.target.value })}>
          <option value="">Все разделы</option>
          {[...available].map(key => <option key={key} value={key}>{sections[key]}</option>)}
        </select>
      </label>
      <label>Статус
        <select disabled={version === "published"} value={version === "published" ? "on_site" : filters.status}
          onChange={e => changeFilters({ status: e.target.value })}>
          <option value="">Все статусы</option>
          {Object.entries(statuses).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
      </label>
      <label>Проблема
        <select value={filters.problem} onChange={e => changeFilters({ problem: e.target.value })}>
          <option value="">Все поля</option>
          {Object.entries(problems).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
      </label>
    </div>
    <div className={styles.header}>
      <h2 tabIndex={-1} ref={heading}>Результаты</h2>
      <p role="status">Найдено {filtered.length} из {counts.documents}</p>
      {Object.values(filters).some(Boolean) && <button type="button" onClick={() => {
        changeFilters(clearFilters);
        heading.current?.focus();
      }}>Сбросить фильтры</button>}
    </div>
    {items.length === 0 ? <p>Нет опубликованных документов.</p> :
      visible.length === 0 ? <p>По этим условиям ничего не найдено.</p> :
      <ul className={styles.list}>
        {visible.map(item => <DocumentRow key={`${item.row.collection}:${item.row.id}`} item={item} />)}
      </ul>}
    {pages > 1 && <nav className={styles.pagination} aria-label="Страницы результатов">
      <button type="button" disabled={page <= 1} onClick={() => changePage(page - 1)}>Назад</button>
      <span>{page} из {pages}</span>
      <button type="button" disabled={page >= pages} onClick={() => changePage(page + 1)}>Далее</button>
    </nav>}
  </>;
}

function DocumentRow({ item }: { item: Item }) {
  const { row } = item;
  const captionId = useId();
  const section = item.surface ? surfaces[item.surface] : sections[row.collection];
  return (
    <li className={styles.row}>
      <div>
        <span id={captionId} className={styles.caption}>{section} · {statuses[row.status]}</span>
        <h3><Link href={editHref(row)} prefetch={false} aria-describedby={captionId}>{row.name}</Link></h3>
        {row.hasUnpublishedSeo && <span className={styles.warning}>Изменения SEO не опубликованы</span>}
      </div>
      <div>
        <span className={styles.caption}>Заголовок</span>
        <p>{item.title ?? "Автоматически"}</p>
        {item.titleDuplicate && <span className={styles.warning}>Дубль заголовка</span>}
        {item.longTitle && <span className={styles.warning}>Длинный заголовок</span>}
      </div>
      <div>
        <span className={styles.caption}>Описание</span>
        <p>{item.description ?? "Автоматически"}</p>
        {item.descriptionDuplicate && <span className={styles.warning}>Дубль описания</span>}
        {item.longDescription && <span className={styles.warning}>Длинное описание</span>}
      </div>
    </li>
  );
}
