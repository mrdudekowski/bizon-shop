"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useConfirmation } from "@/admin/ui/useConfirmation";
import { browserAdminClient } from "@/admin/client/localStore";
import { AdminClientError } from "@/admin/client/errors";
import type { MediaDeletionHistoryItem, MediaListItem } from "@/admin/domain/types";
import { Icon } from "@/admin/ui/Icon";
import { MediaThumbnail } from "./MediaThumbnail";
import type { MediaUsageState } from "@/admin/domain/types";
import { useAdminSession } from "@/admin/ui/DocumentUI";
import { AdminLoading } from "@/admin/ui/AdminLoading";
import { SectionAccessNotice } from "@/admin/ui/SectionAccessNotice";
import styles from "./MediaLibrary.module.css";
import { filterAssetsByUsage, getMediaUsageOptions, type MediaUsageFilter } from "./mediaUsageFilters";

function mediaActionError(error: unknown): string {
  if (error instanceof AdminClientError && error.code === "storage_unavailable") return "Хранилище файлов недоступно. Попробуйте позже.";
  if (error instanceof AdminClientError && error.code === "media_storage_key_missing") return "Для этого старого файла пока нельзя выполнить безопасное удаление.";
  return "Не удалось выполнить действие. Обновите страницу и попробуйте ещё раз.";
}

export type MediaTypeFilter = "all" | "image" | "video" | "pdf";
export type MediaSortOrder = "default" | "newest" | "oldest" | "name";

