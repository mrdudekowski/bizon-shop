# Tire IQ Layout Recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Восстановить композицию главной Tire IQ, читаемость списков и статей на мобильном и десктопе.

**Architecture:** Сохранить существующие маршруты и опубликованный API. Сделать компактный вариант общего `PageHero` только для Tire IQ, привести карточки и статью к согласованной сетке, устранить повтор медиа. Локальные фикстуры обеспечат воспроизводимую визуальную проверку без записи в продакшен.

**Tech Stack:** Next.js 15, React 19, CSS Modules, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-bizon-tire-iq-layout-recovery-design.md`

## Global Constraints

- Сохранить Next.js 15, React 19, CSS Modules, существующие маршруты и контракт опубликованного API.
- Базовые правила для 390 px, расширение через 768 и 1440 px; отдельно проверить 320 и 1920 px, масштаб 200%, клавиатуру и видимость CTA над фиксированной мобильной навигацией.
- Для CSS Grid явно задать `grid-template-columns`; у вложенных Grid/Flex элементов с прокруткой `min-width: 0`; `width: 100%` сочетать с `max-width: 100%`.
- Общие стили и токены брать из `src/app/globals.css`: `--type-*`, `--leading-*`, `--weight-*`, `--tracking-*`, `--color-*`, `--radius-*`, `--aspect-*`, `--page-gutter`, `--section-space`, `--container-max`; шрифты Bounded/Manrope подключены в `src/app/layout.tsx` из `public/Fonts/`. Общие кнопки и rich text также определены в `globals.css`; CSS Modules задают только композицию блока.
- Общие адаптивные пороги брать из `@theme static` в `src/app/globals.css`: 40rem, 48rem, 64rem, 80rem через `theme(--breakpoint-*)`. Новые локальные пороги и значения размеров/цветов не добавлять ради одного скриншота; компонентные исключения объяснить и проверить на соседних ширинах.
- Не писать и не публиковать данные через CMS/API. Тестовые статьи для локальной проверки должны быть фикстурами, без копирования живой базы.
- Не изменять другие страницы через глобальный `PageHero` без регрессионной проверки его стандартного варианта.
- Сохранить существующие пользовательские изменения и untracked файлы. Проверить `git status` перед первой правкой.

## Review Focus

- Заголовок статьи длиннее 100 символов: текст не обрезается и не вызывает горизонтальный скролл (Task 3, 4).
- Обложка отсутствует: карточка и статья сохраняют корректный ритм (Task 3, 4).
- Иллюстрация совпадает с обложкой по URL: второе появление удалено, остальные остаются в заданном порядке (Task 4).
- Таблица шире контейнера: прокручивается сама таблица, документ остается шириной экрана (Task 4, 5).
- Мобильная навигация открыта: последний CTA и ссылка назад доступны для касания и клавиатуры (Task 5).

---

## Карта файлов и границ

- `src/app/globals.css` и `src/app/layout.tsx`: источник общих визуальных ролей, брейкпоинтов и шрифтов; изменения только при доказанном отсутствии нужного токена. `scripts/checkResponsiveTokens.mjs`: контроль брейкпоинтов.
- `PageHero.tsx/.module.css`: явный вариант плотности `density?: "standard" | "compact"`; стандартное поведение сохраняется.
- `TireIqCategoryRuntime.tsx`, `TireIqCategoryDirectory.tsx`, `TireIqPrimaryActions.module.css`: действия внутри hero и порядок категорий.
- `EditorialListing.tsx/.module.css`, `TireIqCategoryPage.tsx`: сетка и семантика списка статей.
- `ArticleLayout.tsx/.module.css`, `TireIqArticleRuntime.tsx`, `TireIqContextualVisuals.tsx`, `src/app/globals.css`: композиция статьи, дополнительные изображения, широкий HTML.
- `scripts/ciBuildApiFixture.js` и существующие Vitest/Playwright тесты: воспроизводимые состояния, не связанные с живой CMS.

## Task 1: Воспроизводимая база и измерения

**Files:**
- Modify: `scripts/ciBuildApiFixture.js`
- Create: `e2e/tire-iq-layout.spec.ts` (если в проекте каталог E2E называется иначе, использовать действующий каталог)

**Interfaces:**
- Фикстура отдает существующий опубликованный контракт категорий и статей для трех состояний: пустая категория, длинный заголовок, статья с несколькими изображениями/таблицей.
- Тест использует маршруты `/tire-iq`, `/tire-iq/<category>`, `/tire-iq/<category>/<article>` и ширины 320/390/768/1440/1920.

- [ ] Проверить ветку, дерево, структуру E2E и формат текущей фикстуры; зафиксировать не принадлежащие задаче изменения.
- [ ] Составить таблицу фактических computed styles для H1/H2/H3, kicker, breadcrumbs, дат, аннотаций, основного текста, figcaption, CTA и размеров медиа на 320/390/768/1024/1440/1920 px; указать, какие роли берутся из `globals.css`, а какие сейчас заданы локальными литералами. Включить снимки вокруг порогов 420/560/900/1199 px, не принимать их автоматически за нужные брейкпоинты.
- [ ] Добавить в фикстуру минимальные реальные по форме записи для указанных состояний, без живых персональных/производственных данных.
- [ ] Добавить Playwright проверки наличия hero, карточек, статьи и `scrollWidth <= innerWidth`; для Grids с медиа собрать computed `gridTemplateColumns`, ширину элемента и родителя.
- [ ] Для изображений отдельно зафиксировать `img.complete`, `naturalWidth`, `object-fit` и видимую область после прокрутки; не считать пустое превью из full-page screenshot доказательством сломанного URL.
- [ ] Запустить `npm run build:ci`, затем `npx playwright test e2e/tire-iq-layout.spec.ts`; записать PASS/FAIL/BLOCKED и исходные снимки 390/1440.

## Task 2: Главная Tire IQ и компактный hero

**Files:**
- Modify: `src/components/content/PageHero.tsx`
- Modify: `src/components/content/PageHero.module.css`
- Modify: `src/components/content/TireIqCategoryRuntime.tsx`
- Modify: `src/components/content/TireIqCategoryDirectory.tsx`
- Modify: `src/components/content/TireIqPrimaryActions.module.css`
- Test: `src/components/content/PageHero.test.ts`
- Test: `src/components/content/TireIqCategoryRuntime.test.tsx`

**Interfaces:**
- `PageHero` принимает `density?: "standard" | "compact"`, по умолчанию `"standard"`; компактный вариант используется только страницами Tire IQ.
- `TireIqCategoryDirectory` принимает `actions?: ReactNode`; `TireIqCategoryRuntime` передает `<TireIqPrimaryActions />` в это поле.

- [ ] Добавить тест: стандартный hero не меняет структуру и класс, компактный получает отдельный атрибут; в Tire IQ CTA идут после заголовка внутри hero.
- [ ] Запустить `npx vitest run src/components/content/PageHero.test.ts src/components/content/TireIqCategoryRuntime.test.tsx`; увидеть FAIL на новом контракте.
- [ ] Реализовать `density` и переставить CTA; задать компактные отступы локально варианту, удалить избыточный нижний отступ самостоятельной полосы.
- [ ] Для новых отступов использовать `--page-gutter`/`--section-space` или существующую роль из `globals.css`; если нужна новая повторяемая плотность hero, определить токен централизованно и объяснить его диапазон. Не менять шрифты и цвета страницы локальными литералами.
- [ ] Повторить узкие тесты и Playwright маршрут `/tire-iq` при 320/390/768/1440/1920; подтвердить отсутствие разрыва и перекрытия CTA.
- [ ] Проверить соседнюю страницу со стандартным `PageHero` визуально и по `PageHero.test.ts`.

## Task 3: Категории и карточки статей

**Files:**
- Modify: `src/components/content/TireIqCategoryDirectory.tsx`
- Modify: `src/components/content/TireIqCategoryDirectory.module.css`
- Modify: `src/components/content/EditorialListing.tsx`
- Modify: `src/components/content/EditorialListing.module.css`
- Modify: `src/components/content/TireIqCategoryPage.tsx`
- Test: `src/components/content/EditorialListing.test.ts`
- Test: `src/components/content/TireIqCategoryRuntime.test.tsx`

**Interfaces:**
- Категории с `articleCount > 0` выводятся до пустых, исходный порядок внутри каждой группы сохраняется; пустые явно подписаны «Материалы готовятся». Если заказчик выберет скрытие, заменить только это правило.
- Счетчик использует функцию `formatArticleCount(count: number): string`, которую следует вынести рядом с директорией и покрыть значениями `0, 1, 2, 3, 5, 11, 21`.
- Все статьи имеют одинаковую карточку до появления редакционного признака выделения; `index === 0` не меняет размер.

- [ ] Добавить проверки порядка и склонения счетчиков, длинного заголовка, карточки без обложки и одинакового каркаса первой/следующих карточек.
- [ ] Запустить `npx vitest run src/components/content/EditorialListing.test.ts src/components/content/TireIqCategoryRuntime.test.tsx`; увидеть FAIL на новых ожиданиях.
- [ ] Изменить категорийную выдачу и CSS карточек: мобильная карточка с читаемым изображением, широкая сетка 1/2/3, ограниченная высота изображения, явные grid tracks и min-width.
- [ ] Привязать H2 карточки, аннотацию, дату, подписи категорий к соответствующим `--type-*`, `--leading-*`, `--tracking-*` и `--color-*`; проверить переносы Bounded у длинных русских названий. Для пропорций выбрать `--aspect-card`/`--aspect-wide` после сравнения реальных ассетов; проверить focal crop первой карточки и видимый артефакт `Edit` на изображении с тепловой схемой.
- [ ] Убрать затронутые общие raw-width media rules `420/900/1199px`, используя токены 40/48/64/80rem; если компоненту нужен собственный порог, оставить его только с зафиксированной причиной и снимками по обе стороны порога.
- [ ] Запустить узкие тесты и Playwright на пустой/наполненной категории при 320/390/768/1440/1920; вручную сравнить первый и последний ряд.

## Task 4: Статья и исключение повтора обложки

**Files:**
- Modify: `src/components/content/ArticleLayout.tsx`
- Modify: `src/components/content/ArticleLayout.module.css`
- Modify: `src/components/content/TireIqArticleRuntime.tsx`
- Modify: `src/components/content/TireIqContextualVisuals.tsx`
- Modify: `src/app/globals.css`
- Test: `src/components/content/ArticleLayout.test.ts`
- Test: `src/lib/content/tireIqArticleMedia.test.ts`

**Interfaces:**
- `TireIqContextualVisuals({ slug, excludeSrc }: { slug: string; excludeSrc?: string | null })` исключает изображение с тем же нормализованным путем, что обложка; порядок прочих изображений сохраняется.
- `ArticleLayout` использует `PageHero density="compact"`; текст, лид-медиа и блок следующего шага привязаны к согласованной ширине.

- [ ] Добавить тест на совпадение обложки и VIS-05 для `construction-route-tire-check`, отсутствие обложки, несовпадение адресов, длинный заголовок и широкую HTML-таблицу.
- [ ] Запустить `npx vitest run src/components/content/ArticleLayout.test.ts src/lib/content/tireIqArticleMedia.test.ts`; увидеть FAIL на дублирующей иллюстрации.
- [ ] Передать `excludeSrc` из runtime, исключить повтор, перестроить CSS лида и текста; задать `.lexical-content` явный `grid-template-columns: minmax(0, 1fr)` и ограничение таблиц/медиа без глобального изменения других страниц.
- [ ] Сверить H1, лид, H2/H3 в rich text, основной текст, подписи изображений и следующий CTA с типографическими ролями `globals.css`; убрать затронутые локальные размеры `.86rem` и аналогичные литералы там, где уже есть семантический токен. Проверить контраст подписи и длину строки, не уменьшая текст лишь ради плотности.
- [ ] Запустить узкие тесты и Playwright на статье с длинным заголовком, несколькими визуалами, таблицей и без обложки на 320/390/768/1440/1920.

## Task 5: Финальная адаптивная и опубликованная проверка

**Files:**
- Modify: `e2e/tire-iq-layout.spec.ts`
- Modify: `docs/superpowers/specs/2026-12-22-bizon-tire-iq-layout-recovery-design.md` только для фиксации принятых продуктовых решений

**Interfaces:**
- Playwright проверяет все три уровня маршрутов, клавиатурный фокус CTA, отсутствие перекрытия фиксированной навигацией и горизонтального скролла; read-only live smoke отделен от fixture E2E.

- [ ] Добавить E2E проверки широких таблиц, 200% zoom, последнего CTA над мобильной навигацией и всех CTA с клавиатуры; отдельно проверить отсутствие визуального обрезания заголовков, аннотаций и figcaption на 320/390/768/1024/1440/1920 px. Убедиться, что тесты падают при искусственном перекрытии/overflow.
- [ ] Выполнить `npm run typecheck`, `npm run responsive:check`, `npm run test`, `npm run build:ci`, `npx playwright test e2e/tire-iq-layout.spec.ts`; зафиксировать конкретные результаты каждого шага.
- [ ] Снять и сравнить 320/390/768/1440/1920 px для главной, категории и статьи; проверить computed CSS Grid и ширины в консоли согласно `AGENTS.md`.
- [ ] После каждого Task сравнить текущие снимки и computed styles с базой Task 1; вести короткий журнал новых визуальных проблем (URL, viewport, элемент, снимок, причина, решение). Исправлять обнаруженное в задаче соответствующего компонента и повторять проверку соседних страниц при изменении общего токена.
- [ ] Проверить для каждого типа медиа фактическую загрузку после прокрутки, читаемость предмета и crop на 390/768/1440 px; если найден `Edit`/водяной знак в исходном ассете, заменить или исправить ассет отдельным контролируемым изменением, а не скрывать его кадрированием.
- [ ] Только чтением открыть опубликованные `/tire-iq/`, наполненную и пустую категории, выборку из 13 статей; после публикации отдельно подтвердить реально загруженную версию. Если сайт недоступен, отметить BLOCKED, а не PASS.
- [ ] Просмотреть итоговый `git diff` и `git status`, подтвердить отсутствие посторонних правок, записать ограничения и принятые продуктовые решения.

## Итог самопроверки плана

Все требования спецификации имеют задачу: hero — 2, категории/счетчики/карточки — 3, статья/медиа/HTML — 4, фикстуры и матрица — 1/5. Вопрос о видимости пустых категорий и выделении первого материала указан как продуктовый; текущие рекомендации явно заложены в Task 3 и локально заменяемы. Риск живой десктопной статьи остается открытым до Task 5.
