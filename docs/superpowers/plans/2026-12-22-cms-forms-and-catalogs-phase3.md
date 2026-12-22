# CMS Forms and Catalogs — Phase 3

**Goal:** Put primary content and decisions first in editors, and make category and page lists easier to scan. Continue the approved audit spec without changing API or publication rules.

**Scope:** `frontend-cms` only. Preserve existing dirty work in this checkout and other repositories. Browser tests use the published snapshot for reading; no write, delete, publish or permission operation against connected services.

## Tasks

1. Reorder home and Shop home page editor sections so public content starts before search metadata. Keep all existing fields and their save contracts. Verify tab order and saves in component tests.
2. In the Shop product card, keep title, category, price mode, price and availability immediately visible. Put infrequent subcategory administration and optional descriptive/merchandising fields in labeled disclosures. Explain `priceOnRequest` based on the existing public rendering contract. Keep conditional blockers and focus access intact.
3. Give Tire IQ a clear article/category split, localized statuses and separate published/draft counts. Put advanced category controls behind explicit actions, preserve publication confirmations and backend permissions. Add list tests.
4. Simplify page and Shop category catalog controls where the list already gives better comparison than tiles. Keep the existing route and status contract, and make load/empty states distinct.
5. Run narrow behavior tests, full bounded suite, typecheck, lint, production build and responsive browser checks at 320/390/1280 CSS px where available. Record blocked checks honestly.

## Exclusions requiring a product decision

- Whether `/` or `/tires/directions` is the canonical start for tire work. Keep both routes until the navigation contract is decided.
- Claims that a CMS publish reached the public site. This requires an isolated end-to-end harness and published API verification.

## Выполнено и проверено

- Главная и главная Shop открываются с Hero и основного содержания; SEO перенесено в конец редактора.
- В товаре название, категория, режим цены, цена и наличие видны сразу. Вторичные поля свёрнуты; переход к блокеру публикации раскрывает нужную секцию.
- Tire IQ: отдельные списки категорий и статей, поиск и фильтры статей, русские статусы, раздельные счётчики. Исправлена потеря `categoryId` в локальном клиенте и опубликованном снимке; серверный `listMaterials` уже отдаёт поле. Опасные действия категории спрятаны в меню с подтверждением, серверные права не менялись.
- Страницы показываются компактным списком без переключателя вида. Shop открывается списком по умолчанию с возможностью переключиться на плитки. Увеличены базовый текст и подписи; контраст основных токенов измерен и исправлен в спецификации.
- Короткие формы категории Tire IQ, направления шин и типа диска ограничены читаемой шириной; SEO направлений и типов раскрывается по запросу.
- Боковое меню разбито на четыре группы по задачам. На 1280 × 800 px все пункты, профиль и кнопка сворачивания помещаются без прокрутки; мобильная структура маршрутов не менялась.
- `npm test`: 315/315 PASS (61 файл); `npm run typecheck`: PASS; `npm run lint`: PASS с 28 предупреждениями; `npm run build`: PASS; `git diff --check`: PASS.
- В браузере проверены страницы на 320 px, Shop на 390 и 1280 px, редактор главной на 320/390 px: горизонтального переполнения не обнаружено. Проверка Tire IQ с живыми категориями BLOCKED: боевой API не ответил, а опубликованный снимок не содержит категории Tire IQ; показано корректное состояние ошибки без ложной пустоты. Запись и публикация в боевой CMS не выполнялись.
