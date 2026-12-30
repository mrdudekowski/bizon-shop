"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";

import { browserAdminClient } from "@/admin/client/localStore";
import { AdminClientError } from "@/admin/client/errors";
import type { AdminSession } from "@/admin/domain/types";
import { canEditorPerform } from "@/admin/domain/editorPermissions";
import { Icon, type IconName } from "@/admin/ui/Icon";
import { isMoreCurrent, isNavCurrent, profileInitials, splitNav } from "./mobileNav";

import styles from "./AdminShell.module.css";
import { LoginScreen } from "@/admin/auth/LoginScreen";

const CATALOG_NAV = [
  { href: "/", label: "Шины", icon: "tires" },
  { href: "/wheels", label: "Диски", icon: "wheels" },
  { href: "/shop", label: "Shop", icon: "shop" },
] as const satisfies readonly { href: string; label: string; icon: IconName }[];

const CONTENT_NAV = [
  { href: "/pages", label: "Страницы", icon: "pages" },
  { href: "/materials/", label: "Материалы", icon: "materials" },
] as const satisfies readonly { href: string; label: string; icon: IconName }[];

function roleLabel(role: AdminSession["role"]): string {
  if (role === "admin") return "Администратор";
  if (role === "editor") return "Контент-менеджер";
  if (role === "sales_manager") return "Менеджер продаж";
  return "Наблюдатель";
}

// One request per screen module so the first development open is already warm.
const ADMIN_SCREEN_ROUTES = [
  "/",
  "/tires/directions",
  "/tires/directions/editor?id=dir-long-haul",
  "/tires/editor?id=1",
  "/wheels",
  "/wheels/types/editor?id=1",
  "/wheels/editor?id=1",
  "/shop",
  "/shop/category-editor?id=1",
  "/shop/product-editor?id=1",
  "/pages",
  "/pages/editor?key=about",
  "/materials/",
  "/materials/editor/?id=1",
  "/seo",
  "/media",
  "/publications",
  "/publications/editor?id=1",
  "/users",
] as const;

const SITE_DEPLOY_STORAGE_KEY = "bizon-site-deploy-id";
const SITE_DEPLOY_FAILURE_STATUSES = new Set(["failure", "access_error", "stopped"]);
const CONTENT_REVISION_PATTERN = /^sha256:[a-f0-9]{64}$/;

function parsePendingDeploy(raw: string | null): { deploymentId: string; expectedRevision: string | null } | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (value != null && typeof value === "object") {
      const record = value as { deploymentId?: unknown; expectedRevision?: unknown };
      if (typeof record.deploymentId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(record.deploymentId)) {
        return {
          deploymentId: record.deploymentId,
          expectedRevision: typeof record.expectedRevision === "string" && CONTENT_REVISION_PATTERN.test(record.expectedRevision)
            ? record.expectedRevision
            : null,
        };
      }
    }
    if (/^[a-zA-Z0-9_-]{1,128}$/.test(raw)) return { deploymentId: raw, expectedRevision: null };
  } catch {
    if (/^[a-zA-Z0-9_-]{1,128}$/.test(raw)) return { deploymentId: raw, expectedRevision: null };
  }
  return null;
}

function siteDeployProgressMessage(status: string): string {
  if (status === "building_code") return "Timeweb собирает публичный сайт…";
  if (status === "running_container") return "Timeweb запускает новую версию сайта…";
  return "Timeweb выполняет пересборку публичного сайта…";
}

