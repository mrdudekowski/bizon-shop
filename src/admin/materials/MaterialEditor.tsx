"use client";

import { useAdminRole, useAdminSession } from "@/admin/ui/DocumentUI";
import { DocumentReviewFooter } from "@/admin/ui/DocumentReviewFooter";
import { AdminLoading } from "@/admin/ui/AdminLoading";
import { SectionAccessNotice } from "@/admin/ui/SectionAccessNotice";
import { canEditorPerform } from "@/admin/domain/editorPermissions";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { DOCUMENT_STATUS, actionErrorText } from "@/admin/client/actionFeedback";
import { browserAdminClient } from "@/admin/client/localStore";
import { articlePublishBlockers } from "@/admin/domain/publishRules";
import type { ArticleDraft, EntityRecord, TireIqCategoryDraft } from "@/admin/domain/types";
import { normalizeArticleBody } from "@/admin/domain/articleBody";
import { ArticleBodyEditor } from "@/admin/materials/ArticleBodyEditor";
import { SeoFields, useSeoCover } from "@/admin/seo/SeoFields";
import { Icon } from "@/admin/ui/Icon";
import { PlacementFields } from "@/admin/media/PlacementFields";
import type { PublishBlockerHint } from "@/admin/ui/documentTabs";

import styles from "./MaterialEditor.module.css";

const BLOCKER_TEXT: Record<string, PublishBlockerHint> = {
  title: { text: "Укажите название", tab: "Карточка", field: "Название" },
  slug: { text: "Укажите адрес страницы", tab: "Карточка", field: "Адрес" },
  body: { text: "Добавьте текст", tab: "Карточка", field: "Текст" },
  category: { text: "Выберите категорию Tire IQ", tab: "Карточка", field: "Категория" },
};

function comparableDraft(draft: ArticleDraft | null) {
  // Legacy drafts omit SEO. Compare empty controls equally without changing the save payload.
  if (!draft) return null;
  const { seoTitle = "", seoDescription = "", ...content } = draft;
  return JSON.stringify({ seoTitle, seoDescription, ...content });
}

