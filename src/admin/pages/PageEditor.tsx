"use client";

import { BlockNav, useAdminRole, useAdminSession } from "@/admin/ui/DocumentUI";
import { DocumentReviewFooter } from "@/admin/ui/DocumentReviewFooter";
import { Icon } from "@/admin/ui/Icon";
import { AdminLoading } from "@/admin/ui/AdminLoading";
import { SectionAccessNotice } from "@/admin/ui/SectionAccessNotice";
import { canEditorPerform } from "@/admin/domain/editorPermissions";
import Link from "next/link";

import { useEffect, useRef, useState } from "react";

import { DOCUMENT_STATUS, actionErrorText } from "@/admin/client/actionFeedback";
import { browserAdminClient } from "@/admin/client/localStore";
import { ShopHomeCampaignCarouselEditor } from "@/admin/shop/ShopHomeCampaignCarouselEditor";
import {
  LEGAL_PAGE_KEYS,
  PAGE_FORM_KEYS,
  type EntityRecord,
  type HomePageDraft,
  type PageCta,
  type PageDraft,
  type PageFormDraft,
  type PageKey,
  type PageSectionCopy,
  type ShopHomePageDraft,
  type SiteProfileDraft,
  type StubPageDraft,
} from "@/admin/domain/types";
import { PlacementFields } from "@/admin/media/PlacementFields";
import { DocumentFields } from "@/admin/media/DocumentFields";
import { VideoPlacementFields } from "@/admin/media/VideoPlacementFields";

import { editorialSaveBlockReason } from "./editorialSaveBlock";
import { PAGE_LABELS } from "./pageLabels";
import { PageHeroImageFields } from "./PageHeroImageFields";
import { TextPageCanvas } from "./TextPageCanvas";
import { PAGE_IMAGE_FRAMES } from "./pageImageFrame";
import { dropClearedCanvasBlocks, isTextCanvasPage } from "./textPageDraft";
import styles from "./PageEditor.module.css";

const PARAGRAPH_HINT = "Пустая строка начинает новый абзац.";

function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const next = items.slice();
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

function SectionFields({
  value,
  onChange,
  title,
  includeLead = true,
}: {
  value: PageSectionCopy;
  onChange: (next: PageSectionCopy) => void;
  title: string;
  includeLead?: boolean;
}) {
  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      <label>
        Надзаголовок
        <input
          value={value.eyebrow}
          onChange={(event) => onChange({ ...value, eyebrow: event.target.value })}
        />
      </label>
      <label>
        Заголовок
        <input value={value.title} onChange={(event) => onChange({ ...value, title: event.target.value })} />
      </label>
      {includeLead ? (
        <label>
          Лид
          <textarea value={value.lead} onChange={(event) => onChange({ ...value, lead: event.target.value })} />
        </label>
      ) : null}
    </section>
  );
}

function CtaFields({
  value,
  onChange,
  label,
}: {
  value: PageCta;
  onChange: (next: PageCta) => void;
  label: string;
}) {
  return (
    <fieldset className={styles.cta}>
      <legend>{label}</legend>
      <label>
        Текст
        <input
          value={value.label}
          onChange={(event) => onChange({ ...value, label: event.target.value })}
        />
      </label>
      <label>
        Ссылка
        <input value={value.href} onChange={(event) => onChange({ ...value, href: event.target.value })} />
      </label>
    </fieldset>
  );
}

function isLegalPage(id: string): boolean {
  return (LEGAL_PAGE_KEYS as readonly string[]).includes(id);
}

const EMPTY_PAGE_FORM: PageFormDraft = { successMessage: "", fields: [] };

const FIELD_TYPE_LABELS: Record<PageFormDraft["fields"][number]["type"], string> = {
  text: "Текст",
  tel: "Телефон",
  email: "Email",
  url: "Ссылка",
  textarea: "Многострочный текст",
};

const EMPTY_SITE_PROFILE: SiteProfileDraft = {
  phone: "",
  email: "",
  address: "",
  channels: [],
  legalSummary: "",
  priceNotice: "",
  madeToOrderNotice: "",
  requisites: [],
  contactSurface: "form",
};

function mergeSiteProfileDraft(raw: SiteProfileDraft | undefined): SiteProfileDraft {
  return {
    ...EMPTY_SITE_PROFILE,
    ...(raw ?? {}),
    legalSummary: raw?.legalSummary ?? "",
    priceNotice: raw?.priceNotice ?? "",
    madeToOrderNotice: raw?.madeToOrderNotice ?? "",
    requisites: raw?.requisites ?? [],
    channels: raw?.channels ?? [],
    contactSurface: raw?.contactSurface === "card" ? "card" : "form",
  };
}