function warmAdminScreens(currentPath: string): () => void {
  if (process.env.NODE_ENV === "production") return () => {};
  let cancelled = false;
  const timer = window.setTimeout(() => {
    void (async () => {
      for (const href of ADMIN_SCREEN_ROUTES) {
        if (cancelled || href === currentPath) continue;
        try {
          await fetch(href);
        } catch {
          // The screen still opens from the menu if this warmup does not finish.
        }
      }
    })();
  }, 400);
  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
}

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [refreshNeeded, setRefreshNeeded] = useState(false);
  const [session, setSession] = useState<AdminSession | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [siteDeployMessage, setSiteDeployMessage] = useState<string | null>(null);
  const [publishToastPhase, setPublishToastPhase] = useState<"in" | "out" | null>(null);
  const [siteDeployRetryAvailable, setSiteDeployRetryAvailable] = useState(false);
  const [siteDeployRetrying, setSiteDeployRetrying] = useState(false);
  const [siteDeployId, setSiteDeployId] = useState<string | null>(null);
  const [siteDeployExpectedRevision, setSiteDeployExpectedRevision] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [newRequestCount, setNewRequestCount] = useState<number | null>(null);

  useEffect(() => {
    try {
      const pending = parsePendingDeploy(window.localStorage.getItem(SITE_DEPLOY_STORAGE_KEY));
      if (pending) {
        setSiteDeployId(pending.deploymentId);
        setSiteDeployExpectedRevision(pending.expectedRevision);
        setSiteDeployMessage("Проверяем состояние пересборки публичного сайта…");
      }
    } catch {
      // Status polling still works for the current page if browser storage is unavailable.
    }
    const client = browserAdminClient();
    void client.getSession().then((next) => {
      setSession({ ...next, capabilities: next.capabilities ?? [] });
      return client.storageNotice();
    }).then((text) => {
      if (text != null) setNotice(text);
    }).catch(() => setSession(null)).finally(() => setAuthLoaded(true));
    const stopWarmup = warmAdminScreens(window.location.pathname);
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!document.querySelector('[data-unsaved="true"]')) return;
      event.preventDefault();
      event.returnValue = "";
    };
    let publishToastTimer: number | undefined;
    let publishToastHideTimer: number | undefined;
    const showPublishToast = () => {
      setPublishToastPhase("in");
      if (publishToastTimer != null) window.clearTimeout(publishToastTimer);
      if (publishToastHideTimer != null) window.clearTimeout(publishToastHideTimer);
      publishToastTimer = window.setTimeout(() => {
        setPublishToastPhase("out");
        publishToastHideTimer = window.setTimeout(() => setPublishToastPhase(null), 320);
      }, 5_000);
    };
    const handleExpiredSession = () => {
      setSession(null);
      setSiteDeployId(null);
    };
    const handleSiteDeployStatus = (event: Event) => {
      const detail = (event as CustomEvent<{ status?: string; deploymentId?: string | null; expectedRevision?: string | null }>).detail;
      const status = detail?.status;
      if (status === "started") {
        const deploymentId = detail?.deploymentId;
        const expectedRevision = detail?.expectedRevision;
        if (deploymentId && /^[a-zA-Z0-9_-]{1,128}$/.test(deploymentId)) {
          const pending = {
            deploymentId,
            expectedRevision: expectedRevision && CONTENT_REVISION_PATTERN.test(expectedRevision) ? expectedRevision : null,
          };
          try {
            window.localStorage.setItem(SITE_DEPLOY_STORAGE_KEY, JSON.stringify(pending));
          } catch {
            // The current page can still poll even if status cannot survive a reload.
          }
          setSiteDeployId(deploymentId);
          setSiteDeployExpectedRevision(pending.expectedRevision);
          setSiteDeployMessage(pending.expectedRevision
            ? "Публикация сохранена. Пересборка публичного сайта запущена."
            : "Пересборка запущена, но редакцию контента проверить пока нельзя.");
        } else {
          setSiteDeployMessage("Публикация сохранена. Пересборка запущена, но её статус пока недоступен.");
        }
        setSiteDeployRetryAvailable(false);
      } else if (status === "failed") {
        setSiteDeployId(null);
        setSiteDeployExpectedRevision(null);
        try { window.localStorage.removeItem(SITE_DEPLOY_STORAGE_KEY); } catch {}
        setSiteDeployMessage("Публикация сохранена, но пересборку сайта запустить не удалось.");
        setSiteDeployRetryAvailable(true);
      } else if (status === "not_configured") {
        setSiteDeployId(null);
        setSiteDeployExpectedRevision(null);
        try { window.localStorage.removeItem(SITE_DEPLOY_STORAGE_KEY); } catch {}
        setSiteDeployMessage(null);
        setSiteDeployRetryAvailable(false);
        showPublishToast();
      }
    };
    window.addEventListener("bizon-session-expired", handleExpiredSession);
    window.addEventListener("bizon-site-deploy-status", handleSiteDeployStatus);
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => {
      stopWarmup();
      if (publishToastTimer != null) window.clearTimeout(publishToastTimer);
      if (publishToastHideTimer != null) window.clearTimeout(publishToastHideTimer);
      window.removeEventListener("bizon-session-expired", handleExpiredSession);
      window.removeEventListener("bizon-site-deploy-status", handleSiteDeployStatus);
      window.removeEventListener("beforeunload", warnBeforeUnload);
    };
  }, []);

  useEffect(() => {
    if (!session || !canEditorPerform(session, "view_requests")) {
      setNewRequestCount(null);
      return;
    }

    let active = true;
    const refreshCount = () => {
      void browserAdminClient().countNewRequests()
        .then((count) => {
          if (active && Number.isFinite(count) && count >= 0) setNewRequestCount(count);
        })
        .catch(() => {
          // Keep the last known count if the API is temporarily unavailable.
        });
    };
    const handleRequestsChanged = () => refreshCount();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") refreshCount();
    };

    refreshCount();
    const timer = window.setInterval(refreshCount, 60_000);
    window.addEventListener("bizon-requests-changed", handleRequestsChanged);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("bizon-requests-changed", handleRequestsChanged);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [session, pathname]);

  useEffect(() => {
    if (!siteDeployId) return;
    let active = true;
    let timer: number | undefined;
    let attempts = 0;

    const finish = () => {
      try { window.localStorage.removeItem(SITE_DEPLOY_STORAGE_KEY); } catch {}
      setSiteDeployId(null);
      setSiteDeployExpectedRevision(null);
    };

    const poll = async () => {
      attempts += 1;
      try {
        const result = await browserAdminClient().getSiteDeployStatus(siteDeployId, siteDeployExpectedRevision);
        if (!active) return;
        if (result.status === "found") {
          const deployStatus = result.deploy.status;
          if (deployStatus === "success") {
            if (result.contentStatus === "matches") {
              finish();
              setSiteDeployMessage("Сайт обновлён: опубликованная редакция подтверждена на публичной странице.");
              setSiteDeployRetryAvailable(false);
              return;
            }
            setSiteDeployMessage(result.contentStatus === "mismatch"
              ? "Сборка завершена, но опубликованная редакция пока не совпадает с сайтом. Проверяем повторно…"
              : "Сборка завершена, но проверить редакцию на сайте пока не удалось. Проверяем повторно…");
          } else if (SITE_DEPLOY_FAILURE_STATUSES.has(deployStatus)) {
            finish();
            setSiteDeployMessage("Timeweb не завершил пересборку сайта. Можно запустить её повторно.");
            setSiteDeployRetryAvailable(true);
            return;
          } else {
            setSiteDeployMessage(siteDeployProgressMessage(deployStatus));
          }
        } else if (result.status === "not_configured") {
          finish();
          setSiteDeployMessage("Не удалось проверить пересборку: API Timeweb не настроен.");
          setSiteDeployRetryAvailable(false);
          return;
        } else if (result.status === "not_found") {
          setSiteDeployMessage("Timeweb пока не вернул статус этой пересборки…");
        } else {
          setSiteDeployMessage("Не удалось получить статус пересборки. Повторяем проверку…");
        }
      } catch (error) {
        if (!active) return;
        // A session timeout should stop polling until an administrator signs in again.
        if (error instanceof AdminClientError && error.code === "unauthorized") {
          setSiteDeployId(null);
          setSiteDeployMessage("Войдите в CMS повторно, чтобы продолжить проверку пересборки.");
          return;
        }
        setSiteDeployMessage("Не удалось получить статус пересборки. Повторяем проверку…");
      }

      if (attempts >= 150) {
        setSiteDeployMessage("Проверка заняла больше обычного. Статус сборки сохранён; обновите страницу, чтобы продолжить.");
        return;
      }
      timer = window.setTimeout(() => void poll(), 4_000);
    };

    void poll();
    return () => {
      active = false;
      if (timer != null) window.clearTimeout(timer);
    };
  }, [siteDeployId, siteDeployExpectedRevision]);

  useEffect(() => {
    setMoreOpen(false);
    setProfileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreOpen && !profileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoreOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen, profileOpen]);

  const redirectSales = session?.role === "sales_manager" && !isNavCurrent(pathname, "/requests");
  useEffect(() => {
    if (redirectSales) router.replace("/requests/");
  }, [redirectSales, router]);

  useEffect(() => {
    setRefreshNeeded(false);
    if (!session) return;
    let active = true;
    let pending = false;
    async function refresh() {
      if (pending || document.visibilityState === "hidden" || !session) return;
      pending = true;
      try {
        const next = await browserAdminClient().getSession();
        if (!active) return;
        const changed = session.role !== next.role || session.login !== next.login ||
          [...session.capabilities].sort().join() !== [...(next.capabilities ?? [])].sort().join();
        if (!changed) { setRefreshNeeded(false); return; }
        if (document.querySelector('[data-unsaved="true"]') || document.querySelector("dialog[open]")) {
          setRefreshNeeded(true);
          return;
        }
        setSession({ ...next, capabilities: next.capabilities ?? [] });
        setMoreOpen(false);
        setProfileOpen(false);
      } catch {
        // Temporary network failures must not reset the current editor.
      } finally { pending = false; }
    }
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(timer);
    };
  }, [session]);

  async function logOut() {
    try {
      await browserAdminClient().logout();
    } finally {
      setSession(null);
      setSiteDeployId(null);
    }
  }

  async function retrySiteDeploy() {
    setSiteDeployRetrying(true);
    setSiteDeployMessage("Повторно запускаем пересборку публичного сайта…");
    setSiteDeployRetryAvailable(false);
    try {
      const result = await browserAdminClient().retrySiteDeploy();
      setSiteDeployMessage(result.message);
    } catch (error) {
      if (error instanceof AdminClientError && error.code === "site_deploy_not_configured") {
        setSiteDeployMessage("Автоматическая пересборка сайта ещё не настроена.");
        setSiteDeployRetryAvailable(false);
      } else {
        setSiteDeployMessage("Не удалось запустить пересборку сайта. Повторите попытку.");
        setSiteDeployRetryAvailable(true);
      }
    } finally {
      setSiteDeployRetrying(false);
    }
  }

  if (!authLoaded) {
    return (
      <div className={styles.authLoading} role="status" aria-label="Проверяем доступ">
        <div className={styles.newtonsCradle} aria-hidden="true">
          <div className={styles.dot} />
          <div className={styles.dot} />
          <div className={styles.dot} />
          <div className={styles.dot} />
        </div>
      </div>
    );
  }
  if (!session) return <LoginScreen onLogin={(next) => {
    setSession({ ...next, capabilities: next.capabilities ?? [] });
    try {
      const pending = parsePendingDeploy(window.localStorage.getItem(SITE_DEPLOY_STORAGE_KEY));
      if (pending) {
        setSiteDeployId(pending.deploymentId);
        setSiteDeployExpectedRevision(pending.expectedRevision);
      }
    } catch {
      // Status lookup can continue from a publication made during this session.
    }
  }} />;

  const role = session.role;
  const capabilities = session.capabilities ?? [];
  const canEditPages = canEditorPerform(session, "edit_site_pages");
  const canEditCatalog = canEditorPerform(session, "edit_catalog");
  const canViewRequests = canEditorPerform(session, "view_requests");
  const items = [
    ...(canEditCatalog ? CATALOG_NAV : []),
    ...(canEditPages ? CONTENT_NAV : []),
    ...(canEditPages || canEditCatalog ? [{ href: "/seo", label: "SEO", icon: "list" as const }] : []),
    ...(canViewRequests ? [{ href: "/requests", label: "Заявки", icon: "requests" as const }] : []),
    ...(role === "admin"
      ? [
          { href: "/media", label: "Файлы", icon: "image" as const },
          { href: "/publications", label: "Публикации", icon: "publications" as const },
          { href: "/users", label: "Пользователи", icon: "users" as const },
        ]
      : []),
  ];
  const home = role === "sales_manager" ? "/requests/" : "/";
  const canOpen = items.some(({ href }) => isNavCurrent(pathname, href))
    || (pathname.startsWith("/tires/directions") && canEditCatalog);
  const { primary, more } = splitNav(items);
  const navGroups = [
    { label: "Каталог", items: items.filter((item) => ["/", "/wheels", "/shop"].includes(item.href)) },
    { label: "Контент", items: items.filter((item) => ["/pages", "/materials/", "/seo", "/media"].includes(item.href)) },
    { label: "Работа", items: items.filter((item) => ["/requests", "/publications"].includes(item.href)) },
    { label: "Система", items: items.filter((item) => item.href === "/users") },
  ].filter((group) => group.items.length > 0);

  return (
    <div className={styles.shell}>
      <div className={`${styles.body} ${collapsed ? styles.bodyCollapsed : ""}`}>
        <nav id="admin-nav" className={`${styles.nav} ${collapsed ? styles.navCollapsed : ""}`} aria-label="Разделы">
          <div className={styles.sidebarBrand}>
            <Link href={home} aria-label="BIZON — на главную" title="BIZON — на главную">
              <Image
                src={collapsed ? "/brand/bizon-mark-light.png" : "/brand/bizon-logo-light.png"}
                alt=""
                className={styles.fullMark}
                width={collapsed ? 96 : 300}
                height={collapsed ? 96 : 69}
                priority
                unoptimized
              />
            </Link>
          </div>
          {navGroups.map((group) => <Fragment key={group.label}>
            <span className={styles.navGroupLabel}>{group.label}</span>
            {group.items.map((item) => (
            <Link key={item.href} href={item.href} title={item.label} aria-label={item.href === "/requests" && newRequestCount != null && newRequestCount > 0 ? `${item.label}, ${newRequestCount} новых` : item.label} aria-current={isNavCurrent(pathname, item.href) ? "page" : undefined}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.href === "/requests" && newRequestCount != null && newRequestCount > 0 ? <span className={styles.requestBadge} aria-hidden="true">{newRequestCount}</span> : null}
            </Link>
            ))}
          </Fragment>)}
          <div className={styles.sidebarBottom}>
            <div className={styles.roles}>
              <span className={styles.avatar}><Icon name="users" size={18} /></span>
              <span className={styles.account}><strong title={session.login}>{session.login}</strong><small>{roleLabel(role)}</small></span>
              <button className={styles.logout} type="button" onClick={() => void logOut()} aria-label="Выйти" title="Выйти">Выйти</button>
            </div>
          </div>
          <button
            className={styles.collapseButton}
            type="button"
            aria-label={collapsed ? "Развернуть меню" : "Свернуть меню"}
            aria-expanded={!collapsed}
            aria-controls="admin-nav"
            title={collapsed ? "Развернуть меню" : "Свернуть меню"}
            onClick={() => setCollapsed((value) => !value)}
          >
            <Icon name="arrow" size={18} />
            <span>{collapsed ? "Развернуть" : "Свернуть меню"}</span>
          </button>
        </nav>
        <div className={styles.content}>
          {notice ? <p className={styles.notice}>{notice}</p> : null}
          {publishToastPhase ? (
            <p className={styles.publishToast} data-phase={publishToastPhase} role="status" aria-live="polite">Черновик опубликован</p>
          ) : null}
          {siteDeployMessage ? (
            <div className={styles.siteDeployNotice} role="status" aria-live="polite">
              <p>{siteDeployMessage}</p>
              {siteDeployRetryAvailable && role === "admin" ? (
                <button className={styles.siteDeployRetry} type="button" disabled={siteDeployRetrying} onClick={() => void retrySiteDeploy()}>
                  {siteDeployRetrying ? "Запускаем…" : "Повторить пересборку"}
                </button>
              ) : null}
            </div>
          ) : null}
          {refreshNeeded && <p className={styles.notice} role="status">
            Права изменились. Завершите работу с формой и обновите страницу.
            <button type="button" onClick={() => window.location.reload()}>Обновить страницу</button>
          </p>}
          {role === "viewer" ? <main className={styles.viewer}>
            <h1>Наблюдатель</h1>
            <p>Для вашей роли пока нет доступных разделов. Обратитесь к администратору и укажите, с какими материалами вам нужно работать.</p>
            <button type="button" onClick={() => window.location.reload()}>Проверить доступ</button>
          </main> : redirectSales ? <p role="status">Открываем заявки…</p> : canOpen ?
            <Fragment key={JSON.stringify([session.login, role, capabilities])}>{children}</Fragment> :
            <main><h1>Раздел недоступен</h1><Link href={home}>К доступным разделам</Link></main>}

        </div>

        <header className={styles.topbar}>
          <Link href={home} aria-label="BIZON — на главную" className={styles.mobileBrand}>
            <Image src="/brand/bizon-logo-light.png" alt="" width={92} height={21} unoptimized />
          </Link>
          <span className={styles.mobileSection}>
            {items.find(item => isNavCurrent(pathname, item.href))?.label ?? "CMS"}
          </span>
          <button
            className={styles.profileButton}
            type="button"
            aria-label={`Профиль ${session.login}`}
            aria-expanded={profileOpen}
            aria-controls="admin-profile-sheet"
            onClick={() => {
              setProfileOpen((open) => !open);
              setMoreOpen(false);
            }}
          >
            {profileInitials(session.login)}
          </button>
        </header>

        {profileOpen || moreOpen ? (
          <button
            className={styles.sheetBackdrop}
            type="button"
            data-open="true"
            aria-label="Закрыть"
            onClick={() => {
              setProfileOpen(false);
              setMoreOpen(false);
            }}
          />
        ) : null}

        <div
          id="admin-profile-sheet"
          className={styles.profileSheet}
          data-open={profileOpen ? "true" : undefined}
          hidden={!profileOpen}
          role="dialog"
          aria-label="Профиль"
        >
          <div>
            <strong>{session.login}</strong>
            <small>{roleLabel(role)}</small>
          </div>
          <button
            type="button"
            onClick={() => {
              setProfileOpen(false);
              void logOut();
            }}
          >
            Войти другим профилем
          </button>
          <button type="button" onClick={() => void logOut()}>
            Выйти
          </button>
        </div>

        {primary.length > 0 && <nav className={styles.tabbar} aria-label="Разделы"
          style={{ gridTemplateColumns: `repeat(${primary.length + (more.length ? 1 : 0)}, minmax(0, 1fr))` }}>
          {primary.map((item) => (
            <Link
              key={item.href}
              className={styles.tab}
              href={item.href}
              aria-label={item.href === "/requests" && newRequestCount != null && newRequestCount > 0 ? `${item.label}, ${newRequestCount} новых` : item.label}
              aria-current={isNavCurrent(pathname, item.href) ? "page" : undefined}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.href === "/requests" && newRequestCount != null && newRequestCount > 0 ? <span className={styles.requestBadge} aria-hidden="true">{newRequestCount}</span> : null}
            </Link>
          ))}
          {more.length > 0 && <button
            className={styles.tab}
            type="button"
            aria-current={isMoreCurrent(pathname, more) ? "page" : undefined}
            aria-expanded={moreOpen}
            aria-controls="admin-more-sheet"
            onClick={() => {
              setMoreOpen((open) => !open);
              setProfileOpen(false);
            }}
          >
            <Icon name="more" />
            <span>Прочее</span>
          </button>}
        </nav>}

        <div
          id="admin-more-sheet"
          className={styles.moreSheet}
          data-open={moreOpen ? "true" : undefined}
          hidden={!moreOpen}
          role="dialog"
          aria-label="Прочее"
        >
          {more.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.href === "/requests" && newRequestCount != null && newRequestCount > 0 ? `${item.label}, ${newRequestCount} новых` : item.label}
              aria-current={isNavCurrent(pathname, item.href) ? "page" : undefined}
              onClick={() => setMoreOpen(false)}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.href === "/requests" && newRequestCount != null && newRequestCount > 0 ? <span className={styles.requestBadge} aria-hidden="true">{newRequestCount}</span> : null}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
