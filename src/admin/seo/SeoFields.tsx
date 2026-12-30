import type { SeoValues } from "@/admin/domain/types";
import styles from "@/admin/materials/MaterialEditor.module.css";

type Props = {
  value: SeoValues;
  onChange: (patch: SeoValues) => void;
  disabled?: boolean;
};

export function SeoFields({ value, onChange, disabled }: Props) {
  return (
    <fieldset disabled={disabled}>
      <legend>SEO</legend>
      <div className={styles.editor}>
        <label>
          Заголовок страницы в поиске
          <input value={value.seoTitle ?? ""} onChange={(event) => onChange({ seoTitle: event.target.value })} />
        </label>
        <label>
          Описание страницы в поиске
          <textarea value={value.seoDescription ?? ""} onChange={(event) => onChange({ seoDescription: event.target.value })} />
        </label>
      </div>
    </fieldset>
  );
}
