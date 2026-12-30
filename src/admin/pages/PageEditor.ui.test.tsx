// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({ client: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("@/admin/client/localStore", () => ({ browserAdminClient: () => mockState.client }));

import { AdminClientError } from "@/admin/client/errors";
import { PageEditor } from "./PageEditor";

const draft = {
  id: "about",
  seoTitle: "Исходный заголовок",
  seoDescription: "Описание",
  hero: { eyebrow: "", title: "О нас", lead: "" },
  documents: [],
};
const pageRecord = {
  id: "about",
  draft,
  savedDraft: draft,
  publishedSnapshot: draft,
  hidden: false,
  slugLocked: false,
  lastSavedBy: "editor",
  lastPublishedBy: "admin",
};
const shopHomeDraft = {
  id: "shop-home",
  seoTitle: "Shop",
  seoDescription: "",
  hero: { eyebrow: "", title: "", lead: "", cta: { label: "", href: "" } },
  wheelsIntro: { eyebrow: "", title: "", lead: "", kicker: "" },
  homeCarousel: { diskCaption: "Кованые диски, созданные под ваш автомобиль" },
  orderSteps: [],
  categoryCarousel: [],
  catalog: { copy: { eyebrow: "", title: "", lead: "", sectionTitle: "" }, tiles: [] },
  vehicles: { eyebrow: "", title: "", lead: "", cta: { label: "", href: "" }, slides: [] },
};
const shopHomeRecord = { ...pageRecord, id: "shop-home", draft: shopHomeDraft, savedDraft: shopHomeDraft, publishedSnapshot: shopHomeDraft };
const homeDraft = {
  id: "home",
  seoTitle: "Главная",
  seoDescription: "",
  hero: { eyebrow: "", title: "Шины", lead: "", image: null, primaryCta: { label: "", href: "" }, secondaryCta: { label: "", href: "" }, metricLabel: "", metricText: "" },
  directions: { eyebrow: "", title: "", lead: "" },
  expertise: { eyebrow: "Практика", title: "Экспертиза", lead: "Поддержка", image: null, cta: { label: "Изучить материалы", href: "/tire-iq" } },
  branding: { eyebrow: "", title: "Брендирование", lead: "", cta: { label: "Обсудить", href: "/contact" }, beforeCaption: "До", afterCaption: "После", beforeImage: null, afterImage: null },
  shopCampaign: { eyebrow: "", title: "", lead: "", image: null, cta: { label: "", href: "" } },
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("PageEditor conflict recovery", () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
    mockState.client = {
      getSession: vi.fn().mockResolvedValue({ login: "editor", role: "editor", capabilities: ["edit_site_pages"] }),
      getPage: vi.fn().mockImplementation(async (key: string) => key === "shop-home" ? shopHomeRecord : pageRecord),
      listShopCategories: vi.fn().mockResolvedValue([]),
      listAssets: vi.fn().mockResolvedValue([]),
      listChangeSets: vi.fn().mockResolvedValue([]),
      savePage: vi.fn().mockRejectedValue(new AdminClientError("conflict")),
    };
  });

  it.each([
    ["shop-home", "shop"],
    ["shop-payment", "shop"],
    ["about", "shared"],
    ["payment", null],
  ] as const)("links %s to its own list section", async (pageKey, surface) => {
    if (pageKey === "shop-payment" || pageKey === "payment") {
      const next = { ...draft, id: pageKey };
      mockState.client.getPage.mockResolvedValue({ ...pageRecord, id: pageKey, draft: next, savedDraft: next });
    }
    render(createElement(PageEditor, { pageKey }));
    const back = await screen.findByRole("link", { name: /Назад к страницам/ });
    const url = new URL((back as HTMLAnchorElement).href);
    expect(url.pathname).toMatch(/^\/pages\/?$/);
    expect(url.searchParams.get("surface")).toBe(surface);
  });

  it("keeps the editor's text visible and reports conflict after a stale save", async () => {
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "about" }));

    const title = await screen.findByLabelText("Заголовок страницы в поиске");
    await user.clear(title);
    expect(screen.getByText("История бренда | Bizon Tires")).toBeTruthy();
    await user.type(title, "Изменённый текст во второй вкладке");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect(await screen.findByText(/уже изменили в другой вкладке/i)).toBeTruthy();
    expect(title).toHaveProperty("value", "Изменённый текст во второй вкладке");
  });

  it("previews Shop home with its own defaults and keeps the fields empty", async () => {
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "shop-home" }));
    await user.click(await screen.findByRole("tab", { name: "Для поиска" }));
    const title = screen.getByRole("textbox", { name: "Заголовок страницы в поиске" });
    await user.clear(title);
    const preview = within(screen.getByRole("region", { name: "Пример для поиска" }));
    expect(preview.getByText("Кованые диски BIZON Shop | Bizon Tires")).toBeTruthy();
    expect(preview.getByText("Кованые диски BIZON под заказ, аксессуары и outdoor-товары.")).toBeTruthy();
    expect(preview.getByText("/shop/")).toBeTruthy();
    expect(title).toHaveProperty("value", "");
    expect(mockState.client.savePage).not.toHaveBeenCalled();
  });

  it("keeps route-dependent Shop text unresolved instead of using the hero or navigation label", async () => {
    const user = userEvent.setup();
    const page = { ...draft, id: "shop-payment", seoTitle: "", seoDescription: "" };
    mockState.client.getPage.mockResolvedValue({ ...pageRecord, id: page.id, draft: page, savedDraft: page });
    render(createElement(PageEditor, { pageKey: "shop-payment" }));
    await user.click(await screen.findByRole("button", { name: "В поиске" }));
    const preview = within(screen.getByRole("region", { name: "Пример для поиска" }));
    expect(preview.getByText("/shop/payment/")).toBeTruthy();
    expect(preview.getAllByText("Определится при сборке")).toHaveLength(2);
    expect(mockState.client.savePage).not.toHaveBeenCalled();
  });

  it("edits and saves structured editorial sections for a stub page", async () => {
    const savePage = vi.fn().mockImplementation(async (_key: string, next: typeof draft) => ({ ...pageRecord, draft: next, savedDraft: next }));
    mockState.client.savePage = savePage;
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "about" }));

    await user.click(await screen.findByRole("button", { name: "Добавить раздел" }));
    await user.type(screen.getByLabelText("Заголовок раздела"), "Содержание из CMS");
    await user.type(screen.getByLabelText("Текст раздела"), "Текст после публикации");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect(await screen.findByRole("status")).toBeTruthy();
    expect(savePage).toHaveBeenCalledWith("about", expect.objectContaining({
      sections: [expect.objectContaining({ heading: "Содержание из CMS", body: "Текст после публикации" })],
    }));
  });

  it("adds and saves a CMS-managed Recovery carousel slide", async () => {
    const recoveryDraft = { ...draft, id: "delivery", hero: { ...draft.hero, title: "Восстановление и утилизация шин" }, recoveryCarousel: [] as { id: string; title: string; image: null }[] };
    const recoveryRecord = { ...pageRecord, id: "delivery", draft: recoveryDraft, savedDraft: recoveryDraft, publishedSnapshot: recoveryDraft };
    const savePage = vi.fn().mockImplementation(async (_key: string, next: typeof recoveryDraft) => ({ ...recoveryRecord, draft: next, savedDraft: next }));
    mockState.client.getPage = vi.fn().mockResolvedValue(recoveryRecord);
    mockState.client.savePage = savePage;
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "delivery" }));

    expect(await screen.findByRole("button", { name: "Лид" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Изображение шапки" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Новая глава" })).toBeNull();
    await user.click(await screen.findByRole("button", { name: "Добавить слайд" }));
    await user.type(screen.getByLabelText("Название модели"), "DSR 188");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect(await screen.findByRole("status")).toBeTruthy();
    expect(savePage).toHaveBeenCalledWith("delivery", expect.objectContaining({
      recoveryCarousel: [expect.objectContaining({ title: "DSR 188", image: null })],
    }));
  });

  it.each([
    { pageKey: "about", layout: "aside", clearedImage: null },
  ] as const)("saves and clears a hero placement from the common field on $pageKey", async ({ pageKey, layout, clearedImage }) => {
    const image = {
      assetId: "asset-page-hero",
      alt: "Исходная подпись",
      focalX: 0.5,
      focalY: 0.7,
      crop: { x: 0, y: 0, width: 1, height: 1 },
    };
    const pageDraft = { ...draft, id: pageKey, hero: { ...draft.hero, image } };
    const record = { ...pageRecord, id: pageKey, draft: pageDraft, savedDraft: pageDraft, publishedSnapshot: pageDraft };
    const savePage = vi.fn().mockImplementation(async (_key: string, next: typeof pageDraft) => ({ ...record, draft: next, savedDraft: next }));
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    mockState.client.savePage = savePage;
    mockState.client.listAssets = vi.fn().mockResolvedValue([
      { id: image.assetId, name: "hero.png", mimeType: "image/png", dataUrl: "/media/hero.png", usedBy: [] },
    ]);
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey }));

    const field = await screen.findByRole("group", { name: "Изображение шапки" });
    const controls = within(field);
    await controls.findByRole("img", { name: image.alt });
    expect(controls.getByLabelText("Предпросмотр фото и точки фокуса").getAttribute("data-page-hero-preview")).toBe(layout);
    const alt = controls.getByRole("textbox", { name: "Подпись к фото" });
    await user.clear(alt);
    await user.type(alt, "Грузовой автомобиль");
    await user.click(controls.getByRole("button", { name: "Мобильный" }));
    controls.getByRole("button", { name: "Положение изображения (mobile)" }).focus();
    await user.keyboard("{ArrowRight}");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect((await screen.findByRole("status")).textContent).toBe("Черновик сохранён");
    expect(savePage).toHaveBeenNthCalledWith(1, pageKey, expect.objectContaining({
      hero: {
        ...pageDraft.hero,
        image: {
          ...image,
          alt: "Грузовой автомобиль",
          focalByViewport: {
            desktop: { x: 0.5, y: 0.7 },
            tablet: { x: 0.5, y: 0.7 },
            mobile: { x: 0.49, y: 0.7 },
          },
        },
      },
    }));

    await user.click(controls.getByRole("button", { name: "Убрать фото" }));
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect((await screen.findByRole("status")).textContent).toBe("Черновик сохранён");
    expect(savePage).toHaveBeenNthCalledWith(2, pageKey, expect.objectContaining({
      hero: { ...pageDraft.hero, image: clearedImage },
    }));
  });

  it("saves a section that has no heading", async () => {
    const savePage = vi.fn().mockImplementation(async (_key: string, next: typeof draft) => ({ ...pageRecord, draft: next, savedDraft: next }));
    mockState.client.savePage = savePage;
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "about" }));

    await user.click(await screen.findByRole("button", { name: "Добавить раздел" }));
    await user.type(screen.getByLabelText("Текст раздела"), "Абзац без заголовка");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect(screen.getByRole("button", { name: "Сохранить" })).toHaveProperty("disabled", false);
    expect(savePage).toHaveBeenCalledWith("about", expect.objectContaining({
      sections: [expect.objectContaining({ heading: "", body: "Абзац без заголовка" })],
    }));
  });

  it("exposes video controls for all four BIZON homepage placements", async () => {
    const record = { ...pageRecord, id: "home", draft: homeDraft, savedDraft: homeDraft, publishedSnapshot: homeDraft };
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    render(createElement(PageEditor, { pageKey: "home" }));
    expect(await screen.findByText("Видео для hero")).toBeTruthy();
    expect(screen.getByText("Видео баннера TIRE IQ")).toBeTruthy();
    expect(screen.getByText("Видео баннера BRANDING")).toBeTruthy();
    expect(screen.getByText("Видео баннера BIZON SHOP")).toBeTruthy();
  });

  it("exposes and saves the existing Expertise media and CTA placements", async () => {
    const record = { ...pageRecord, id: "home", draft: homeDraft, savedDraft: homeDraft, publishedSnapshot: homeDraft };
    const savePage = vi.fn().mockResolvedValue(record);
    mockState.client.listAssets = vi.fn().mockResolvedValue([
      { id: "expertise-asset", name: "expertise.jpg", mimeType: "image/jpeg", dataUrl: "/media/expertise.jpg", usedBy: [] },
    ]);
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    mockState.client.savePage = savePage;
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "home" }));
    await user.click(await screen.findByRole("tab", { name: "Экспертиза" }));

    const expertiseImageFields = screen.getByRole("group", { name: "Изображение экспертизы" });
    await user.click(within(expertiseImageFields).getByRole("button", { name: "Выбрать из галереи" }));
    await user.click(await screen.findByRole("button", { name: "Выбрать expertise.jpg" }));
    const expertiseCta = screen.getByRole("group", { name: "Кнопка экспертизы" });
    const ctaLabel = within(expertiseCta).getByLabelText("Текст");
    await user.clear(ctaLabel);
    await user.type(ctaLabel, "Читать материалы");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect((await screen.findByRole("status")).textContent).toBe("Черновик сохранён");
    expect(savePage).toHaveBeenCalledWith("home", expect.objectContaining({
      expertise: expect.objectContaining({
        image: expect.objectContaining({ assetId: "expertise-asset" }),
        cta: { label: "Читать материалы", href: "/tire-iq" },
      }),
    }));
  });

  it("exposes and saves homepage branding copy, both gallery images, captions, and CTA", async () => {
    const record = { ...pageRecord, id: "home", draft: homeDraft, savedDraft: homeDraft, publishedSnapshot: homeDraft };
    const savePage = vi.fn().mockResolvedValue(record);
    mockState.client.listAssets = vi.fn().mockResolvedValue([
      { id: "branding-before", name: "before.jpg", mimeType: "image/jpeg", dataUrl: "/media/before.jpg", usedBy: [] },
      { id: "branding-after", name: "after.jpg", mimeType: "image/jpeg", dataUrl: "/media/after.jpg", usedBy: [] },
    ]);
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    mockState.client.savePage = savePage;
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "home" }));
    await user.click(await screen.findByRole("tab", { name: "Брендинг" }));

    await user.click(screen.getAllByRole("button", { name: "Выбрать из галереи" })[0]);
    await user.click(await screen.findByRole("button", { name: "Выбрать before.jpg" }));
    await user.click(screen.getAllByRole("button", { name: "Выбрать из галереи" })[1]);
    await user.click(await screen.findByRole("button", { name: "Выбрать after.jpg" }));
    const cta = screen.getByRole("group", { name: "Кнопка брендирования" });
    await user.clear(within(cta).getByLabelText("Текст"));
    await user.type(within(cta).getByLabelText("Текст"), "Запросить расчёт");
    await user.clear(screen.getByLabelText("Подпись сравнения до"));
    await user.type(screen.getByLabelText("Подпись сравнения до"), "Без нанесения");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect((await screen.findByRole("status")).textContent).toBe("Черновик сохранён");
    expect(savePage).toHaveBeenCalledWith("home", expect.objectContaining({
      branding: expect.objectContaining({
        beforeImage: expect.objectContaining({ assetId: "branding-before" }),
        afterImage: expect.objectContaining({ assetId: "branding-after" }),
        cta: { label: "Запросить расчёт", href: "/contact" },
        beforeCaption: "Без нанесения",
      }),
    }));
  });

  it("lets an editor save and submit a change set without direct publish controls", async () => {
    const changeSet = {
      id: "change-1",
      authorUserId: "editor-id",
      authorLogin: "editor",
      status: "open",
      submittedAt: null as string | null,
      entries: [{ entityType: "page", entityId: "about", fieldChanges: [{ path: "seoTitle" }] }],
    };
    mockState.client.savePage = vi.fn().mockImplementation(async (_key: string, next: typeof draft) => ({ ...pageRecord, draft: next, savedDraft: next }));
    mockState.client.listChangeSets = vi.fn().mockImplementation(async () => [changeSet]);
    mockState.client.submitChangeSet = vi.fn().mockImplementation(async () => {
      changeSet.status = "pending_review";
      changeSet.submittedAt = "2026-10-08T00:00:00.000Z";
      return changeSet;
    });
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "about" }));

    const title = await screen.findByLabelText("Заголовок страницы в поиске");
    await user.clear(title);
    await user.type(title, "Черновик редактора");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));
    const submit = await screen.findByRole("button", { name: "Отправить на одобрение" });
    expect(screen.queryByRole("button", { name: "Опубликовать" })).toBeNull();
    await user.click(submit);

    expect(await screen.findByText(/Отправлено на одобрение/i)).toBeTruthy();
    expect(mockState.client.submitChangeSet).toHaveBeenCalledWith("change-1");
  });

  it("keeps the carousel editor out of the general Shop page editor", async () => {
    const shopRecord = { ...pageRecord, id: "shop-home", draft: shopHomeDraft, savedDraft: shopHomeDraft, publishedSnapshot: shopHomeDraft };
    mockState.client.getPage = vi.fn().mockResolvedValue(shopRecord);
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "shop-home" }));

    expect(await screen.findByRole("heading", { name: "Магазин" })).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: "Ввод дисков" }));
    const wheelsIntro = screen.getByRole("heading", { name: "Ввод дисков" }).closest("section");
    expect(wheelsIntro?.textContent).not.toContain("Лид");
    expect(screen.queryByRole("heading", { name: "Карусель главной" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Карусель категорий на главной" })).toBeNull();
  });

  it("does not expose the retired Shop campaign lead in CMS", async () => {
    mockState.client.getPage = vi.fn().mockResolvedValue({ ...pageRecord, id: "home", draft: homeDraft, savedDraft: homeDraft, publishedSnapshot: homeDraft });
    render(createElement(PageEditor, { pageKey: "home" }));

    await userEvent.setup().click(await screen.findByRole("tab", { name: "Кампания магазина" }));
    const campaign = (await screen.findByRole("heading", { name: "Кампания магазина" })).closest("section");
    expect(campaign).toBeTruthy();
    expect(within(campaign!).queryByLabelText("Лид")).toBeNull();
  });

  it("embeds independently saved Shop carousel captions in Home campaign", async () => {
    const homeRecord = { ...pageRecord, id: "home", draft: homeDraft, savedDraft: homeDraft, publishedSnapshot: homeDraft };
    const shopRecord = { ...pageRecord, id: "shop-home", draft: shopHomeDraft, savedDraft: shopHomeDraft, publishedSnapshot: shopHomeDraft };
    mockState.client.getPage = vi.fn().mockImplementation(async (key: string) => key === "home" ? homeRecord : shopRecord);
    mockState.client.listShopCategories = vi.fn().mockResolvedValue([{
      id: "tires",
      draft: { id: "tires", name: "Шины", slug: "tires", description: "", sortOrder: 1, showInMenu: true, carousel: [] },
      savedDraft: null, publishedSnapshot: null, hidden: false, slugLocked: false, lastSavedBy: null, lastPublishedBy: null,
    }]);
    mockState.client.listAssets = vi.fn().mockResolvedValue([]);
    mockState.client.savePage = vi.fn().mockImplementation(async (key: string, next: typeof homeDraft | typeof shopHomeDraft) => ({
      ...(key === "home" ? homeRecord : shopRecord), draft: next, savedDraft: next,
    }));
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/pages/editor/?key=home");
    render(createElement(PageEditor, { pageKey: "home" }));

    expect((await screen.findByRole("tab", { name: "Hero" })).getAttribute("aria-selected")).toBe("true");
    await user.click(await screen.findByRole("tab", { name: "Для поиска" }));
    const searchTitle = await screen.findByLabelText("Заголовок страницы в поиске");
    await user.clear(searchTitle);
    expect(screen.getByText("Bizon Tires — Премиальная большегрузная резина")).toBeTruthy();
    await user.type(searchTitle, "Главная после правки");
    await user.click(await screen.findByRole("tab", { name: "Кампания магазина" }));
    const carouselHeading = await screen.findByRole("heading", { name: "Подписи карусели иконок" });
    const campaign = screen.getByRole("heading", { name: "Кампания магазина" }).closest("section");
    expect(carouselHeading.closest("[data-document-tab-panel]")?.getAttribute("data-document-tab-panel")).toBe(campaign?.id);
    const diskCaption = await screen.findByRole("textbox", { name: "Подпись для карусели — Диски" });
    await user.clear(diskCaption);
    await user.type(diskCaption, "Диски Bizon");

    const saveButtons = screen.getAllByRole("button", { name: "Сохранить" });
    await user.click(saveButtons[0]);
    expect(mockState.client.savePage).toHaveBeenCalledWith("shop-home", expect.objectContaining({ homeCarousel: { diskCaption: "Диски Bizon" } }));
    expect(mockState.client.savePage).not.toHaveBeenCalledWith("home", expect.anything());

    await user.click(screen.getAllByRole("button", { name: "Сохранить" }).at(-1)!);
    expect(mockState.client.savePage).toHaveBeenCalledWith("home", expect.objectContaining({ seoTitle: "Главная после правки" }));
  });

  it("edits the contact profile: address label, channel toggle, removal, and a custom channel", async () => {
    const contactDraft = {
      id: "contact",
      seoTitle: "Контакты",
      seoDescription: "",
      hero: { eyebrow: "", title: "", lead: "" },
      documents: [],
      siteProfile: {
        phone: "+7 (421) 200-00-00",
        email: "sales@bizon.ru",
        address: "Хабаровск",
        legalSummary: "Юридические реквизиты будут предоставлены позже.",
        requisites: [
          { id: "inn", label: "ИНН", value: "Информация будет предоставлена позже." },
        ],
        channels: [
          { id: "telegram", label: "Telegram", href: "https://t.me/bizon", enabled: true },
          { id: "vk", label: "VK", href: "https://vk.com/bizon", enabled: true },
        ],
      },
    };
    const record = { ...pageRecord, id: "contact", draft: contactDraft, savedDraft: contactDraft, publishedSnapshot: contactDraft };
    const savePage = vi.fn().mockImplementation(async (_key: string, next: typeof contactDraft) => ({ ...record, draft: next, savedDraft: next }));
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    mockState.client.savePage = savePage;
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "contact" }));

    expect(await screen.findByLabelText("Адрес")).toHaveProperty("value", "Хабаровск");
    await user.click(within(screen.getByRole("group", { name: "Telegram" })).getByRole("button", { name: "Удалить канал" }));
    await user.click(within(screen.getByRole("group", { name: "VK" })).getByRole("checkbox", { name: "Показывать" }));
    await user.click(screen.getByRole("button", { name: "Добавить канал" }));
    const created = screen.getByRole("group", { name: "Новый канал" });
    await user.type(within(created).getByLabelText("Название"), "Дзен");
    await user.type(within(created).getByLabelText("Ссылка"), "https://dzen.ru/bizon");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect((await screen.findByRole("status")).textContent).toBe("Черновик сохранён");
    expect(savePage).toHaveBeenCalledWith("contact", expect.objectContaining({
      siteProfile: expect.objectContaining({
        phone: "+7 (421) 200-00-00",
        channels: [
          { id: "vk", label: "VK", href: "https://vk.com/bizon", enabled: false },
          { id: expect.stringMatching(/^channel-/), label: "Дзен", href: "https://dzen.ru/bizon", enabled: true },
        ],
      }),
    }));
  });

  it("saves the request notices with the contact page", async () => {
    const contactDraft = {
      id: "contact",
      seoTitle: "Контакты",
      seoDescription: "",
      hero: { eyebrow: "", title: "", lead: "" },
      documents: [],
      siteProfile: {
        phone: "",
        email: "",
        address: "",
        legalSummary: "Реквизиты оператора.",
        priceNotice: "Цены ориентировочные.",
        madeToOrderNotice: "Часть продукции — под заказ.",
        requisites: [],
        channels: [],
      },
    };
    const record = { ...pageRecord, id: "contact", draft: contactDraft, savedDraft: contactDraft, publishedSnapshot: contactDraft };
    const savePage = vi.fn().mockImplementation(async (_key: string, next: typeof contactDraft) => ({ ...record, draft: next, savedDraft: next }));
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    mockState.client.savePage = savePage;
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "contact" }));

    expect(await screen.findByLabelText("Адрес")).toBeTruthy();
    expect(screen.queryByLabelText("Краткое описание реквизитов")).toBeNull();
    const price = screen.getByLabelText("Цены и наличие");
    const order = screen.getByLabelText("Товар под заказ");
    expect(price).toHaveProperty("value", "Цены ориентировочные.");
    expect(order).toHaveProperty("value", "Часть продукции — под заказ.");
    await user.clear(price);
    await user.type(price, "Цены подтверждает менеджер.");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect(savePage).toHaveBeenCalledWith("contact", expect.objectContaining({
      siteProfile: expect.objectContaining({
        priceNotice: "Цены подтверждает менеджер.",
        madeToOrderNotice: "Часть продукции — под заказ.",
        legalSummary: "Реквизиты оператора.",
      }),
    }));
  });

  it("loads the policy chapters from the supplied document into a reviewable draft", async () => {
    const privacyDraft = {
      id: "privacy-policy",
      seoTitle: "Политика",
      seoDescription: "",
      hero: { eyebrow: "Документы", title: "Политика конфиденциальности", lead: "" },
      documents: [],
      featuresHeading: "Ключевые положения",
      features: [{ id: "operator", title: "Оператор", text: "Старый текст" }],
      sections: [{ id: "old-section", heading: "Старый раздел", body: "Старый текст" }],
    };
    const privacyRecord = { ...pageRecord, id: "privacy-policy", draft: privacyDraft, savedDraft: privacyDraft, publishedSnapshot: privacyDraft };
    mockState.client.getPage = vi.fn().mockResolvedValue(privacyRecord);
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "privacy-policy" }));

    expect(await screen.findByRole("heading", { name: "Структура политики" })).toBeTruthy();
    expect(screen.queryByLabelText("Краткое описание реквизитов")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Загрузить структуру из документа" }));

    expect(screen.getAllByRole("button", { name: /^Поднять (главу|подраздел)/u })).toHaveLength(16);
    expect(screen.getByLabelText("Заголовок главы")).toHaveProperty("value", "1. ОБЩИЕ ПОЛОЖЕНИЯ");
    expect(screen.getByLabelText("Текст")).toHaveProperty("value", expect.stringContaining("1.1."));
  });

  it("publishes the contact card switch with the contact draft", async () => {
    const contactDraft = {
      id: "contact",
      seoTitle: "Контакты",
      seoDescription: "",
      hero: { eyebrow: "", title: "", lead: "" },
      documents: [],
      siteProfile: {
        phone: "+7 (421) 200-00-00",
        email: "sales@bizon.ru",
        address: "",
        legalSummary: "",
        requisites: [],
        channels: [],
      },
    };
    const record = { ...pageRecord, id: "contact", draft: contactDraft, savedDraft: contactDraft, publishedSnapshot: contactDraft };
    const savePage = vi.fn().mockImplementation(async (_key: string, next: typeof contactDraft) => ({ ...record, draft: next, savedDraft: next }));
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    mockState.client.savePage = savePage;
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "contact" }));

    expect(await screen.findByRole("radio", { name: "Форма" })).toHaveProperty("checked", true);
    await user.click(screen.getByRole("radio", { name: "Карточка" }));
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect(savePage).toHaveBeenCalledWith("contact", expect.objectContaining({
      siteProfile: expect.objectContaining({ contactSurface: "card" }),
    }));
  });

  it("shows a PDF upload failure beside the document control", async () => {
    const legalDraft = { id: "privacy-policy", seoTitle: "Политика", seoDescription: "", hero: { eyebrow: "", title: "", lead: "" }, documents: [] };
    mockState.client.getPage = vi.fn().mockResolvedValue({ ...pageRecord, id: "privacy-policy", draft: legalDraft, savedDraft: legalDraft, publishedSnapshot: legalDraft });
    mockState.client.listAssets = vi.fn().mockResolvedValue([]);
    mockState.client.createAsset = vi.fn().mockRejectedValue(new Error("storage offline"));
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "privacy-policy" }));

    await user.click(await screen.findByRole("button", { name: "Выбрать PDF из галереи" }));
    await user.upload(await screen.findByLabelText("Файл для библиотеки"), new File(["pdf"], "policy.pdf", { type: "application/pdf" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Не удалось загрузить файл");
  });

  it("edits the supplier form on the canvas: success text, a field, and removal; the about page has no form editor", async () => {
    const supplierDraft = {
      id: "become-a-supplier",
      seoTitle: "Поставщикам",
      seoDescription: "",
      hero: { eyebrow: "", title: "", lead: "" },
      documents: [],
      form: {
        successMessage: "Спасибо за предложение.",
        fields: [
          { id: "companyName", label: "Название компании", type: "text" as const, required: true },
          { id: "companySite", label: "Сайт", type: "url" as const, required: false },
        ],
      },
    };
    const record = { ...pageRecord, id: "become-a-supplier", draft: supplierDraft, savedDraft: supplierDraft, publishedSnapshot: supplierDraft };
    const savePage = vi.fn().mockImplementation(async (_key: string, next: typeof supplierDraft) => ({ ...record, draft: next, savedDraft: next }));
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    mockState.client.savePage = savePage;
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "become-a-supplier" }));

    expect(await screen.findByRole("region", { name: "Форма заявки" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Название компании" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Файл" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Кнопки" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Новая глава" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Отправить" }));
    expect(screen.getByLabelText("Текст после отправки")).toHaveProperty("value", "Спасибо за предложение.");
    expect(screen.getByLabelText("Текст кнопки")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Закрыть" }));

    await user.click(screen.getByRole("button", { name: "Сайт" }));
    await user.clear(screen.getByRole("textbox", { name: "Название поля" }));
    await user.tab();
    await user.tab();
    await user.click(screen.getByRole("button", { name: "Новое поле" }));
    const created = screen.getByRole("group", { name: "Новое поле" });
    await user.type(within(created).getByLabelText("Название поля"), "Регион");
    await user.click(within(created).getByRole("checkbox", { name: "Обязательное" }));
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect((await screen.findByRole("status")).textContent).toBe("Черновик сохранён");
    expect(savePage).toHaveBeenCalledWith("become-a-supplier", expect.objectContaining({
      form: expect.objectContaining({
        successMessage: "Спасибо за предложение.",
        fields: [
          { id: "companyName", label: "Название компании", type: "text", required: true },
          { id: expect.stringMatching(/^field-/), label: "Регион", type: "text", required: true },
        ],
      }),
    }));

    cleanup();
    mockState.client.getPage = vi.fn().mockResolvedValue(pageRecord);
    render(createElement(PageEditor, { pageKey: "about" }));
    await screen.findByLabelText("Заголовок страницы в поиске");
    expect(screen.queryByRole("region", { name: "Форма заявки" })).toBeNull();
    expect(screen.queryByLabelText("Текст после отправки")).toBeNull();
  });

  it("shows the warranty form on the canvas and no buttons constructor", async () => {
    const warrantyDraft = {
      id: "warranty",
      seoTitle: "Гарантия",
      seoDescription: "",
      hero: { eyebrow: "", title: "", lead: "" },
      documents: [],
      form: {
        successMessage: "",
        fields: [{ id: "claimName", label: "Имя", type: "text" as const, required: true }],
      },
    };
    const record = { ...pageRecord, id: "warranty", draft: warrantyDraft, savedDraft: warrantyDraft, publishedSnapshot: warrantyDraft };
    const savePage = vi.fn().mockImplementation(async (_key: string, next: typeof warrantyDraft) => ({ ...record, draft: next, savedDraft: next }));
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    mockState.client.savePage = savePage;
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "warranty" }));

    expect(await screen.findByRole("region", { name: "Форма заявки" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Документы" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Кнопки" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Добавить кнопки" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Имя" }));
    const nameField = screen.getByRole("textbox", { name: "Название поля" });
    await user.clear(nameField);
    await user.type(nameField, "Контакт");
    await user.click(screen.getByRole("button", { name: "Отправить" }));
    const success = screen.getByLabelText("Текст после отправки");
    expect(success).toHaveProperty("value", "");
    await user.type(success, "Заявка принята.");
    await user.click(screen.getByRole("button", { name: "Закрыть" }));
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect((await screen.findByRole("status")).textContent).toBe("Черновик сохранён");
    expect(savePage).toHaveBeenCalledWith("warranty", expect.objectContaining({
      form: expect.objectContaining({
        successMessage: "Заявка принята.",
        fields: [{ id: "claimName", label: "Контакт", type: "text", required: true }],
      }),
    }));
  });

  it("does not offer a free cart URL on the payment canvas and does not publish the copy", async () => {
    const paymentDraft = {
      id: "payment",
      seoTitle: "Оплата",
      seoDescription: "",
      hero: { eyebrow: "", title: "Оплата", lead: "" },
      documents: [],
      cta: { label: "В корзину", href: "/cart" },
    };
    const paymentRecord = { ...pageRecord, id: "payment", draft: paymentDraft, savedDraft: paymentDraft, publishedSnapshot: paymentDraft };
    const shopDraft = {
      id: "shop-payment",
      seoTitle: "Оплата магазина",
      seoDescription: "Другой текст",
      hero: { eyebrow: "Shop", title: "Оплата в магазине", lead: "Срок в предложении" },
      documents: [],
      cta: { label: "К заявке", href: "/shop/cart" },
    };
    const shopRecord = { ...pageRecord, id: "shop-payment", draft: shopDraft, savedDraft: shopDraft, publishedSnapshot: shopDraft };
    const savePage = vi.fn().mockImplementation(async (_key: string, next: typeof paymentDraft) => ({ ...paymentRecord, draft: next, savedDraft: next }));
    const publishPage = vi.fn();
    mockState.client.getPage = vi.fn().mockImplementation(async (key: string) => (key === "shop-payment" ? shopRecord : paymentRecord));
    mockState.client.savePage = savePage;
    mockState.client.publishPage = publishPage;
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "payment" }));

    expect(await screen.findByRole("link", { name: "Открыть в BIZON SHOP" })).toHaveProperty("href", expect.stringContaining("key=shop-payment"));
    expect(screen.queryByRole("region", { name: "Форма заявки" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Опубликовать" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Подставить текст с другой стороны" }));
    expect(await screen.findByText(/возможен дубль/i)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "В поиске" }));
    const dialog = within(screen.getByRole("dialog", { name: "Для поиска" }));
    expect(dialog.getByLabelText("Заголовок страницы в поиске")).toHaveProperty("value", shopDraft.seoTitle);
    expect(dialog.getByLabelText("Описание страницы в поиске")).toHaveProperty("value", shopDraft.seoDescription);
    expect(dialog.getByText("Оплата магазина | Bizon Tires")).toBeTruthy();
    await user.click(dialog.getByRole("button", { name: "Закрыть" }));
    await user.click(await screen.findByRole("button", { name: "К заявке" }));

    expect(screen.getByRole("textbox", { name: "Текст ссылки" })).toHaveProperty("value", "К заявке");
    expect(screen.queryByRole("textbox", { name: "Адрес ссылки" })).toBeNull();
    expect(screen.getByText("Адрес корзины: /cart")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Закрыть" }));
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect(savePage).toHaveBeenCalledTimes(1);
    expect(savePage).toHaveBeenCalledWith("payment", expect.objectContaining({
      id: "payment",
      seoTitle: shopDraft.seoTitle,
      seoDescription: shopDraft.seoDescription,
      hero: expect.objectContaining({ title: "Оплата в магазине" }),
      cta: expect.objectContaining({ label: "К заявке", href: "/cart" }),
    }));
    expect(publishPage).not.toHaveBeenCalled();
  });

  it("publishes only this page when an admin uses Опубликовать on the canvas", async () => {
    const warrantyDraft = {
      id: "warranty",
      seoTitle: "Гарантия",
      seoDescription: "",
      hero: { eyebrow: "", title: "Гарантия", lead: "" },
      documents: [],
      form: { successMessage: "", fields: [] },
    };
    const record = { ...pageRecord, id: "warranty", draft: warrantyDraft, savedDraft: warrantyDraft, publishedSnapshot: warrantyDraft };
    mockState.client.getSession = vi.fn().mockResolvedValue({ login: "admin", role: "admin", capabilities: [] });
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    mockState.client.publishPage = vi.fn().mockResolvedValue(record);
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "warranty" }));

    await user.click(await screen.findByRole("button", { name: "Опубликовать" }));

    expect(mockState.client.publishPage).toHaveBeenCalledTimes(1);
    expect(mockState.client.publishPage).toHaveBeenCalledWith("warranty");
  });

  it("keeps the Recovery editor focused on approved copy and carousel controls", async () => {
    const deliveryDraft = {
      id: "delivery",
      seoTitle: "Восстановление и утилизация шин",
      seoDescription: "",
      hero: { eyebrow: "", title: "Восстановление и утилизация шин", lead: "" },
      documents: [],
      sections: [{ id: "section-1", heading: "Срок", body: "По согласованию" }],
    };
    const record = { ...pageRecord, id: "delivery", draft: deliveryDraft, savedDraft: deliveryDraft, publishedSnapshot: deliveryDraft };
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    render(createElement(PageEditor, { pageKey: "delivery" }));

    expect(await screen.findByRole("button", { name: "Восстановление и утилизация шин" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Срок" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Форма заявки" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Новая глава" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Изображение шапки" })).toBeNull();
    expect(screen.getByRole("region", { name: "Карусель восстановления шин" })).toBeTruthy();
  });

  it("saves a chapter without a heading and deletes a chapter from the trash button", async () => {
    const warrantyDraft = {
      id: "warranty",
      seoTitle: "Гарантия",
      seoDescription: "",
      hero: { eyebrow: "", title: "Гарантия", lead: "" },
      documents: [],
      sections: [
        { id: "section-1", heading: "", body: "Текст без заголовка" },
        { id: "section-2", heading: "Исключения", body: "Не покрывается" },
      ],
    };
    const record = { ...pageRecord, id: "warranty", draft: warrantyDraft, savedDraft: warrantyDraft, publishedSnapshot: warrantyDraft };
    const savePage = vi.fn().mockImplementation(async (_key: string, next: typeof warrantyDraft) => ({ ...record, draft: next, savedDraft: next }));
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    mockState.client.savePage = savePage;
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "warranty" }));

    expect(await screen.findAllByRole("button", { name: "Удалить главу" })).toHaveLength(2);
    await user.click(screen.getAllByRole("button", { name: "Удалить главу" })[0]);
    expect(screen.queryByRole("button", { name: "Текст без заголовка" })).toBeNull();
    expect(screen.queryByText(/заголовок или удалите/i)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect((await screen.findByRole("status")).textContent).toBe("Черновик сохранён");
    expect(savePage).toHaveBeenCalledWith("warranty", expect.objectContaining({
      sections: [{ id: "section-2", heading: "Исключения", body: "Не покрывается" }],
    }));
  });

  it("does not offer an empty chapter or a twin on branding", async () => {
    const brandingDraft = {
      id: "branding",
      seoTitle: "Брендинг",
      seoDescription: "",
      hero: { eyebrow: "", title: "Брендинг", lead: "" },
      documents: [],
    };
    const record = { ...pageRecord, id: "branding", draft: brandingDraft, savedDraft: brandingDraft, publishedSnapshot: brandingDraft };
    mockState.client.getPage = vi.fn().mockResolvedValue(record);
    render(createElement(PageEditor, { pageKey: "branding" }));

    expect(await screen.findByRole("region", { name: "Форма заявки" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Новая глава" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Подставить текст с другой стороны" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Открыть в BIZON/ })).toBeNull();
  });

  it("does not throw on an older supplier draft without a form", async () => {
    const olderDraft = { ...draft, id: "become-a-supplier" };
    mockState.client.getPage = vi.fn().mockResolvedValue({ ...pageRecord, id: "become-a-supplier", draft: olderDraft, savedDraft: olderDraft, publishedSnapshot: olderDraft });
    const user = userEvent.setup();
    render(createElement(PageEditor, { pageKey: "become-a-supplier" }));

    await user.click(await screen.findByRole("button", { name: "Отправить" }));
    expect(screen.getByLabelText("Текст после отправки")).toHaveProperty("value", "");
  });
});
