"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

import { browserAdminClient } from "@/admin/client/localStore";
import type { ChangeSet, ChangeSetStatus, PublicationDraftRef, TireIqCategoryDraft } from "@/admin/domain/types";
import { AdminLoading } from "@/admin/ui/AdminLoading";
import { useAdminSession } from "@/admin/ui/DocumentUI";
import { SectionAccessNotice } from "@/admin/ui/SectionAccessNotice";
import styles from "@/admin/ui/catalog.module.css";

import { ChangeSetReviewDialogs } from "./ChangeSetReviewDialogs";
import { SavedDraftList } from "./SavedDraftList";
import {
  CHANGESET_STATUS_LABEL,
  formatExactWhen,
  formatRelativeWhen,
  packTitle,
  shortFieldLine,
} from "./changeSetView";
import pub from "./publications.module.css";

const PERIODS = [
  { id: "all", label: "Любое время" },
  { id: "today", label: "Сегодня" },
  { id: "7d", label: "7 дней" },
  { id: "30d", label: "30 дней" },
] as const;

function inPeriod(iso: string, period: (typeof PERIODS)[number]["id"], now: number): boolean {
  if (period === "all") return true;
  const age = now - new Date(iso).getTime();
  if (period === "today") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return new Date(iso).getTime() >= start.getTime();
  }
  if (period === "7d") return age <= 7 * 86_400_000;
  return age <= 30 * 86_400_000;
}

// Old packs did not update updatedAt when submitted or returned.
function activityTime(pack: ChangeSet): string {
  if (pack.status === "pending_review") return pack.submittedAt ?? pack.updatedAt;
  if (pack.status !== "open" && pack.reviewedAt && Date.parse(pack.reviewedAt) > Date.parse(pack.updatedAt)) {
    return pack.reviewedAt;
  }
  return pack.updatedAt;
}

function chipClass(status: ChangeSetStatus): string {
  if (status === "pending_review") return `${pub.chip} ${pub.chipPending}`;
  if (status === "published") return `${pub.chip} ${pub.chipPublished}`;
  return pub.chip;
}

