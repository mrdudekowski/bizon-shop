import Image from "next/image";
import { useId, useState } from "react";
import type { ImagePlacement, MediaListItem, SeoValues } from "@/admin/domain/types";
import { resolveMediaPreviewUrl } from "@/admin/domain/catalogPreviewUrl";
import { IMAGE_UPLOAD_TYPES } from "@/admin/media/uploadLibraryFile";
import { DESCRIPTION_GUIDE, preview, TITLE_GUIDE, type Fallback } from "./preview";
import styles from "./SeoFields.module.css";

const pageLabels = { title: "Заголовок страницы в поиске", description: "Описание страницы в поиске" };
export const catalogSeoLabels = { title: "Заголовок в поиске", description: "Описание в поиске" };
const atBuild = "Определится при сборке";
const coverTitle = "Предполагаемая обложка для соцсетей";

export function useSeoCover(placement?: ImagePlacement | null) {
  const [asset, setAsset] = useState<MediaListItem>();
  const selected = asset && (asset.id === placement?.replacementAssetId || asset.id === placement?.assetId);
  return [selected ? asset : undefined, setAsset] as const;
}

type Props = {
  value: SeoValues;
  onChange: (patch: SeoValues) => void;
  disabled?: boolean;
  fallback?: Fallback;
  labels?: typeof pageLabels;
  path?: string;
  imageUrl?: string;
  cover?: MediaListItem;
};

function CoverThumbnail({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span>{atBuild}</span>;
  return <Image unoptimized src={src} className={styles.thumbnail} width={160} height={84} alt={coverTitle} onError={() => setFailed(true)} />;
}

// Only the media picker supplies the asset. Arbitrary imageUrl text never becomes a request.
function coverSource(cover?: MediaListItem) {
  if (!cover || !IMAGE_UPLOAD_TYPES.some((type) => type === cover.mimeType)) return null;
  const src = resolveMediaPreviewUrl(cover.dataUrl);
  return src && (/^https?:\/\//i.test(src) || src.startsWith(`data:${cover.mimeType};base64,`)) ? src : null;
}

function hint(result: ReturnType<typeof preview>, field: "title" | "description") {
  const title = field === "title";
  const auto = title ? result.titleAuto : result.descriptionAuto;
  const count = title ? result.titleLength : result.descriptionLength;
  const guide = title ? TITLE_GUIDE : DESCRIPTION_GUIDE;
  const long = title ? result.longTitle : result.longDescription;
  const source = auto ? "Автоматически" : "Вручную";
  if (!count) return `${source} · ${atBuild}`;
  const length = title ? `${count} симв. с брендом` : `${count} симв.`;
  return `${source} · ${length} · ориентир до ${guide}${long ? " · Длиннее ориентира" : ""}`;
}

export function SeoFields({ value, onChange, disabled, labels = pageLabels, fallback, path, imageUrl, cover }: Props) {
  const id = useId();
  const result = preview(value, fallback ?? {});
  const src = coverSource(cover);
  return (
    <fieldset className={styles.fields} disabled={disabled}>
      <legend>SEO</legend>
      <div className={styles.field}>
        <label>
          {labels.title}
          <input
            value={value.seoTitle ?? ""}
            aria-describedby={`${id}-title`}
            onChange={(event) => onChange({ seoTitle: event.target.value })}
          />
        </label>
        <p id={`${id}-title`} className={result.longTitle ? styles.warning : styles.hint}>
          {hint(result, "title")}
        </p>
      </div>
      <div className={styles.field}>
        <label>
          {labels.description}
          <textarea
            value={value.seoDescription ?? ""}
            aria-describedby={`${id}-description`}
            onChange={(event) => onChange({ seoDescription: event.target.value })}
          />
        </label>
        <p id={`${id}-description`} className={result.longDescription ? styles.warning : styles.hint}>
          {hint(result, "description")}
        </p>
      </div>
      <section className={styles.preview} aria-labelledby={`${id}-preview`}>
        <h3 id={`${id}-preview`}>Пример для поиска</h3>
        <span className={styles.hint}>{path?.trim() || <>Адрес · <span>{atBuild}</span></>}</span>
        <strong>{result.title ?? <>Заголовок · <span>{atBuild}</span></>}</strong>
        <span>{result.description ?? <>Описание · <span>{atBuild}</span></>}</span>
      </section>
      <div className={styles.cover} role="group" aria-labelledby={`${id}-cover`}>
        <strong id={`${id}-cover`}>{coverTitle}</strong>
        {src ? <CoverThumbnail key={src} src={src} /> : <span>{imageUrl?.trim() || atBuild}</span>}
      </div>
    </fieldset>
  );
}