export function MediaLibrary() {
  const { ask, confirmation } = useConfirmation();
  const session = useAdminSession();
  const [assets, setAssets] = useState<MediaListItem[]>([]);
  const [history, setHistory] = useState<MediaDeletionHistoryItem[]>([]);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [usageFilter, setUsageFilter] = useState<MediaUsageFilter>({});
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<MediaTypeFilter>("all");
  const [sortOrder, setSortOrder] = useState<MediaSortOrder>("default");
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState<{ sent: number; total: number } | null>(null);
  const [videoStatus, setVideoStatus] = useState("");

  const reload = useCallback(async () => {
    const client = browserAdminClient();
    const [nextAssets, nextHistory] = await Promise.all([client.listAssets(), client.listMediaDeletionHistory()]);
    setAssets(nextAssets);
    setHistory(nextHistory);
    setLoadFailed(false);
  }, []);

  const usageOptions = useMemo(() => getMediaUsageOptions(assets, usageFilter), [assets, usageFilter]);
  const visibleAssets = useMemo(() => {
    const byUsage = filterAssetsByUsage(assets, usageFilter);
    const query = search.trim().toLocaleLowerCase("ru-RU");
    const filtered = byUsage.filter((asset) => {
      if (query && !asset.name.toLocaleLowerCase("ru-RU").includes(query)) return false;
      if (typeFilter === "image" && !asset.mimeType.startsWith("image/")) return false;
      if (typeFilter === "video" && asset.mimeType !== "video/mp4") return false;
      if (typeFilter === "pdf" && asset.mimeType !== "application/pdf") return false;
      return true;
    });
    if (sortOrder === "default") return filtered;
    return [...filtered].sort((a, b) => {
      if (sortOrder === "name") return a.name.localeCompare(b.name, "ru");
      const timeA = a.createdAt ? Date.parse(a.createdAt) : Number(a.id) || 0;
      const timeB = b.createdAt ? Date.parse(b.createdAt) : Number(b.id) || 0;
      return sortOrder === "newest" ? timeB - timeA : timeA - timeB;
    });
  }, [assets, usageFilter, search, typeFilter, sortOrder]);
  const advancedFilterCount = [sortOrder !== "default", Boolean(usageFilter.state), Boolean(usageFilter.topLevelKey), Boolean(usageFilter.pageKey), Boolean(usageFilter.placementKey)].filter(Boolean).length;

  useEffect(() => {
    void reload().catch(() => { setLoadFailed(true); setError("Не удалось загрузить файлы. Проверьте соединение и обновите страницу."); }).finally(() => setLoading(false));
  }, [reload]);

  if (!session) return <main><AdminLoading label="Проверяем доступ…" /></main>;
  if (session.role !== "admin") return <SectionAccessNotice title="Файлы" icon="image" />;

  async function remove(asset: MediaListItem) {
    const usageLines = asset.usages?.length
      ? asset.usages.map((usage) => `${usage.topLevelLabel} → ${usage.pageLabel} → ${usage.placementLabel} (${usage.state === "published-visible" ? "Показывается" : usage.state === "draft-unpublished" ? "Черновик" : "Скрыто"})`)
      : asset.usedBy;
    const usageCount = usageLines.length;
    const usageWarning = usageCount > 0
      ? `Файл связан с ${usageCount} ${usageCount === 1 ? "размещением" : "размещениями"}:\n${usageLines.map((place) => `• ${place}`).join("\n")}\nВсе перечисленные связи и сам файл будут удалены.`
      : "";
    const replacementWarning = asset.replacementPending ? "\nБудет также отменена и удалена ожидающая замена файла." : "";
    if (!await ask({
      title: "Удалить файл?",
      message: `Удалить файл «${asset.name}» из хранилища?${usageWarning ? `\n\n${usageWarning}` : ""}${replacementWarning}\nЭто действие нельзя отменить.`,
      action: "Удалить",
      destructive: true,
    })) return;
    setError("");
    setBusyId(asset.id);
    try {
      await browserAdminClient().deleteAsset(asset.id);
      await reload();
    } catch (cause) {
      setError(mediaActionError(cause));
      if (cause instanceof AdminClientError && cause.code === "media_in_use") await reload();
    } finally {
      setBusyId(null);
    }
  }

  async function detach(asset: MediaListItem, usageId: string, placementLabel: string) {
    if (!await ask({
      title: "Отвязать файл?",
      message: `Файл «${asset.name}» будет отвязан от места «${placementLabel}». Сам файл и остальные связи останутся.`,
      action: "Отвязать",
    })) return;
    setError("");
    setBusyId(asset.id);
    try {
      await browserAdminClient().detachAssetUsage(asset.id, usageId);
      await reload();
    } catch (cause) {
      setError(mediaActionError(cause));
      await reload().catch(() => undefined);
    } finally {
      setBusyId(null);
    }
  }

  async function uploadVideo(file: File | undefined) {
    if (!file || uploadingVideo) return;
    setError("");
    setUploadingVideo(true);
    setVideoStatus("Загрузка видео в хранилище…");
    setVideoProgress({ sent: 0, total: file.size });
    try {
      await browserAdminClient().uploadVideo(file, (sent, total) => setVideoProgress({ sent, total }), (status) => {
        setVideoStatus(status === "processing" ? "Видео загружено. Подготавливаем версии для сайта…" : status === "ready" ? "Видео готово" : status === "failed" ? "Не удалось обработать видео" : "Загрузка видео в хранилище…");
      });
      await reload();
    } catch (cause) {
      setError(cause instanceof AdminClientError && cause.code === "publish_blocked" ? "Нужен корректный MP4 до 500 МБ." : "Не удалось загрузить видео. Проверьте соединение и попробуйте ещё раз.");
    } finally {
      setUploadingVideo(false);
    }
  }

  function updateFilter(next: Partial<MediaUsageFilter>) {
    setUsageFilter((current) => ({ ...current, ...next }));
  }

  return <main className={styles.page}>
    <header className={styles.header}>
      <div><h1>Файлы</h1><p className="subheading">Изображения, видео, документы и места их использования.</p></div>
      <label className={`primary ${styles.videoUpload}`}><Icon name="upload" size={18} />{uploadingVideo ? "Загружаем видео…" : "Загрузить видео MP4"}<input aria-label="Загрузить видео MP4" type="file" accept=".mp4,video/mp4" disabled={uploadingVideo} onChange={(event) => { void uploadVideo(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} /></label>
    </header>
    {videoProgress ? <div className={styles.videoProgress} aria-live="polite"><span>{videoStatus} {videoProgress.total ? `${Math.floor(videoProgress.sent / videoProgress.total * 100)}%` : ""}</span><progress max={videoProgress.total} value={videoProgress.sent} /></div> : null}
    {error ? <p className={styles.error} role="alert">{error}</p> : null}
    <div className={styles.filters} aria-label="Фильтры файлов">
      <label className={styles.searchField}>Поиск по названию<input type="search" placeholder="Например, hero или atlas" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <label>Тип файла<select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as MediaTypeFilter)}>
        <option value="all">Все типы</option>
        <option value="image">Изображения</option>
        <option value="video">Видео</option>
        <option value="pdf">PDF-документы</option>
      </select></label>
      <details className={styles.advancedFilters}>
        <summary>Дополнительные фильтры{advancedFilterCount ? ` · ${advancedFilterCount}` : ""}</summary>
        <div className={styles.advancedFiltersBody}>
      <label>Сортировка по дате<select value={sortOrder} onChange={(event) => setSortOrder(event.target.value as MediaSortOrder)}>
        <option value="default">По умолчанию</option>
        <option value="newest">Сначала новые</option>
        <option value="oldest">Сначала старые</option>
        <option value="name">По названию (А–Я)</option>
      </select></label>
      <label>Статус<select value={usageFilter.state ?? ""} onChange={(event) => updateFilter({ state: (event.target.value || undefined) as MediaUsageState | "unused" | undefined, topLevelKey: undefined, pageKey: undefined, placementKey: undefined })}>
        <option value="">Любой статус</option><option value="published-visible">Показывается</option><option value="draft-unpublished">Черновик</option><option value="hidden-not-rendered">Скрыто</option><option value="unused">Не используется</option>
      </select></label>
      <label>Страница / раздел<select value={usageFilter.topLevelKey ?? ""} onChange={(event) => updateFilter({ topLevelKey: event.target.value || undefined, pageKey: undefined, placementKey: undefined })}>
        <option value="">Все страницы</option>{usageOptions.topLevels.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
      </select></label>
      <label>Вложенная страница<select value={usageFilter.pageKey ?? ""} disabled={!usageFilter.topLevelKey || usageFilter.state === "unused"} onChange={(event) => updateFilter({ pageKey: event.target.value || undefined, placementKey: undefined })}>
        <option value="">Все вложенные страницы</option>{usageOptions.pages.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
      </select></label>
      <label>Раздел / место<select value={usageFilter.placementKey ?? ""} disabled={!usageFilter.pageKey || usageFilter.state === "unused"} onChange={(event) => updateFilter({ placementKey: event.target.value || undefined })}>
        <option value="">Все места</option>{usageOptions.placements.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
      </select></label>
        <button type="button" className="ghost" onClick={() => { setSortOrder("default"); setUsageFilter({}); }}>Сбросить дополнительные фильтры</button>
        </div>
      </details>
      {!loading && !loadFailed ? <span className={styles.count} role="status">Показано {visibleAssets.length} из {assets.length}</span> : null}
    </div>
    {loading ? <AdminLoading label="Загружаем файлы…" /> : loadFailed ? null : assets.length === 0 ? <p className={styles.empty}>Загруженных файлов пока нет.</p> : visibleAssets.length === 0 ? <p className={styles.empty}>Файлы по выбранным фильтрам не найдены.</p> : <ul className={styles.list}>
      {visibleAssets.map((asset) => <li className={styles.asset} key={asset.id}>
        <MediaThumbnail asset={asset} className={styles.preview} />
        <div className={styles.details}><strong>{asset.name}</strong><span>{asset.mimeType || "Тип не указан"}{asset.createdAt ? ` · ${new Date(asset.createdAt).toLocaleDateString("ru-RU")}` : ""}{asset.videoMetadata?.durationSeconds ? ` · ${Math.round(asset.videoMetadata.durationSeconds)} сек` : ""}</span>
          {asset.videoStatus && asset.videoStatus !== "ready" ? <span className={asset.videoStatus === "processing" || asset.videoStatus === "uploading" ? styles.pending : styles.failed}>{asset.videoStatus === "processing" ? "Обрабатывается" : asset.videoStatus === "uploading" ? "Загружается" : "Ошибка обработки"}</span> : null}
          {asset.usages?.length || asset.usedBy.length ? <span className={styles.usageStatus}><i aria-label="Файл используется" title="Файл используется" />Файл используется</span> : null}
          {asset.replacementPending ? <span className={styles.pending}>Новая версия покажется на сайте после публикации.</span> : null}
        </div>
        <button className={styles.remove} aria-label={busyId === asset.id ? "Удаляем…" : "Удалить"} title={`Удалить ${asset.name}`} type="button" disabled={busyId === asset.id} onClick={() => void remove(asset)}>
          <Icon name="trash" size={18} />
        </button>
        {asset.usages?.length ? <details className={styles.usage}><summary>Размещения ({asset.usages.length})</summary><ul>{asset.usages.map((usage) => <li key={usage.id}>
            <span>{usage.topLevelLabel} → {usage.pageLabel} → {usage.placementLabel} · {usage.state === "published-visible" ? "Показывается" : usage.state === "draft-unpublished" ? "Черновик" : "Скрыто"}</span>
            {usage.reviewRecommended && usage.diagnosticReason ? <span className={styles.diagnostic}>Проверьте связь: {usage.diagnosticReason}</span> : null}
            {usage.detachable ? <button type="button" className="ghost" disabled={busyId === asset.id} onClick={() => void detach(asset, usage.id, usage.placementLabel)}>{busyId === asset.id ? "Сохраняем…" : "Отвязать"}</button> : null}
          </li>)}</ul></details> : asset.usedBy.length > 0 ? <details className={styles.usage}><summary>Места использования ({asset.usedBy.length})</summary><ul>{asset.usedBy.map((place, index) => <li key={`${place}-${index}`}>{place}</li>)}</ul></details> : asset.usages ? <span className={styles.idle}>Нигде не используется</span> : <span className={styles.legacy}>Данные о размещениях ещё не загружены.</span>}
      </li>)}
    </ul>}
    <details className={styles.history}>
      <summary>История удалений ({history.length})</summary>
      <p>Видна только администраторам. Хранятся последние 200 записей.</p>
      {history.length === 0 ? <p>Записей пока нет.</p> : <ul>{history.map((item) => <li key={item.id}><strong>{item.filename} · ID файла {item.mediaId}</strong><span>{item.deletedBy}</span><time dateTime={item.deletedAt}>{new Date(item.deletedAt).toLocaleString("ru-RU")}</time></li>)}</ul>}
    </details>
    {confirmation}
  </main>;
}
