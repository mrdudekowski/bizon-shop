"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";

import { AdminClientError } from "@/admin/client/errors";
import { ERROR_TEXT } from "@/admin/client/errorText";
import { feedbackRole } from "@/admin/client/actionFeedback";
import { browserAdminClient } from "@/admin/client/localStore";
import type { ChangeSet, StatusEntity } from "@/admin/domain/types";
import { useConfirmation } from "@/admin/ui/useConfirmation";
import { DocumentActions, useAdminSession } from "@/admin/ui/DocumentUI";
import { focusPublishBlocker, setPublishBlockers, type PublishBlockerHint } from "@/admin/ui/documentTabs";

function formatWhen(iso: string | null): string {
  if (iso == null) return "";
  return new Date(iso).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function packTouches(pack: ChangeSet, entityType: StatusEntity, entityId: string): boolean {
  return pack.entries.some((entry) => entry.entityType === entityType && entry.entityId === entityId);
}

export function DocumentReviewFooter({
  entityType,
  entityId,
  dirty,
  saving,
  saveDisabled = false,
  message,
  blockers = [],
  extraFeedback,
  lastSavedBy,
  lastPublishedBy,
  onSave,
  adminActions,
}: {
  entityType: StatusEntity;
  entityId: string;
  dirty: boolean;
  saving: boolean;
  saveDisabled?: boolean;
  message?: string;
  blockers?: PublishBlockerHint[];
  extraFeedback?: ReactNode;
  lastSavedBy?: string | null;
  lastPublishedBy?: string | null;
  onSave: () => Promise<void>;
  adminActions?: ReactNode;
}) {
  const session = useAdminSession();
  const { ask, confirmation } = useConfirmation();
  const [packs, setPacks] = useState<ChangeSet[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [localMessage, setLocalMessage] = useState("");

  const reload = useCallback(async () => {
    try {
      setPacks(await browserAdminClient().listChangeSets());
    } catch {
      setPacks([]);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, lastSavedBy, entityType, entityId]);

  useEffect(() => {
    setPublishBlockers(blockers);
  }, [blockers]);

  useEffect(() => () => setPublishBlockers([]), []);

  const ownOpenPacks = packs.filter((pack) => (pack.status === "open" || pack.status === "returned") && pack.authorLogin === session?.login);
  const ownOpen = ownOpenPacks.find((pack) => packTouches(pack, entityType, entityId));
  const ownPending = packs.find((pack) => pack.status === "pending_review" && pack.authorLogin === session?.login && packTouches(pack, entityType, entityId));
  const foreignPending = packs.find((pack) => pack.status === "pending_review" && packTouches(pack, entityType, entityId) && pack.authorLogin !== session?.login);
  const canSubmit = !dirty && !saving && !ownPending && ownOpen?.entries.some((entry) =>
    entry.entityType === entityType && entry.entityId === entityId && entry.fieldChanges.length > 0);
  const role = session?.role ?? "editor";
  const failure = localMessage || (message && feedbackRole(message) === "alert" ? message : "");
  const primaryState = failure || (saving ? "Сохраняем…" : dirty ? "Есть несохранённые правки" : role === "editor" && ownPending ? "На одобрении" : role === "editor" && ownOpen?.status === "returned" ? "Вернули на доработку" : message || "Черновик сохранён");
  const detailCount = blockers.length;
  const hasDetails = detailCount > 0 || lastSavedBy != null || lastPublishedBy != null || ownPending != null || (role === "editor" && ownOpen?.status === "returned" && !!ownOpen.reviewComment) || (role === "admin" && foreignPending != null);

  async function save() {
    setLocalMessage("");
    await onSave();
    await reload();
  }

  async function submit() {
    if (!ownOpen || !canSubmit || submitting) return;
    if (ownOpen.entries.length > 1 && !await ask({
      title: "Отправить весь пакет на одобрение?",
      message: ownOpen.entries.map((entry) => "• " + (entry.entityTitle || entry.entityId)).join("\n"),
      action: "Отправить пакет",
    })) return;
    setSubmitting(true);
    setLocalMessage("");
    try {
      await browserAdminClient().submitChangeSet(ownOpen.id);
      await reload();
    } catch (error) {
      setLocalMessage(error instanceof AdminClientError ? ERROR_TEXT[error.code] : "Не удалось отправить");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <DocumentActions>
        <p className="documentPrimaryState" role={failure ? "alert" : "status"}>{primaryState}</p>
        {extraFeedback}
        {hasDetails ? <details className="documentFeedbackDetails">
          <summary>{detailCount > 0 ? `${detailCount} ${detailCount === 1 ? "проблема" : detailCount < 5 ? "проблемы" : "проблем"} для публикации` : "Подробности"}</summary>
          <div>
            {lastSavedBy != null ? <p>Сохранил: {lastSavedBy || "—"}</p> : null}
            {lastPublishedBy != null ? <p>Опубликовал: {lastPublishedBy || "—"}</p> : null}
            {role === "editor" && ownOpen?.status === "returned" && ownOpen.reviewComment ? <p>Причина возврата: {ownOpen.reviewComment}</p> : null}
            {role === "editor" && ownPending ? <p>Отправлено на одобрение {formatWhen(ownPending.submittedAt)}.</p> : null}
            {role === "admin" && foreignPending ? <p>Эту карточку отправил на одобрение {foreignPending.authorLogin}. <Link href={`/publications/editor?id=${encodeURIComponent(foreignPending.id)}`}>Открыть пакет</Link></p> : null}
            {blockers.map((blocker) => <p key={blocker.text}><button type="button" className="blockerLink" onClick={() => focusPublishBlocker(blocker)}>{blocker.text}</button></p>)}
          </div>
        </details> : null}
        <button type="button" disabled={saving || saveDisabled} onClick={() => void save()}>
          {saving ? "Сохраняем…" : "Сохранить"}
        </button>
        {role === "editor" ? (
          <button type="button" disabled={!canSubmit || submitting} onClick={() => void submit()}>
            {submitting ? "Отправляем…" : "Отправить на одобрение"}
          </button>
        ) : null}
        {role === "admin" ? adminActions : null}
      </DocumentActions>
      {confirmation}
    </>
  );
}