export function PublicationList() {
  const session = useAdminSession();
  const [packs, setPacks] = useState<ChangeSet[]>([]);
  const [categories, setCategories] = useState<TireIqCategoryDraft[]>([]);
  const [categoryError, setCategoryError] = useState(false);
  const [drafts, setDrafts] = useState<PublicationDraftRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<ChangeSetStatus | "drafts" | "attention" | "history" | "all">("attention");
  const [author, setAuthor] = useState("all");
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("all");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");

  async function reload() {
    try {
      const client = browserAdminClient();
      const [nextPacks, nextDrafts, nextCategories] = await Promise.all([
        client.listChangeSets(), client.listPublicationDrafts(),
        client.listTireIqCategories().catch(() => null),
      ]);
      setCategoryError(nextCategories == null);
      setCategories((nextCategories ?? []).filter(item => item.status === "draft" || item.hasUnpublishedDraft));
      setPacks(nextPacks);
      setDrafts(nextDrafts);
      setLoadError("");
    } catch {
      setLoadError("Не удалось загрузить публикации. Проверьте соединение с CMS и обновите страницу.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (session?.role === "admin") void reload();
  }, [session?.role]);

  const authors = useMemo(
    () => [...new Set(packs.map((pack) => pack.authorLogin))].sort((a, b) => a.localeCompare(b, "ru")),
    [packs],
  );

  const visible = packs.filter((pack) => {
    const matchesStatus = status === "all"
      || (status === "attention" && (pack.status === "pending_review" || pack.status === "returned"))
      || (status === "history" && (pack.status === "published" || pack.status === "cancelled"))
      || (status !== "drafts" && status !== "attention" && status !== "history" && pack.status === status);
    const matchesAuthor = author === "all" || pack.authorLogin === author;
    const matchesPeriod = inPeriod(activityTime(pack), period, Date.now());
    const haystack = `${pack.authorLogin} ${pack.entries.map((entry) => entry.entityTitle).join(" ")}`.toLocaleLowerCase("ru-RU");
    const matchesQuery = haystack.includes(query.trim().toLocaleLowerCase("ru-RU"));
    return matchesStatus && matchesAuthor && matchesPeriod && matchesQuery;
  }).sort((a, b) => Date.parse(activityTime(b)) - Date.parse(activityTime(a)));
  const includeDrafts = status === "all" || status === "drafts" || status === "attention";
  // Direct drafts carry neither an author nor a timestamp. Never imply a positive match.
  const excludedDrafts = includeDrafts && (drafts.length > 0 || categories.length > 0) && (author !== "all" || period !== "all");
  const visibleCategories = includeDrafts && !excludedDrafts
    ? categories.filter(item => item.name.toLocaleLowerCase("ru-RU").includes(query.trim().toLocaleLowerCase("ru-RU")))
    : [];
  const visibleDrafts = includeDrafts && !excludedDrafts
    ? drafts.filter((draft) => `${draft.title} ${draft.entityType}`.toLocaleLowerCase("ru-RU").includes(query.trim().toLocaleLowerCase("ru-RU")))
    : [];

  if (session == null) return <main className={pub.screen}><AdminLoading label="Проверяем доступ…" /></main>;
  if (session.role !== "admin") return <SectionAccessNotice title="Публикации" icon="publications" />;

  return (
    <main className={pub.screen}>
      <div>
        <h1>Публикации</h1>
        <p className="subheading">Сохранённые черновики и пакеты правок редакторов.</p>
      </div>
      {categoryError && includeDrafts && <p role="alert">Не удалось загрузить категории Tire IQ. <button type="button" onClick={() => void reload()}>Повторить</button></p>}
      {message ? <p className={pub.status} role="status">{message}</p> : null}
      {loadError ? <p className={pub.status} role="alert">{loadError}</p> : null}
      <div className={pub.presets} aria-label="Режим списка публикаций">
        {([ ["attention", "Требует решения"], ["drafts", "Черновики"], ["history", "История"] ] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</button>
        ))}
      </div>
      <div className={pub.filters}>
        <label>
          Поиск
          <input type="search" placeholder="Документ или логин…" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label>
          Статус
          <select value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
            <option value="attention">Требует решения</option>
            <option value="drafts">Черновики</option>
            <option value="pending_review">На одобрении</option>
            <option value="history">История</option>
            <option value="all">Все статусы</option>
            <option value="open">Черновик</option>
            <option value="returned">Вернули</option>
            <option value="published">Опубликовано</option>
            <option value="cancelled">Отменено</option>
          </select>
        </label>
        <label>
          Автор
          <select value={author} onChange={(event) => setAuthor(event.target.value)}>
            <option value="all">Все авторы</option>
            {authors.map((login) => <option key={login} value={login}>{login}</option>)}
          </select>
        </label>
        <label>
          Период
          <select value={period} onChange={(event) => setPeriod(event.target.value as typeof period)}>
            {PERIODS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
      </div>
      {excludedDrafts && !loading && !loadError ? <div className={pub.status}>
        <p>У отдельных черновиков нет данных об авторе и дате. Пока выбран автор или период, они скрыты.</p>
        <button type="button" onClick={() => { setAuthor("all"); setPeriod("all"); }}>Сбросить автора и период</button>
      </div> : null}
      {loading ? <AdminLoading label="Загружаем публикации…" /> : loadError ? null : visible.length === 0 && visibleDrafts.length === 0 && visibleCategories.length === 0 && !(includeDrafts && categoryError) ? (
        <div className={styles.empty}>
          {(status === "pending_review" || status === "attention") && query.trim() === "" && author === "all" && period === "all" ? (
            <>
              <h2>{status === "attention" ? "Сейчас решений не требуется" : "Нет заявок на одобрение"}</h2>
              <p>{status === "attention" ? "Черновики и пакеты на рассмотрении появятся здесь." : "Когда редактор отправит черновик, он появится здесь."}</p>
            </>
          ) : (
            <>
              <h2>Ничего не найдено</h2>
              <p>Измените фильтр или поисковый запрос.</p>
            </>
          )}
        </div>
      ) : (
        <>
          {visibleCategories.length > 0 && <section className={pub.draftSection} aria-labelledby="iq-heading">
            <h2 id="iq-heading" className={pub.sectionTitle}>Категории Tire IQ ({visibleCategories.length})</h2>
            <p className="subheading">Проверьте и опубликуйте каждую категорию отдельно от статей.</p>
            <ul className={styles.catalogList}>{visibleCategories.map(item => (
              <li key={item.id}><Link className={styles.catalogRow} href={`/materials/category/editor/?id=${encodeURIComponent(item.id)}`}>
                <span className={styles.rowBody}><strong>{item.name}</strong>
                  <span className={styles.rowMeta}>{item.hasUnpublishedDraft ? "Есть изменения" : "Новая категория"}</span>
                </span>
              </Link></li>
            ))}</ul>
          </section>}
          {visibleDrafts.length > 0 ? (
            <section className={pub.draftSection} aria-labelledby="saved-drafts-heading">
              <h2 id="saved-drafts-heading" className={pub.sectionTitle}>Черновики ({visibleDrafts.length})</h2>
              <SavedDraftList drafts={visibleDrafts} onUpdated={(nextMessage) => { setMessage(nextMessage); void reload(); }} />
            </section>
          ) : null}
          {visible.length > 0 ? <section className={pub.draftSection} aria-labelledby="change-sets-heading">
            <h2 id="change-sets-heading" className={pub.sectionTitle}>Пакеты правок</h2>
            <ul className={pub.list}>
            {visible.map((pack) => (
            <li key={pack.id} className={pub.row}>
              <div className={pub.rowHead}>
                <div className={pub.rowBody}>
                  <strong>{packTitle(pack)}</strong>
                  <span className={pub.rowMeta} title={formatExactWhen(activityTime(pack))}>
                    {pack.authorLogin} · {formatRelativeWhen(activityTime(pack))}
                  </span>
                </div>
                <span className={chipClass(pack.status)}>{CHANGESET_STATUS_LABEL[pack.status]}</span>
                <div className={pub.rowActions}>
                  <ChangeSetReviewDialogs
                    pack={pack}
                    onUpdated={(_, nextMessage) => {
                      setMessage(nextMessage);
                      void reload();
                    }}
                  />
                  <Link className={pub.openLink} href={`/publications/editor?id=${encodeURIComponent(pack.id)}`}>Открыть пакет</Link>
                </div>
              </div>
              <details>
                <summary>Поля пакета</summary>
                <ul className={pub.fields}>
                  {pack.entries.flatMap((entry) => entry.fieldChanges.map((change) => (
                    <li key={`${entry.id}-${change.path}`}>{shortFieldLine(change)}</li>
                  )))}
                </ul>
              </details>
            </li>
          ))}
            </ul>
          </section> : null}
        </>
      )}
    </main>
  );
}
