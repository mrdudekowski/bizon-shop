import Link from "next/link";

import { BrandModelName } from "@/components/BrandModelName/BrandModelName";
import { CatalogImage } from "@/components/catalog/CatalogImage";
import { responsiveFocalStyle } from "@/lib/content/responsiveFocalPosition";
import { SiteArrow } from "@/components/SiteArrow/SiteArrow";
import { getModelApplicationLabels, getModelApplicationValues } from "@/lib/catalog/tireCategories";
import { formatCatalogModelName, formatAxleLabels } from "@/lib/catalog/featuredAssortment";
import { getRuntimeModelHref, type TireCatalogModel } from "@/lib/catalog/tireReadModel";

import styles from "./TireCatalog.module.css";

export function TireModelCard({ model }: { model: TireCatalogModel }) {
  const runtimeHref = getRuntimeModelHref(model);
  const application = getModelApplicationLabels(model).join(" · ");
  const axles = formatAxleLabels(model);
  const modelName = /^BIZON\s/i.test(model.name.trim())
    ? model.name.trim()
    : formatCatalogModelName(model);

  return (
    <article
      className={styles.modelCard}
      data-tire-model-card
      data-applications={getModelApplicationValues(model).join("|")}
      data-axles={model.selectionAxles.join("|")}
      data-sizes={model.sizes.map((size) => size.trim().toLocaleLowerCase("ru-RU")).join("|")}
    >
      <Link className={styles.modelMedia} href={runtimeHref} aria-label={`Открыть модель ${model.name}`}>
        <CatalogImage
          src={model.imageUrl}
          fallbackKey={model.slug}
          alt={`${model.name} — ${model.tireTypeSlug === "tbr" ? "грузовая шина" : model.tireTypeName.trim() || "шина"}`}
          className="responsiveFocalImage"
          style={responsiveFocalStyle(model.imageFocalByViewport, model.imageFocalX, model.imageFocalY)}
          fill
          sizes="(max-width: 767px) 100vw, (max-width: 1199px) 50vw, 33vw"
        />
      </Link>
      <div className={styles.modelBody}>
        <div className={styles.modelMeta}>
          <span>{application || "Применение не указано"}</span>
          <span>{axles}</span>
        </div>
        <div>
          <h2 className={styles.modelTitle}>
            <Link href={runtimeHref}>
              <BrandModelName name={modelName} />
            </Link>
          </h2>
        </div>
        <div className={styles.modelFooter}>
          <span aria-hidden="true" />
          <Link href={runtimeHref} aria-label={`Открыть параметры ${model.name}`}><SiteArrow direction="ne" /></Link>
        </div>
      </div>
    </article>
  );
}
