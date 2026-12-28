"use client";

import { useInitialEditorLoad } from "@/admin/ui/useInitialEditorLoad";

import { AdminLoading } from "@/admin/ui/AdminLoading";
import { AdminClientError } from "@/admin/client/errors";
import Link from "next/link";
import { Icon } from "@/admin/ui/Icon";
import { useState } from "react";
import { browserAdminClient } from "@/admin/client/localStore";
import type { TireIqCategoryDraft } from "@/admin/domain/types";
import styles from "./TireIqCategoryEditor.module.css";

export function TireIqCategoryEditor({ id }: { id: string }) {
  return <Editor key={id} id={id} />;
}

function Editor({ id }: { id: string }) {
  const [category, setCategory] = useState<TireIqCategoryDraft | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [sortOrder, setSortOrder] = useState(0);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  function populate(current: TireIqCategoryDraft) {
    setCategory(current);
    setName(current.name);
    setSlug(current.slug);
    setSortOrder(current.sortOrder);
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
      const saved = currentId
        ? await client.saveTireIqCategory(currentId, { id: currentId, name, slug, sortOrder, status: category?.status ?? "draft" })
        : await client.createTireIqCategory({ name, slug, sortOrder });
      populate(saved);
      setMessage("Категория сохранена.");
    } catch { setMessage("Не удалось сохранить категорию. Проверьте название и адрес."); }
    finally { setSaving(false); }
  }

  return <main className={styles.page}>
    <Link className={styles.back} href="/materials/"><Icon name="back" size={18} />К категориям Tire IQ</Link>
    <h1>{id || category ? "Категория Tire IQ" : "Новая категория"}</h1>
    <section className={styles.fields}>
      <label>Название<input disabled={saving} value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label>Адрес<input disabled={saving} value={slug} onChange={(event) => setSlug(event.target.value)} /><span className="fieldHint">Часть ссылки на категорию. После публикации изменение адреса поменяет её URL.</span></label>
      <details><summary>Порядок отображения</summary><label>Порядок<input disabled={saving} type="number" value={sortOrder} onChange={(event) => setSortOrder(Number(event.target.value))} /><span className="fieldHint">Категории с меньшим числом идут выше.</span></label></details>
    </section>
    {message ? <p role="status">{message}</p> : null}
    <div className={styles.actions}><button disabled={saving} className="primary" type="button" onClick={() => void save()}>Сохранить</button>
      {category ? <Link href={`/materials/category/?id=${encodeURIComponent(category.id)}`}>Открыть статьи категории</Link> : null}</div>
  </main>;
}