function StubFields({
  draft,
  onChange,
}: {
  draft: StubPageDraft;
  onChange: (next: StubPageDraft) => void;
}) {
  const siteProfile = mergeSiteProfileDraft(draft.siteProfile);
  const patchSiteProfile = (patch: Partial<SiteProfileDraft>) => {
    onChange({ ...draft, siteProfile: { ...siteProfile, ...patch } });
  };
  const patchChannel = (index: number, patch: Partial<SiteProfileDraft["channels"][number]>) => {
    patchSiteProfile({ channels: siteProfile.channels.map((channel, channelIndex) => (channelIndex === index ? { ...channel, ...patch } : channel)) });
  };
  const [openPointId, setOpenPointId] = useState<string | null>(null);
  const [openSectionId, setOpenSectionId] = useState<string | null>(null);
  const form = draft.form ?? EMPTY_PAGE_FORM;
  const patchForm = (patch: Partial<PageFormDraft>) => onChange({ ...draft, form: { ...form, ...patch } });
  const formFields = form.fields.filter((field) => field.type in FIELD_TYPE_LABELS);
  const patchFormField = (index: number, patch: Partial<PageFormDraft["fields"][number]>) => {
    patchForm({ fields: formFields.map((field, fieldIndex) => (fieldIndex === index ? { ...field, ...patch } : field)) });
  };
  return (
    <>
      <SectionFields
        title="Шапка"
        value={draft.hero}
        onChange={(hero) => onChange({ ...draft, hero: { ...draft.hero, ...hero } })}
      />
      <PageHeroImageFields
        pageKey={draft.id}
        value={draft.hero.image}
        onChange={(image) => onChange({ ...draft, hero: { ...draft.hero, image: image ?? null } })}
      />
      {draft.id === "contact" ? (
        <section className={styles.section}>
          <h2>Подвал сайта и мессенджеры</h2>
          <p className="subheading">
            Контактные данные и ссылки на каналы связи отображаются в подвале (футере) основного сайта и BIZON Shop, а также на странице контактов. Канал без ссылки или с выключенным показом на сайте скрыт.
          </p>
          <div className={styles.contactGrid}>
            <fieldset className={styles.fullWidth}>
              <legend>Заявки на сайте</legend>
              <div className={styles.surfaceChoice}>
                <label>
                  <input
                    type="radio"
                    name="contact-surface"
                    value="form"
                    checked={siteProfile.contactSurface !== "card"}
                    onChange={() => patchSiteProfile({ contactSurface: "form" })}
                  />
                  Форма
                </label>
                <label>
                  <input
                    type="radio"
                    name="contact-surface"
                    value="card"
                    checked={siteProfile.contactSurface === "card"}
                    onChange={() => patchSiteProfile({ contactSurface: "card" })}
                  />
                  Карточка
                </label>
              </div>
              <p className={styles.hint}>
                Публикуется вместе с телефоном и email. Карточка заменяет формы заявок. В корзине список товаров остаётся, а под карточкой пишется «Форма заявки скоро появится!».
              </p>
            </fieldset>
            <label>
              Телефон
              <input
                type="tel"
                placeholder="+7 (800) 000-00-00"
                value={siteProfile.phone}
                onChange={(event) => patchSiteProfile({ phone: event.target.value })}
              />
            </label>
            <label>
              Email
              <input
                type="email"
                placeholder="info@bizon-tires.ru"
                value={siteProfile.email}
                onChange={(event) => patchSiteProfile({ email: event.target.value })}
              />
            </label>
            <label className={styles.fullWidth}>
              Адрес
              <input
                value={siteProfile.address}
                onChange={(event) => patchSiteProfile({ address: event.target.value })}
              />
            </label>
            <label className={styles.fullWidth}>
              Цены и наличие
              <textarea
                value={siteProfile.priceNotice}
                onChange={(event) => patchSiteProfile({ priceNotice: event.target.value })}
              />
            </label>
            <label className={styles.fullWidth}>
              Товар под заказ
              <textarea
                value={siteProfile.madeToOrderNotice}
                onChange={(event) => patchSiteProfile({ madeToOrderNotice: event.target.value })}
              />
            </label>
            <p className={`${styles.hint} ${styles.fullWidth}`}>Текст виден на обеих страницах заявки.</p>
          </div>
          <h3>Каналы связи (мессенджеры и соцсети)</h3>
          {siteProfile.channels.map((channel, index) => (
            <fieldset className={styles.row} key={channel.id}>
              <legend>{channel.label || "Новый канал"}</legend>
              <label>
                Название
                <input value={channel.label} onChange={(event) => patchChannel(index, { label: event.target.value })} />
              </label>
              <label>
                Ссылка
                <input
                  type="url"
                  placeholder="https://t.me/bizon_tires"
                  value={channel.href}
                  onChange={(event) => patchChannel(index, { href: event.target.value })}
                />
              </label>
              <label className={styles.checkboxField}>
                <input
                  type="checkbox"
                  checked={channel.enabled}
                  onChange={(event) => patchChannel(index, { enabled: event.target.checked })}
                />
                Показывать
              </label>
              <button
                type="button"
                onClick={() => patchSiteProfile({ channels: siteProfile.channels.filter((_, channelIndex) => channelIndex !== index) })}
              >
                Удалить канал
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            onClick={() => patchSiteProfile({ channels: [...siteProfile.channels, { id: `channel-${crypto.randomUUID()}`, label: "", href: "", enabled: true }] })}
          >
            Добавить канал
          </button>        </section>
      ) : null}
      {(PAGE_FORM_KEYS as readonly string[]).includes(draft.id) ? (
        <section className={styles.section}>
          <h2>Форма заявки</h2>
          <label>
            Текст после отправки
            <textarea value={form.successMessage} onChange={(event) => patchForm({ successMessage: event.target.value })} />
          </label>
          {formFields.map((field, index) => (
            <fieldset className={styles.row} key={field.id}>
              <legend>{field.label || "Новое поле"}</legend>
              <label>
                Название поля
                <input value={field.label} onChange={(event) => patchFormField(index, { label: event.target.value })} />
              </label>
              <label>
                Тип поля
                <select
                  value={field.type}
                  onChange={(event) => patchFormField(index, { type: event.target.value as typeof field.type })}
                >
                  {Object.entries(FIELD_TYPE_LABELS).map(([type, label]) => (
                    <option key={type} value={type}>{label}</option>
                  ))}
                </select>
              </label>
              <label className={styles.checkboxField}>
                <input type="checkbox" checked={field.required} onChange={(event) => patchFormField(index, { required: event.target.checked })} />
                Обязательное
              </label>
              <button type="button" onClick={() => patchForm({ fields: formFields.filter((_, fieldIndex) => fieldIndex !== index) })}>
                Удалить поле
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            onClick={() => patchForm({ fields: [...formFields, { id: `field-${crypto.randomUUID()}`, label: "", type: "text", required: false }] })}
          >
            Добавить поле
          </button>
        </section>
      ) : null}
      {draft.id !== "contact" ? <>
        <section className={styles.section}>
          <h2>Уведомление</h2>
          <label>
            Текст
            <textarea value={draft.notice?.body ?? ""} onChange={(event) => onChange({ ...draft, notice: { body: event.target.value } })} />
          </label>
          {draft.notice !== undefined ? <button type="button" onClick={() => onChange({ ...draft, notice: null })}>Убрать уведомление</button> : null}
        </section>
        <section className={styles.section}>
          <h2>Пункты</h2>
          <label>
            Заголовок списка
            <input value={draft.featuresHeading ?? ""} onChange={(event) => onChange({ ...draft, featuresHeading: event.target.value })} />
          </label>
          <p className={styles.hint}>{PARAGRAPH_HINT}</p>
          {(draft.features ?? []).map((feature, index) => (
            <div className={styles.editorialRow} key={feature.id}>
              <button type="button" className={styles.editorialSummary} aria-expanded={openPointId === feature.id} onClick={() => setOpenPointId(openPointId === feature.id ? null : feature.id)}>
                {feature.title.trim() || "Без заголовка"}
              </button>
              <button type="button" aria-label={`Поднять пункт ${index + 1}`} title="Поднять пункт" disabled={index === 0} onClick={() => onChange({ ...draft, features: moveItem(draft.features ?? [], index, -1) })}><Icon name="up" size={18} /></button>
              <button type="button" aria-label={`Опустить пункт ${index + 1}`} title="Опустить пункт" disabled={index === (draft.features ?? []).length - 1} onClick={() => onChange({ ...draft, features: moveItem(draft.features ?? [], index, 1) })}><Icon name="down" size={18} /></button>
              {openPointId === feature.id ? (
                <div className={styles.editorialBody}>
                  <label>Заголовок пункта<input value={feature.title} onChange={(event) => onChange({ ...draft, features: draft.features!.map((item, itemIndex) => itemIndex === index ? { ...item, title: event.target.value } : item) })} /></label>
                  <label>Текст<textarea value={feature.text} onChange={(event) => onChange({ ...draft, features: draft.features!.map((item, itemIndex) => itemIndex === index ? { ...item, text: event.target.value } : item) })} /></label>
                  <button type="button" onClick={() => onChange({ ...draft, features: draft.features!.filter((_, itemIndex) => itemIndex !== index) })}>Удалить пункт</button>
                </div>
              ) : null}
            </div>
          ))}
          <button type="button" onClick={() => {
            const id = `feature-${crypto.randomUUID()}`;
            setOpenPointId(id);
            onChange({ ...draft, features: [...(draft.features ?? []), { id, title: "", text: "" }] });
          }}>Добавить пункт</button>
        </section>
        <section className={styles.section}>
          <h2>Подтверждение</h2>
          {draft.proof ? (
            <fieldset className={styles.row}>
              <label>Заголовок<input value={draft.proof.title} onChange={(event) => onChange({ ...draft, proof: { ...draft.proof!, title: event.target.value } })} /></label>
              <label>Текст<textarea value={draft.proof.text} onChange={(event) => onChange({ ...draft, proof: { ...draft.proof!, text: event.target.value } })} /></label>
              <PlacementFields label="Изображение подтверждения" frame={PAGE_IMAGE_FRAMES.proof} value={draft.proof.image} onChange={(image) => onChange({ ...draft, proof: { ...draft.proof!, image: image ?? null } })} />
              <button type="button" onClick={() => onChange({ ...draft, proof: null })}>Убрать подтверждение</button>
            </fieldset>
          ) : <button type="button" onClick={() => onChange({ ...draft, proof: { title: "", text: "", image: null } })}>Добавить подтверждение</button>}
        </section>
        <section className={styles.section}>
          <h2>Разделы</h2>
          <p className={styles.hint}>{PARAGRAPH_HINT}</p>
          {(draft.sections ?? []).map((section, index) => (
            <div className={styles.editorialRow} key={section.id}>
              <button type="button" className={styles.editorialSummary} aria-expanded={openSectionId === section.id} onClick={() => setOpenSectionId(openSectionId === section.id ? null : section.id)}>
                {section.heading.trim() || "Без заголовка"}
              </button>
              <button type="button" aria-label={`Поднять раздел ${index + 1}`} title="Поднять раздел" disabled={index === 0} onClick={() => onChange({ ...draft, sections: moveItem(draft.sections ?? [], index, -1) })}><Icon name="up" size={18} /></button>
              <button type="button" aria-label={`Опустить раздел ${index + 1}`} title="Опустить раздел" disabled={index === (draft.sections ?? []).length - 1} onClick={() => onChange({ ...draft, sections: moveItem(draft.sections ?? [], index, 1) })}><Icon name="down" size={18} /></button>
              {openSectionId === section.id ? (
                <div className={styles.editorialBody}>
                  <label>Заголовок раздела<input value={section.heading} onChange={(event) => onChange({ ...draft, sections: draft.sections!.map((item, itemIndex) => itemIndex === index ? { ...item, heading: event.target.value } : item) })} /></label>
                  <label>Текст раздела<textarea value={section.body} onChange={(event) => onChange({ ...draft, sections: draft.sections!.map((item, itemIndex) => itemIndex === index ? { ...item, body: event.target.value } : item) })} /></label>
                  <button type="button" onClick={() => onChange({ ...draft, sections: draft.sections!.filter((_, itemIndex) => itemIndex !== index) })}>Удалить раздел</button>
                </div>
              ) : null}
            </div>
          ))}
          <button type="button" onClick={() => {
            const id = `section-${crypto.randomUUID()}`;
            setOpenSectionId(id);
            onChange({ ...draft, sections: [...(draft.sections ?? []), { id, heading: "", body: "" }] });
          }}>Добавить раздел</button>
        </section>
        {isLegalPage(draft.id) ? (
          <DocumentFields value={draft.documents} onChange={(documents) => onChange({ ...draft, documents })} />
        ) : null}
        {(PAGE_FORM_KEYS as readonly string[]).includes(draft.id) ? null : <section className={styles.section}>
          <h2>Кнопки</h2>
          {draft.cta ? (
            <fieldset className={styles.row}>
              <CtaFields label="Основная кнопка" value={draft.cta} onChange={(cta) => onChange({ ...draft, cta: { ...draft.cta!, ...cta } })} />
              <label>Текст второй кнопки<input value={draft.cta.secondaryLabel ?? ""} onChange={(event) => onChange({ ...draft, cta: { ...draft.cta!, secondaryLabel: event.target.value } })} /></label>
              <label>Ссылка второй кнопки<input value={draft.cta.secondaryHref ?? ""} onChange={(event) => onChange({ ...draft, cta: { ...draft.cta!, secondaryHref: event.target.value } })} /></label>
              <button type="button" onClick={() => onChange({ ...draft, cta: null })}>Убрать кнопки</button>
            </fieldset>
          ) : <button type="button" onClick={() => onChange({ ...draft, cta: { label: "", href: "" } })}>Добавить кнопки</button>}
        </section>}
      </> : null}
    </>
  );
}

function HomeFields({
  draft,
  onChange,
}: {
  draft: HomePageDraft;
  onChange: (next: HomePageDraft) => void;
}) {
  return (
    <>
      <SectionFields
        title="Hero"
        value={draft.hero}
        onChange={(hero) => onChange({ ...draft, hero: { ...draft.hero, ...hero } })}
      />
      <PlacementFields
        label="Фон hero"
        frame={PAGE_IMAGE_FRAMES.homeHero}
        value={draft.hero.image}
        onChange={(image) => onChange({ ...draft, hero: { ...draft.hero, image: image ?? null } })}
      />
      <VideoPlacementFields label="Видео для hero" frame={PAGE_IMAGE_FRAMES.homeHero} value={draft.hero.video} onChange={(video) => onChange({ ...draft, hero: { ...draft.hero, video } })} />
      <CtaFields
        label="Основная кнопка"
        value={draft.hero.primaryCta}
        onChange={(primaryCta) => onChange({ ...draft, hero: { ...draft.hero, primaryCta } })}
      />
      <CtaFields
        label="Вторая кнопка"
        value={draft.hero.secondaryCta}
        onChange={(secondaryCta) => onChange({ ...draft, hero: { ...draft.hero, secondaryCta } })}
      />
      <label>
        Метрика — подпись
        <input
          value={draft.hero.metricLabel}
          onChange={(event) => onChange({ ...draft, hero: { ...draft.hero, metricLabel: event.target.value } })}
        />
      </label>
      <label>
        Метрика — текст
        <input
          value={draft.hero.metricText}
          onChange={(event) => onChange({ ...draft, hero: { ...draft.hero, metricText: event.target.value } })}
        />
      </label>
      <SectionFields
        title="Направления"
        value={draft.directions}
        onChange={(directions) => onChange({ ...draft, directions })}
      />
      <SectionFields
        title="Экспертиза"
        value={draft.expertise}
        onChange={(expertise) => onChange({ ...draft, expertise: { ...draft.expertise, ...expertise } })}
      />
      <PlacementFields
        label="Изображение экспертизы"
        frame={PAGE_IMAGE_FRAMES.expertise}
        value={draft.expertise.image}
        onChange={(image) => onChange({ ...draft, expertise: { ...draft.expertise, image: image ?? null } })}
      />
      <VideoPlacementFields label="Видео баннера TIRE IQ" frame={PAGE_IMAGE_FRAMES.expertise} value={draft.expertise.video} onChange={(video) => onChange({ ...draft, expertise: { ...draft.expertise, video } })} />
      <CtaFields
        label="Кнопка экспертизы"
        value={draft.expertise.cta}
        onChange={(cta) => onChange({ ...draft, expertise: { ...draft.expertise, cta } })}
      />
      <SectionFields
        title="Брендинг"
        value={draft.branding}
        onChange={(branding) => onChange({ ...draft, branding: { ...draft.branding, ...branding } })}
      />
      <CtaFields
        label="Кнопка брендирования"
        value={draft.branding.cta}
        onChange={(cta) => onChange({ ...draft, branding: { ...draft.branding, cta } })}
      />
      <label>
        Подпись сравнения до
        <input value={draft.branding.beforeCaption} onChange={(event) => onChange({ ...draft, branding: { ...draft.branding, beforeCaption: event.target.value } })} />
      </label>
      <label>
        Подпись сравнения после
        <input value={draft.branding.afterCaption} onChange={(event) => onChange({ ...draft, branding: { ...draft.branding, afterCaption: event.target.value } })} />
      </label>
      <PlacementFields
        label="Фото до брендирования"
        frame={PAGE_IMAGE_FRAMES.branding}
        value={draft.branding.beforeImage}
        onChange={(beforeImage) => onChange({ ...draft, branding: { ...draft.branding, beforeImage: beforeImage ?? null } })}
      />
      <PlacementFields
        label="Фото после брендирования"
        frame={PAGE_IMAGE_FRAMES.branding}
        value={draft.branding.afterImage}
        onChange={(afterImage) => onChange({ ...draft, branding: { ...draft.branding, afterImage: afterImage ?? null } })}
      />
      <VideoPlacementFields label="Видео баннера BRANDING" helperText="Если выбрать видео, оно заменит сравнение фото «до / после» на сайте. Фото сохранятся в черновике." frame={PAGE_IMAGE_FRAMES.branding} value={draft.branding.video} onChange={(video) => onChange({ ...draft, branding: { ...draft.branding, video } })} />
      <SectionFields
        title="Кампания магазина"
        value={draft.shopCampaign}
        onChange={(shopCampaign) => onChange({ ...draft, shopCampaign: { ...draft.shopCampaign, ...shopCampaign } })}
        includeLead={false}
      />
      <PlacementFields
        label="Картинка кампании"
        frame={PAGE_IMAGE_FRAMES.shopCampaign}
        value={draft.shopCampaign.image}
        onChange={(image) => onChange({ ...draft, shopCampaign: { ...draft.shopCampaign, image: image ?? null } })}
      />
      <VideoPlacementFields label="Видео баннера BIZON SHOP" frame={PAGE_IMAGE_FRAMES.shopCampaign} value={draft.shopCampaign.video} onChange={(video) => onChange({ ...draft, shopCampaign: { ...draft.shopCampaign, video } })} />
      {(draft.shopCampaign.frames ?? []).map((frame, index) => (
        <div key={`${frame.assetId}-${index}`}>
          <PlacementFields
            label={`Кадр ${index + 1}`}
            frame={PAGE_IMAGE_FRAMES.shopCampaign}
            value={frame}
            onChange={(image) => {
              const frames = (draft.shopCampaign.frames ?? []).slice();
              if (!image) frames.splice(index, 1);
              else frames[index] = image;
              onChange({ ...draft, shopCampaign: { ...draft.shopCampaign, frames } });
            }}
          />
          <button
            type="button"
            onClick={() => onChange({
              ...draft,
              shopCampaign: {
                ...draft.shopCampaign,
                frames: (draft.shopCampaign.frames ?? []).filter((_, frameIndex) => frameIndex !== index),
              },
            })}
          >
            Убрать кадр
          </button>
        </div>
      ))}
      <PlacementFields
        label="Следующий кадр"
        frame={PAGE_IMAGE_FRAMES.shopCampaign}
        value={null}
        onChange={(image) => {
          if (!image) return;
          onChange({
            ...draft,
            shopCampaign: { ...draft.shopCampaign, frames: [...(draft.shopCampaign.frames ?? []), image] },
          });
        }}
      />
      <CtaFields
        label="Кнопка кампании"
        value={draft.shopCampaign.cta}
        onChange={(cta) => onChange({ ...draft, shopCampaign: { ...draft.shopCampaign, cta } })}
      />
      <ShopHomeCampaignCarouselEditor />
    </>
  );
}

function ShopHomeFields({
  draft,
  onChange,
}: {
  draft: ShopHomePageDraft;
  onChange: (next: ShopHomePageDraft) => void;
}) {
  return (
    <>

      <SectionFields
        title="Hero"
        value={draft.hero}
        onChange={(hero) => onChange({ ...draft, hero: { ...draft.hero, ...hero } })}
      />
      <PlacementFields
        label="Картинка hero"
        frame={PAGE_IMAGE_FRAMES.shopHero}
        value={draft.hero.image}
        onChange={(image) => onChange({ ...draft, hero: { ...draft.hero, image: image ?? null } })}
      />
      <VideoPlacementFields label="Видео hero BIZON Shop" frame={PAGE_IMAGE_FRAMES.shopHero} value={draft.hero.video} onChange={(video) => onChange({ ...draft, hero: { ...draft.hero, video } })} />
      <CtaFields
        label="Кнопка hero"
        value={draft.hero.cta}
        onChange={(cta) => onChange({ ...draft, hero: { ...draft.hero, cta } })}
      />
      <SectionFields
        title="Ввод дисков"
        includeLead={false}
        value={draft.wheelsIntro}
        onChange={(wheelsIntro) => onChange({ ...draft, wheelsIntro: { ...draft.wheelsIntro, ...wheelsIntro } })}
      />
      <label>
        Kicker
        <input
          value={draft.wheelsIntro.kicker}
          onChange={(event) =>
            onChange({ ...draft, wheelsIntro: { ...draft.wheelsIntro, kicker: event.target.value } })
          }
        />
      </label>

      <section className={styles.section}>
        <h2>Шаги заказа</h2>
        {draft.orderSteps.map((step, index) => (
          <div key={step.id} className={styles.row}>
            <label>
              Заголовок
              <input
                value={step.title}
                onChange={(event) => {
                  const orderSteps = draft.orderSteps.slice();
                  orderSteps[index] = { ...step, title: event.target.value };
                  onChange({ ...draft, orderSteps });
                }}
              />
            </label>
            <label>
              Описание
              <textarea
                value={step.description}
                onChange={(event) => {
                  const orderSteps = draft.orderSteps.slice();
                  orderSteps[index] = { ...step, description: event.target.value };
                  onChange({ ...draft, orderSteps });
                }}
              />
            </label>
            <button
              type="button"
              onClick={() =>
                onChange({ ...draft, orderSteps: draft.orderSteps.filter((row) => row.id !== step.id) })
              }
            >
              Убрать
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            onChange({
              ...draft,
              orderSteps: [...draft.orderSteps, { id: crypto.randomUUID(), title: "", description: "" }],
            })
          }
        >
          Добавить шаг
        </button>
      </section>

      <SectionFields
        title="Техника"
        value={draft.vehicles}
        onChange={(vehicles) => onChange({ ...draft, vehicles: { ...draft.vehicles, ...vehicles } })}
      />
      <CtaFields
        label="Кнопка техники"
        value={draft.vehicles.cta}
        onChange={(cta) => onChange({ ...draft, vehicles: { ...draft.vehicles, cta } })}
      />
      <section className={styles.section}>
        <h2>Слайды техники</h2>
        {draft.vehicles.slides.map((slide, index) => (
          <div key={slide.id} className={styles.row}>
            <label>
              Заголовок
              <input
                value={slide.title}
                onChange={(event) => {
                  const slides = draft.vehicles.slides.slice();
                  slides[index] = { ...slide, title: event.target.value };
                  onChange({ ...draft, vehicles: { ...draft.vehicles, slides } });
                }}
              />
            </label>
            <label>
              Alt
              <input
                value={slide.alt}
                onChange={(event) => {
                  const slides = draft.vehicles.slides.slice();
                  slides[index] = { ...slide, alt: event.target.value };
                  onChange({ ...draft, vehicles: { ...draft.vehicles, slides } });
                }}
              />
            </label>
            <PlacementFields
              label="Картинка"
              frame={PAGE_IMAGE_FRAMES.vehicle}
              value={slide.image}
              onChange={(image) => {
                const slides = draft.vehicles.slides.slice();
                slides[index] = { ...slide, image: image ?? null };
                onChange({ ...draft, vehicles: { ...draft.vehicles, slides } });
              }}
            />
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...draft,
                  vehicles: {
                    ...draft.vehicles,
                    slides: draft.vehicles.slides.filter((row) => row.id !== slide.id),
                  },
                })
              }
            >
              Убрать
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            onChange({
              ...draft,
              vehicles: {
                ...draft.vehicles,
                slides: [...draft.vehicles.slides, { id: crypto.randomUUID(), title: "", alt: "" }],
              },
            })
          }
        >
          Добавить слайд техники
        </button>
      </section>
    </>
  );
}

type LegalDraft = { legalSummary: string; requisites: SiteProfileDraft["requisites"] };

function legalDraftOf(profile: SiteProfileDraft | undefined): LegalDraft {
  return { legalSummary: profile?.legalSummary ?? "", requisites: profile?.requisites ?? [] };
}

function LegalRequisitesFields({
  value,
  onChange,
}: {
  value: LegalDraft;
  onChange: (next: LegalDraft) => void;
}) {
  const patchRequisite = (index: number, patch: Partial<SiteProfileDraft["requisites"][number]>) => {
    onChange({
      ...value,
      requisites: value.requisites.map((requisite, requisiteIndex) => (requisiteIndex === index ? { ...requisite, ...patch } : requisite)),
    });
  };
  return (
    <section className={styles.section}>
      <h2>Юридические реквизиты</h2>
      <p className="subheading">
        Показываются на странице политики конфиденциальности. Краткое описание стоит над списком реквизитов.
      </p>
      <label className={styles.fullWidth}>
        Краткое описание реквизитов
        <textarea value={value.legalSummary} onChange={(event) => onChange({ ...value, legalSummary: event.target.value })} />
      </label>
      {value.requisites.map((requisite, index) => (
        <fieldset className={styles.row} key={requisite.id}>
          <legend>{requisite.label || "Новый реквизит"}</legend>
          <label>
            Подпись
            <input value={requisite.label} onChange={(event) => patchRequisite(index, { label: event.target.value })} />
          </label>
          <label>
            Значение
            <textarea value={requisite.value} onChange={(event) => patchRequisite(index, { value: event.target.value })} />
          </label>
          <button
            type="button"
            onClick={() => onChange({ ...value, requisites: value.requisites.filter((_, requisiteIndex) => requisiteIndex !== index) })}
          >
            Удалить реквизит
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        onClick={() => onChange({
          ...value,
          requisites: [...value.requisites, { id: `requisite-${crypto.randomUUID()}`, label: "", value: "" }],
        })}
      >
        Добавить реквизит
      </button>
    </section>
  );
}

export function PageEditor({ pageKey }: { pageKey: PageKey }) {
  const session = useAdminSession();
  const [record, setRecord] = useState<EntityRecord<PageDraft> | null>(null);
  const [legal, setLegal] = useState<LegalDraft | null>(null);
  const [savedLegal, setSavedLegal] = useState("");
  const [role, setRole] = useAdminRole();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const resetDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const client = browserAdminClient();
    void Promise.all([
      client.getSession(),
      client.getPage(pageKey),
      pageKey === "privacy-policy" ? client.getPage("contact") : Promise.resolve(null),
    ]).then(([session, page, contact]) => {
      setRole(session.role);
      setRecord(page);
      if (pageKey !== "privacy-policy") {
        setLegal(null);
        setSavedLegal("");
        return;
      }
      const profile = contact?.draft.id === "contact" ? contact.draft.siteProfile : undefined;
      const next = legalDraftOf(profile);
      setLegal(next);
      setSavedLegal(JSON.stringify(next));
    });
  }, [pageKey, setRole]);

  if (session == null || record == null) return <main><AdminLoading /></main>;
  if (!canEditorPerform(session, "edit_site_pages")) return <SectionAccessNotice title="Страницы" icon="pages" />;
  const draft = record.draft;
  const legalDirty = legal != null && JSON.stringify(legal) !== savedLegal;
  const dirty = JSON.stringify(draft) !== JSON.stringify(record.savedDraft) || legalDirty;
  const saveBlockReason = editorialSaveBlockReason(draft.id, {
    features: "features" in draft ? draft.features : undefined,
    sections: "sections" in draft ? draft.sections : undefined,
  });

  function setDraft(next: PageDraft) {
    setRecord({ ...record!, draft: next });
  }

  async function onSave() {
    const payload = draft.id === "home" || draft.id === "shop-home" || !isTextCanvasPage(draft.id)
      ? draft
      : dropClearedCanvasBlocks(draft);
    const reason = editorialSaveBlockReason(payload.id, {
      features: "features" in payload ? payload.features : undefined,
      sections: "sections" in payload ? payload.sections : undefined,
    });
    if (reason) {
      if (payload !== draft) setDraft(payload);
      setMessage(reason);
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      if (legalDirty && legal) {
        await browserAdminClient().saveSiteProfileSlice({ legalSummary: legal.legalSummary, requisites: legal.requisites });
      }
      setRecord(await browserAdminClient().savePage(pageKey, payload));
      if (legal) setSavedLegal(JSON.stringify(legal));
      setMessage(DOCUMENT_STATUS.saved);
    } catch (error) {
      setMessage(actionErrorText(error, "Не удалось сохранить"));
    } finally {
      setSaving(false);
    }
  }

  async function onPublish() {
    setPublishing(true);
    setMessage("");
    try {
      setRecord(await browserAdminClient().publishPage(pageKey));
      setMessage(DOCUMENT_STATUS.published);
    } catch (error) {
      setMessage(actionErrorText(error, "Не удалось опубликовать"));
    } finally {
      setPublishing(false);
    }
  }

  async function onReset() {
    resetDialogRef.current?.close();
    try {
      setRecord(await browserAdminClient().resetPage(pageKey));
      setMessage(DOCUMENT_STATUS.saved);
    } catch (error) {
      setMessage(actionErrorText(error, "Не удалось сбросить страницу"));
    }
  }

  const searchFields = isTextCanvasPage(draft.id) ? null : (
    <section className={styles.section}>
      <h2>Для поиска</h2>
      <label>
        Заголовок страницы в поиске
        <input value={draft.seoTitle} onChange={(event) => setDraft({ ...draft, seoTitle: event.target.value })} />
      </label>
      <label>
        Описание страницы в поиске
        <textarea value={draft.seoDescription} onChange={(event) => setDraft({ ...draft, seoDescription: event.target.value })} />
      </label>
    </section>
  );

  return (
    <main className="document" data-unsaved={dirty ? "true" : undefined}>
      <Link className="backLink" href="/pages">← Назад к страницам</Link>
      <h1>{PAGE_LABELS[pageKey]}</h1>
      {draft.id === "home" || draft.id === "shop-home" ? <BlockNav /> : null}
      {draft.id === "home" ? (
        <HomeFields draft={draft} onChange={setDraft} />
      ) : draft.id === "shop-home" ? (
        <ShopHomeFields draft={draft} onChange={setDraft} />
      ) : isTextCanvasPage(draft.id) ? (
        <>
          <TextPageCanvas
            draft={draft}
            onChange={setDraft}
            canPublish={session.role === "admin"}
            publishing={publishing}
            dirty={dirty}
            onPublish={() => void onPublish()}
          />
          {isLegalPage(draft.id) ? (
            <DocumentFields value={draft.documents} onChange={(documents) => setDraft({ ...draft, documents })} />
          ) : null}
        </>
      ) : (
        <StubFields draft={draft} onChange={setDraft} />
      )}
      {searchFields}

      {draft.id === "privacy-policy" && legal ? (
        <LegalRequisitesFields value={legal} onChange={setLegal} />
      ) : null}

      <DocumentReviewFooter
        entityType="page"
        entityId={pageKey}
        dirty={dirty}
        saving={saving}
        saveDisabled={saveBlockReason != null}
        message={message}
        blockers={saveBlockReason ? [{ text: saveBlockReason }] : []}
        lastSavedBy={record.lastSavedBy}
        lastPublishedBy={record.lastPublishedBy}
        onSave={onSave}
        adminActions={
          <>
            {isTextCanvasPage(draft.id) ? null : (
              <button type="button" disabled={dirty || publishing} onClick={() => void onPublish()}>
                {publishing ? "Публикуем…" : "Опубликовать"}
              </button>
            )}
            <button type="button" onClick={() => resetDialogRef.current?.showModal()}>
              Сбросить опубликованный текст
            </button>
            <dialog ref={resetDialogRef}>
              <p>Сбросить опубликованный текст? На сайте снова будет текст из кода.</p>
              <div className={styles.actions}>
                <button type="button" onClick={() => void onReset()}>
                  Сбросить
                </button>
                <button type="button" onClick={() => resetDialogRef.current?.close()}>
                  Отмена
                </button>
              </div>
            </dialog>
          </>
        }
      />
    </main>
  );
}
