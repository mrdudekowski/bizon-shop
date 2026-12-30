import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { messengerMark } from "@/components/brand/messengerMark";
import { ROUTES } from "@/constants/navigation";
import { SiteArrow } from "@/components/SiteArrow/SiteArrow";
import {
  PLACEHOLDER_SITE_PROFILE,
  contactHref,
  visibleChannels,
  type SiteProfile,
} from "@/lib/content/siteProfile";

import styles from "./Footer.module.css";

type FooterSurface = "main" | "shop";

type FooterLink = {
  href: string;
  label: string;
  accent?: boolean;
};

type FooterSection = {
  label: string;
  links: FooterLink[];
};

type FooterConfig = {
  description: string;
  sections: FooterSection[];
  copyright: string;
  note: string;
};

const SHOP_WHEELS_LINK: FooterLink = {
  href: "/shop/wheels/forged",
  label: "Выбрать диски BIZON",
  accent: true,
};

const CHANNEL_HOSTS: Record<string, readonly string[]> = {
  telegram: ["t.me", "telegram.me"],
  whatsapp: ["wa.me", "whatsapp.com"],
  max: ["max.ru"],
  vk: ["vk.com"],
  instagram: ["instagram.com"],
};

function hasExpectedChannelHost(channel: { id: string; href: string }): boolean {
  const allowedHosts = CHANNEL_HOSTS[channel.id];
  if (!allowedHosts) return true;
  try {
    const url = new URL(channel.href);
    return url.protocol === "https:" && allowedHosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

const FOOTER_CONFIG: Record<FooterSurface, FooterConfig> = {
  main: {
    description: "",
    sections: [
      {
        label: "Компания",
        links: [
          { href: ROUTES.about, label: "История бренда" },
          { href: ROUTES.tireIq, label: "Tire IQ" },
          { href: ROUTES.supplier, label: "Стать поставщиком" },
          { href: ROUTES.contact, label: "Стать инвестором" },
        ],
      },
      {
        label: "Сервисы",
        links: [
          { href: ROUTES.models, label: "Каталог моделей", accent: true },
          { href: ROUTES.homologation, label: "Омологация" },
          { href: ROUTES.shop, label: "BIZON SHOP" },
        ],
      },
    ],
    copyright: "BIZON Tires",
    note: "",
  },
  shop: {
    description: "Кованые диски под заказ и lifestyle-товары BIZON.",
    sections: [
      {
        label: "Каталог",
        links: [
          SHOP_WHEELS_LINK,
          { href: "/shop/categories", label: "Все категории" },
        ],
      },
      {
        label: "Помощь",
        links: [
          { href: ROUTES.shopCart, label: "Корзина" },
          { href: ROUTES.shopDelivery, label: "Доставка" },
          { href: ROUTES.shopPayment, label: "Оплата" },
          { href: ROUTES.shopSupplier, label: "Стать поставщиком" },
          { href: "/", label: "BIZON Tires" },
        ],
      },
    ],
    copyright: "BIZON Shop",
    note: "Изготовление и наличие подтверждает специалист",
  },
};

export function SiteFooter({
  surface,
  catalogLinks,
  siteProfile,
  backToTop,
}: {
  surface: FooterSurface;
  catalogLinks?: FooterLink[];
  siteProfile?: SiteProfile | null;
  backToTop?: ReactNode;
}) {
  const config = FOOTER_CONFIG[surface];
  const sections =
    surface === "shop" && catalogLinks?.length
      ? config.sections.map((section) =>
          section.label === "Каталог"
            ? {
                ...section,
                links: [
                  SHOP_WHEELS_LINK,
                  ...catalogLinks.filter((link) => link.href !== "/shop/categories" && link.href !== SHOP_WHEELS_LINK.href),
                  { href: "/shop/categories", label: "Все категории" },
                ],
              }
            : section,
        )
      : config.sections;
  const year = new Date().getFullYear();
  const profile = siteProfile ?? PLACEHOLDER_SITE_PROFILE;
  const channels = visibleChannels(profile.channels).filter(hasExpectedChannelHost);
  const contactRows = [
    { label: "Телефон", value: profile.phone.trim() || PLACEHOLDER_SITE_PROFILE.phone, href: contactHref("phone", profile.phone) },
    { label: "Email", value: profile.email.trim() || PLACEHOLDER_SITE_PROFILE.email, href: contactHref("email", profile.email) },
    { label: "Адрес", value: profile.address.trim() || PLACEHOLDER_SITE_PROFILE.address, href: null },
  ];
  const visibleContactRows = surface === "main"
    ? contactRows.filter((row) => row.label === "Email")
    : contactRows;

  return (
    <footer className={styles.footer} data-site-footer={surface}>
      {backToTop ? <div className={styles.backToTopSlot}>{backToTop}</div> : null}
      <div className={styles.inner}>
        <div className={styles.brand}>
          {surface === "shop" ? (
            <strong className={styles.wordmark} translate="no">
              <span className={styles.wordmarkBizon}>BIZON</span>{" "}
              <span className={styles.wordmarkShop}>SHOP</span>
            </strong>
          ) : (
            <Link className={styles.wordmarkLink} href={ROUTES.home} aria-label="BIZON — на главную">
              <Image src="/brand/bizon-wordmark-white.svg" alt="BIZON" width={752} height={172} unoptimized />
            </Link>
          )}
          {config.description ? <p>{config.description}</p> : null}
        </div>

        {sections.map((section) => (
          <div className={styles.footerSection} key={section.label}>
            <nav className={styles.nav} aria-label={section.label}>
              {surface === "shop" ? <p>{section.label}</p> : null}
              {section.links.map((link) => (
                <Link className={link.accent ? styles.accent : undefined} href={link.href} key={link.href}>
                  {link.label}
                  {link.href === "/" && surface === "shop" ? <SiteArrow direction="ne" /> : null}
                </Link>
              ))}
            </nav>
          </div>
        ))}

        <div className={styles.contact}>
          {surface === "shop" ? <>
            <p>Контакты</p>
            <Link href={ROUTES.contact}>Связаться</Link>
          </> : null}
          {visibleContactRows.map((row) => (
            <div className={styles.contactRow} key={row.label}>
              <span className={styles.contactLabel}>{row.label}</span>
              {row.href ? <a href={row.href}>{row.value}</a> : <span>{row.value}</span>}
            </div>
          ))}
          {channels.length > 0 ? (
            <div className={styles.messengers} aria-label="Мессенджеры и соцсети">
              {channels.map((channel) => {
                const icon = messengerMark(channel.id);
                return (
                  <a
                    key={channel.id}
                    href={channel.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={icon ? styles.messengerLink : styles.messengerTextLink}
                    aria-label={icon ? channel.label : undefined}
                    title={channel.label}
                  >
                    {icon ?? channel.label}
                  </a>
                );
              })}
            </div>
          ) : surface === "shop" ? <span>{profile.channelsNote}</span> : null}
        </div>

        <div className={styles.legal}>
          <nav aria-label="Юридическая информация">
            {surface === "shop" ? <Link href={ROUTES.shopWarranty}>Гарантия и возврат</Link> : null}
            <Link href={ROUTES.privacyPolicy}>Политика конфиденциальности</Link>
          </nav>
          <span>© {year} {config.copyright}</span>
          {surface === "main" ? (
            <span>
              Сделано студией{" "}
              <a className={styles.sila} href="https://t.me/mrdudekowski" target="_blank" rel="noopener noreferrer">SILA</a>
            </span>
          ) : (
            <span>{config.note}</span>
          )}
        </div>
      </div>
    </footer>
  );
}
