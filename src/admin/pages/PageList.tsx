"use client";

import { useEffect, useState } from "react";

import { browserAdminClient } from "@/admin/client/localStore";
import type { DocumentStatus, EntityRecord, MediaListItem, PageDraft } from "@/admin/domain/types";

import pageStyles from "@/admin/ui/SectionSwitcher.module.css";
import { PAGE_LABELS } from "./pageLabels";
import styles from "@/admin/ui/catalog.module.css";
import { CatalogRow } from "@/admin/ui/CatalogRow";
import { AdminLoading } from "@/admin/ui/AdminLoading";
import { useAdminRole, useAdminSession } from "@/admin/ui/DocumentUI";
import { canEditorPerform } from "@/admin/domain/editorPermissions";
import { SectionAccessNotice } from "@/admin/ui/SectionAccessNotice";
import { previewAssetId } from "./pagePreview";
import { pageListSurface, type PageListSurface } from "./textPageDraft";

function statusOf(record: EntityRecord<PageDraft>): DocumentStatus {
  if (record.hidden) return "hidden";
  if (record.publishedSnapshot == null) return "draft";
  return "on_site";
}

function hasDraft(record: EntityRecord<PageDraft>): boolean {
  return (
    record.publishedSnapshot != null &&
    record.savedDraft != null &&
    JSON.stringify(record.savedDraft) !== JSON.stringify(record.publishedSnapshot)
  );
}

export function PageList() {
  const session = useAdminSession();
  const [role] = useAdminRole();
  const [pages, setPages] = useState<EntityRecord<PageDraft>[]>([]);
  const [assets, setAssets] = useState<MediaListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [surface, setSurface] = useState<PageListSurface>("tires");

  async function reload() {
    const client = browserAdminClient();
    try {
      const [nextPages, media] = await Promise.all([client.listPages(), client.listAssets().catch(() => [] as MediaListItem[])]);
      setPages(nextPages);
      setAssets(media);
      setError("");
    } catch {
      setError("Не удалось загрузить страницы. Проверьте соединение и попробуйте ещё раз.");
    } finally { setLoading(false); }
  }

  useEffect(() => {
    function restoreSurface() {
      const value = new URLSearchParams(window.location.search).get("surface");
      setSurface(value === "shop" || value === "shared" ? value : "tires");
    }
    restoreSurface();
    window.addEventListener("popstate", restoreSurface);
    void reload();
    return () => window.removeEventListener("popstate", restoreSurface);
  }, []);

  function selectSurface(next: PageListSurface) {
    const url = new URL(window.location.href);
    if (next === "tires") url.searchParams.delete("surface");
    else url.searchParams.set("surface", next);
    window.history.replaceState(null, "", url);
    setSurface(next);
  }

  async function changeStatus(id: string, status: DocumentStatus) {
    setActionError("");
    try {
      await browserAdminClient().changeDocumentStatus("page", id, status);
      await reload();
    } catch { setActionError("Не удалось изменить статус страницы."); }
  }

  if (session == null) return <main><AdminLoading label="Проверяем доступ…" /></main>;
  if (!canEditorPerform(session, "edit_site_pages")) return <SectionAccessNotice title="Страницы" icon="pages" />;

  const grouped: Record<PageListSurface, typeof pages> = { shared: [], tires: [], shop: [] };
  for (const page of pages) {
    const group = pageListSurface(page.draft.id);
    if (group) grouped[group].push(page);
  }
  const visible = grouped[surface];
  const labels = { shared: "Общие", tires: "TIRES", shop: "SHOP" } as const;
  const count = visible.length;
  const noun = count === 1 ? "страница" : count >= 2 && count <= 4 ? "страницы" : "страниц";

  return (
    <main className={pageStyles.pages}>
      <h1>Страницы</h1>
      <div className={pageStyles.switcher} role="group" aria-label="Разделы страниц">
        {(["shared", "tires", "shop"] as const).map((key) => (
          <button key={key} type="button" aria-pressed={surface === key} onClick={() => selectSurface(key)}
            aria-label={key === "shared" ? labels[key] : `BIZON ${labels[key]}`}>
            <span>{key !== "shared" && <span className={pageStyles.prefix}>BIZON </span>}{labels[key]}</span>
            {!loading && !error && <span className={pageStyles.count}>{grouped[key].length}</span>}
          </button>
        ))}
      </div>
      {error ? <p role="alert">{error}</p> : null}
      {actionError ? <p role="alert">{actionError}</p> : null}
      {loading ? <AdminLoading label="Загружаем страницы…" /> : !error && visible.length === 0 ? <p>В этом разделе пока нет страниц.</p> : !error ? <ul className={styles.catalogList}>
        {visible.map((page) => (
          <li key={page.id}>
            <CatalogRow view="list" href={`/pages/editor?key=${encodeURIComponent(page.draft.id)}`} title={PAGE_LABELS[page.draft.id]} icon="pages" imageUrl={assets.find((asset) => asset.id === previewAssetId(page.draft))?.dataUrl} status={statusOf(page)} hasUnpublishedDraft={hasDraft(page)} onStatusChange={role === "admin" ? (status) => changeStatus(page.draft.id, status) : undefined} />
          </li>
        ))}
      </ul> : null}
      {!loading && !error ? <div className={styles.listFoot}>В разделе {count} {noun}</div> : null}
    </main>
  );
}
