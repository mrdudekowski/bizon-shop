import { AssortmentCarousel } from "@/components/main/AssortmentCarousel";
import { pickAssortmentModels } from "@/lib/catalog/featuredAssortment";
import type { TireCatalogReadModel } from "@/lib/catalog/tireReadModel";

import styles from "./MainHome.module.css";

export function TireDirectionShowcase({
  catalog,
}: {
  catalog: TireCatalogReadModel | null;
}) {
  const models = catalog ? pickAssortmentModels(catalog) : [];

  return (
    <section
      className={styles.directionSection}
      data-scroll-reveal-group=""
      data-main-chrome-tone="light"
      data-canvas-tone="light"
      aria-label="Модели шин"
    >
      <div className={styles.assortmentContent}>
        {catalog === null ? (
          <div className={styles.assortmentEmpty} role="alert">
            <p>Каталог временно недоступен. Попробуйте ещё раз через минуту.</p>
            <form>
              <button className="btn-secondary" type="submit">Попробовать ещё раз</button>
            </form>
          </div>
        ) : models.length > 0 ? (
          <AssortmentCarousel models={models} />
        ) : (
          <p className={styles.assortmentEmpty}>Модели появятся после публикации каталога.</p>
        )}
      </div>
    </section>
  );
}
