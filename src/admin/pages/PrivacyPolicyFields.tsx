"use client";

import { useState } from "react";
import type { StubPageDraft } from "@/admin/domain/types";
import { PRIVACY_POLICY_TEMPLATE } from "./privacyPolicyTemplate";
import styles from "./PageEditor.module.css";

type PolicySection = NonNullable<StubPageDraft["sections"]>[number];

function isSubsection(section: PolicySection): boolean {
  return /^\d+\.\d+\./u.test(section.heading.trim());
}

export function PrivacyPolicyFields({
  sections,
  onChange,
}: {
  sections: PolicySection[];
  onChange: (sections: PolicySection[], templateApplied?: boolean) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);

  const applyDocument = () => {
    const next = PRIVACY_POLICY_TEMPLATE.map((section) => ({ ...section }));
    onChange(next, true);
    setOpenId(next[0]?.id ?? null);
  };

  return (
    <section className={styles.section} aria-labelledby="privacy-policy-editor-heading">
      <div className={styles.policyEditorIntro}>
        <div>
          <h2 id="privacy-policy-editor-heading">Структура политики</h2>
          <p className={styles.hint}>
            Главы и подразделы расположены в порядке документа. Каждая строка текста станет отдельным абзацем; пункты списка начинаются с «•».
          </p>
        </div>
        <button type="button" onClick={applyDocument}>
          Загрузить структуру из документа
        </button>
      </div>
      <p className={styles.hint}>
        Загрузка заменит текущий текст в черновике. Изменения вступят в силу после сохранения и публикации страницы.
      </p>
      <div className={styles.policyEditorList}>
        {sections.map((section, index) => {
          const subsection = isSubsection(section);
          const expanded = openId === section.id;
          return (
            <fieldset
              className={`${styles.policyEditorItem} ${subsection ? styles.policyEditorSubsection : ""}`}
              key={section.id}
            >
              <legend>{section.heading.trim() || (subsection ? "Новый подраздел" : "Новая глава")}</legend>
              <div className={styles.policyEditorControls}>
                <button
                  type="button"
                  className={styles.editorialSummary}
                  aria-expanded={expanded}
                  onClick={() => setOpenId(expanded ? null : section.id)}
                >
                  {section.heading.trim() || (subsection ? "Новый подраздел" : "Новая глава")}
                </button>
                <button
                  type="button"
                  aria-label={`Поднять ${subsection ? "подраздел" : "главу"} ${index + 1}`}
                  title="Поднять"
                  disabled={index === 0}
                  onClick={() => {
                    const next = sections.slice();
                    [next[index - 1], next[index]] = [next[index], next[index - 1]];
                    onChange(next);
                  }}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Опустить ${subsection ? "подраздел" : "главу"} ${index + 1}`}
                  title="Опустить"
                  disabled={index === sections.length - 1}
                  onClick={() => {
                    const next = sections.slice();
                    [next[index], next[index + 1]] = [next[index + 1], next[index]];
                    onChange(next);
                  }}
                >
                  ↓
                </button>
              </div>
              {expanded ? (
                <div className={styles.policyEditorBody}>
                  <label>
                    {subsection ? "Заголовок подраздела" : "Заголовок главы"}
                    <input
                      value={section.heading}
                      onChange={(event) => onChange(sections.map((item, itemIndex) => itemIndex === index
                        ? { ...item, heading: event.target.value }
                        : item))}
                    />
                  </label>
                  <label>
                    Текст
                    <textarea
                      rows={Math.min(18, Math.max(5, section.body.split("\n").length))}
                      value={section.body}
                      onChange={(event) => onChange(sections.map((item, itemIndex) => itemIndex === index
                        ? { ...item, body: event.target.value }
                        : item))}
                    />
                  </label>
                  <button type="button" onClick={() => onChange(sections.filter((_, itemIndex) => itemIndex !== index))}>
                    Удалить {subsection ? "подраздел" : "главу"}
                  </button>
                </div>
              ) : null}
            </fieldset>
          );
        })}
      </div>
      <div className={styles.policyEditorActions}>
        <button
          type="button"
          onClick={() => {
            const id = `privacy-chapter-${crypto.randomUUID()}`;
            onChange([...sections, { id, heading: "", body: "" }]);
            setOpenId(id);
          }}
        >
          Добавить главу
        </button>
        <button
          type="button"
          onClick={() => {
            const id = `privacy-subsection-${crypto.randomUUID()}`;
            onChange([...sections, { id, heading: "", body: "" }]);
            setOpenId(id);
          }}
        >
          Добавить подраздел
        </button>
      </div>
    </section>
  );
}
