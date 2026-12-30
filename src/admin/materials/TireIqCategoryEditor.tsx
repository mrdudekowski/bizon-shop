"use client";

import { useAdminRole } from "@/admin/ui/DocumentUI";
import { useConfirmation } from "@/admin/ui/useConfirmation";
import { useInitialEditorLoad } from "@/admin/ui/useInitialEditorLoad";

import { AdminLoading } from "@/admin/ui/AdminLoading";
import { AdminClientError } from "@/admin/client/errors";
import Link from "next/link";
import { Icon } from "@/admin/ui/Icon";
import { useState } from "react";
import { browserAdminClient } from "@/admin/client/localStore";
import type { SeoValues, TireIqCategoryDraft } from "@/admin/domain/types";
import { SeoFields } from "@/admin/seo/SeoFields";
import styles from "./TireIqCategoryEditor.module.css";

export function TireIqCategoryEditor({ id }: { id: string }) {
  return <Editor key={id} id={id} />;
}

function Editor({ id }: { id: string }) {
  const [role] = useAdminRole();
  const { ask, confirmation } = useConfirmation();
  const [category, setCategory] = useState<TireIqCategoryDraft | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [sortOrder, setSortOrder] = useState(0);
  const [seo, setSeo] = useState<SeoValues>({});
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  function populate(current: TireIqCategoryDraft) {
    setCategory(current);
    setName(current.name);
    setSlug(current.slug);
    setSortOrder(current.sortOrder);
    setSeo({ seoTitle: current.seoTitle, seoDescription: current.seoDescription });
  }

  const loadError = useInitialEditorLoad(async () => {
    if (!id) return null;
    const items = await browserAdminClient().listTireIqCategories();
    const current = items.find((item) => item.id === id);
    if (!current) throw new AdminClientError("not_found");
    return current;
  }, (current) => { if (current) populate(current); });

  if (loadError) return loadError;
  if (id && !category) return <main><AdminLoading /></main>;

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const client = browserAdminClient();
      const currentId = id || category?.id;
      const fields = { name, slug, sortOrder, ...seo };
      const saved = currentId
        ? await client.saveTireIqCategory(currentId, { id: currentId, ...fields, status: category?.status ?? "draft" })
        : await client.createTireIqCategory(fields);
      populate(saved);
      setMessage("Категория сохранена.");
    } catch { setMessage("Не удалось сохранить категорию. Проверьте название и адрес."); }
    finally { setSaving(false); }
  }

  const dirty = name !== (category?.name ?? "") || slug !== (category?.slug ?? "") || sortOrder !== (category?.sortOrder ?? 0)
    || (seo.seoTitle ?? "") !== (category?.seoTitle ?? "")
    || (seo.seoDescription ?? "") !== (category?.seoDescription ?? "");
  async function publish() {
    if (!category || dirty || saving || role !== "admin") return;
    if (!await ask({ title: "Опубликовать категорию?", message: `Категория «${category.name}» будет опубликована отдельно от статей.`, action: "Опубликовать" })) return;
    setSaving(true);
    try {
      populate(await browserAdminClient().publishTireIqCategory(category.id));
      setMessage("Категория опубликована в CMS.");
    } catch {
      setMessage("Не удалось опубликовать категорию. Проверьте название и адрес.");
    } finally { setSaving(false); }
  }

  return <main className={styles.page} data-unsaved={dirty ? "true" : undefined}>
    <Link className={styles.back} href="/materials/"><Icon name="back" size={18} />К категориям Tire IQ</Link>
    <h1>{id || category ? "Категория Tire IQ" : "Новая категория"}</h1>
    <section className={styles.fields}>
      <label>Название<input disabled={saving} value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label>Адрес<input disabled={saving} value={slug} onChange={(event) => setSlug(event.target.value)} /><span className="fieldHint">Часть ссылки на категорию. После публикации изменение адреса поменяет её URL.</span></label>
      <SeoFields
        value={seo}
        disabled={saving}
        onChange={(patch) => setSeo((current) => ({ ...current, ...patch }))}
        fallback={{ title: name, description: name }}
      />
      <details><summary>Порядок отображения</summary><label>Порядок<input disabled={saving} type="number" value={sortOrder} onChange={(event) => setSortOrder(Number(event.target.value))} /><span className="fieldHint">Категории с меньшим числом идут выше.</span></label></details>
    </section>
    <p className="fieldHint">Категории публикует администратор отдельно от статей. Сохранённые черновики видны в разделе «Публикации».</p>
    {message ? <p role="status">{message}</p> : null}
    <div className={styles.actions}><button disabled={saving} className="primary" type="button" onClick={() => void save()}>Сохранить</button>
      {role === "admin" && category && (category.status !== "on_site" || category.hasUnpublishedDraft) &&
        <button type="button" disabled={saving || dirty} onClick={() => void publish()}>Опубликовать</button>}
      {category ? <Link href={`/materials/category/?id=${encodeURIComponent(category.id)}`}>Открыть статьи категории</Link> : null}</div>
    {confirmation}
  </main>;
}
