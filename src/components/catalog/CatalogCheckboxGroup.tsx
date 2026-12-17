"use client";

import styles from "./TireCatalog.module.css";

export type CatalogCheckboxOption = { value: string; label: string };

type CatalogCheckboxGroupProps = {
  name: string;
  legend: string;
  options: readonly CatalogCheckboxOption[];
  selectedValues: readonly string[];
  onChange: (next: string[]) => void;
  scrollable?: boolean;
};

export function CatalogCheckboxGroup({
  name,
  legend,
  options,
  selectedValues,
  onChange,
  scrollable = false,
}: CatalogCheckboxGroupProps) {
  function toggle(value: string, checked: boolean) {
    const next = new Set(selectedValues);
    if (checked) next.add(value);
    else next.delete(value);
    onChange(options.map((option) => option.value).filter((option) => next.has(option)));
  }

  return (
    <fieldset className={`${styles.field} ${styles.checkboxField}`}>
      <legend>{legend}</legend>
      <div className={`${styles.checkboxOptions} ${scrollable ? styles.checkboxOptionsScrollable : ""}`}>
        {options.map((option) => (
          <label className={styles.checkboxOption} key={option.value}>
            <input
              type="checkbox"
              name={name}
              value={option.value}
              checked={selectedValues.includes(option.value)}
              onChange={(event) => toggle(option.value, event.currentTarget.checked)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
