"use client";

import type { DocumentLink } from "@/admin/domain/types";
import { MediaPicker } from "./MediaPicker";
import { Icon } from "@/admin/ui/Icon";
import styles from "./DocumentFields.module.css";

type Props = {
  value: DocumentLink[];
  onChange: (documents: DocumentLink[]) => void;
  label?: string;
};

function moveDocument(documents: DocumentLink[], index: number, delta: number): DocumentLink[] {
  const target = index + delta;
  if (target < 0 || target >= documents.length) return documents;
  const next = documents.slice();
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

export function DocumentFields({ value, onChange, label = "Документы" }: Props) {
  return (
    <section>
      <h2>{label}</h2>
      {value.map((document, index) => (
        <div key={`${document.assetId}-${index}`} className={styles.row}>
          <label>
            Название документа
            <input
              value={document.title}
              onChange={(event) => {
                const documents = value.slice();
                documents[index] = { ...document, title: event.target.value };
                onChange(documents);
              }}
            />
          </label>
          <button type="button" onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}>Убрать документ</button>
          <button type="button" aria-label={`Переместить документ ${index + 1} выше`} title="Переместить выше" disabled={index === 0} onClick={() => onChange(moveDocument(value, index, -1))}><Icon name="up" size={18} /></button>
          <button type="button" aria-label={`Переместить документ ${index + 1} ниже`} title="Переместить ниже" disabled={index === value.length - 1} onClick={() => onChange(moveDocument(value, index, 1))}><Icon name="down" size={18} /></button>
        </div>
      ))}
      <div className={styles.actions}>
        <MediaPicker
          buttonLabel="Выбрать PDF из галереи"
          pickerTitle="Выбрать PDF-документ"
          itemLabel="документ"
          emptyMessage="Неиспользуемых PDF нет. Можно показать используемые или загрузить новый файл."
          filterMimeTypes={["application/pdf"]}
          excludeIds={value.map((document) => document.assetId)}
          onSelect={(asset) => onChange([...value, { assetId: asset.id, title: asset.name }])}
        />
      </div>
    </section>
  );
}