export function MaterialEditor({ id, returnHref = "/materials/?view=articles" }: { id: string; returnHref?: string }) {
  const session = useAdminSession();
  const router = useRouter();
  const [record, setRecord] = useState<EntityRecord<ArticleDraft> | null>(null);
  const [categories, setCategories] = useState<TireIqCategoryDraft[]>([]);
  const [role, setRole] = useAdminRole();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [seoCover, setSeoCover] = useSeoCover(record?.draft.image);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const client = browserAdminClient();
    void Promise.all([client.getSession(), client.getMaterial(id), client.listTireIqCategories()]).then(([session, material, nextCategories]) => {
      if (!active) return;
      setRole(session.role);
      setRecord(material);
      setCategories(nextCategories);
      setLoadError(false);
    }).catch(() => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, [id, setRole, loadAttempt]);

  if (loadError) return <main><Link className="backLink" href={returnHref}>← Назад к материалам</Link><p role="alert">Не удалось загрузить материал.</p><button type="button" onClick={() => { setLoadError(false); setLoadAttempt((attempt) => attempt + 1); }}>Повторить</button></main>;
  if (session == null || record == null) return <main><AdminLoading /></main>;
  if (!canEditorPerform(session, "edit_site_pages")) return <SectionAccessNotice title="Материалы" icon="materials" />;
  const draft = record.draft;
  const dirty = comparableDraft(draft) !== comparableDraft(record.savedDraft);
  const blockers = articlePublishBlockers(draft);
  const savedBlockers = record.savedDraft == null ? [] : articlePublishBlockers(record.savedDraft);

  function patch(next: Partial<ArticleDraft>) {
    setRecord({ ...record!, draft: { ...draft, ...next } });
  }


  async function onSave() {
    setSaving(true);
    setMessage("");
    try {
      setRecord(await browserAdminClient().saveMaterial(id, draft));
      setMessage(DOCUMENT_STATUS.saved);
    } catch (error) {
      setMessage(actionErrorText(error, "Не удалось сохранить"));
    } finally {
      setSaving(false);
    }
  }

  async function onPublish() {
    setPublishing(true);
    setMessage("");
    try {
      setRecord(await browserAdminClient().publishMaterial(id));
      setMessage(DOCUMENT_STATUS.published);
    } catch (error) {
      setMessage(actionErrorText(error, "Не удалось опубликовать"));
    } finally {
      setPublishing(false);
    }
  }

  async function onHide() {
    try {
      setRecord(await browserAdminClient().hideMaterial(id));
      setMessage(DOCUMENT_STATUS.hidden);
    } catch (error) {
      setMessage(actionErrorText(error, "Не удалось скрыть"));
    }
  }

  async function onDelete() {
    try {
      await browserAdminClient().deleteMaterial(id);
      router.push(returnHref);
    } catch (error) {
      setMessage(actionErrorText(error, "Не удалось удалить"));
    }
  }

  return (
    <main className="document" data-unsaved={dirty ? "true" : undefined}>
      <Link className="backLink" href={returnHref}>← Назад к материалам</Link>
      <h1>{draft.title || "Материал"}</h1>
      <section className={styles.section}>
        <h2>Карточка</h2>
        <label>
          Категория Tire IQ
          <select value={draft.categoryId ?? ""} onChange={(event) => patch({ categoryId: event.target.value || null })}>
            <option value="">Выберите категорию</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}{category.status === "draft" ? " — черновик" : ""}</option>)}
          </select>
        </label>
        <label>
          Название
          <input value={draft.title} onChange={(event) => patch({ title: event.target.value })} />
        </label>
        <label>
          Адрес
          <input value={draft.slug} disabled={record.slugLocked} onChange={(event) => patch({ slug: event.target.value })} />
        </label>
        <label>
          Анонс
          <textarea value={draft.excerpt} onChange={(event) => patch({ excerpt: event.target.value })} />
        </label>
        <SeoFields
          value={draft}
          onChange={patch}
          disabled={saving || publishing}
          fallback={{ title: draft.title, description: draft.excerpt.trim() || draft.title }}
          cover={seoCover}
        />
        <ArticleBodyEditor value={normalizeArticleBody(draft.body)} onChange={(body) => patch({ body })} disabled={saving || publishing} />
        <label>
          <input type="checkbox" checked={draft.showInMenu} onChange={(event) => patch({ showInMenu: event.target.checked })} />
          Показывать в меню
        </label>
      </section>
      <section className={styles.section}>
        <h2>Фото</h2>
        <PlacementFields
          onCoverPreview={setSeoCover}
          label="Главное фото"
          value={draft.image}
          onChange={(image) => patch({ image: image ?? null, imageConfigured: true })}
        />
        {draft.imageConfigured ? (
          <button type="button" onClick={() => patch({ image: null, imageConfigured: false })}>
            Использовать системную обложку
          </button>
        ) : null}
      </section>
      <DocumentReviewFooter
        entityType="material"
        entityId={id}
        dirty={dirty}
        saving={saving}
        message={message}
        blockers={[
          ...savedBlockers.map((code) => BLOCKER_TEXT[code] ?? { text: code }),
          ...(blockers.length > 0 && record.savedDraft == null ? [{ text: "Сначала сохраните черновик" }] : []),
        ]}
        lastSavedBy={record.lastSavedBy}
        lastPublishedBy={record.lastPublishedBy}
        onSave={onSave}
        adminActions={
          <>
            <button
              type="button"
              disabled={dirty || publishing || savedBlockers.length > 0}
              onClick={() => void onPublish()}
            >
              <><Icon name="upload" size={18} />{publishing ? "Публикуем…" : "Опубликовать"}</>
            </button>
            {record.publishedSnapshot != null ? (
              <button type="button" onClick={() => void onHide()}>
                Скрыть с сайта
              </button>
            ) : (
              <button type="button" onClick={() => void onDelete()}>
                Удалить
              </button>
            )}
          </>
        }
      />
    </main>
  );
}
