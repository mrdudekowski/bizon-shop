"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { AdminClientError } from "@/admin/client/errors";
import { ERROR_TEXT } from "@/admin/client/errorText";
import { useConfirmation } from "@/admin/ui/useConfirmation";
import { browserAdminClient } from "@/admin/client/localStore";
import type { AdminRole, AdminSession, AdminUser, EditorCapability } from "@/admin/domain/types";

import styles from "./UsersScreen.module.css";
import { Icon } from "@/admin/ui/Icon";
import { AdminLoading } from "@/admin/ui/AdminLoading";

const USER_ERROR_TEXT: Partial<Record<string, string>> = {
  ...ERROR_TEXT,
  cannot_disable_self: "Нельзя отключить свою учётную запись",
  slug_taken: "Такой логин уже есть",
  invalid_slug: "Укажите логин",
};

const CAPABILITY_LABEL: Record<EditorCapability, string> = {
  create_catalog_items: "Создавать модели шин, дисков и товары Shop",
  edit_site_pages: "Редактировать страницы сайта, категории и статьи Tire IQ",
};

const ROLE_LABEL: Record<AdminRole, string> = {
  admin: "Администратор",
  editor: "Контент-менеджер",
  sales_manager: "Менеджер продаж",
  viewer: "Наблюдатель",
};

const BASE_RIGHTS = "Редактор уже может изменять существующие позиции каталога и их порядок. Дополнительные права выбираются отдельно.";

function userError(error: unknown) {
  return error instanceof AdminClientError && USER_ERROR_TEXT[error.code]
    ? USER_ERROR_TEXT[error.code]!
    : "Не удалось сохранить изменения. Повторите попытку.";
}

function useList<T>(fetchItems: () => Promise<T[]>) {
  const [items, setItems] = useState<T[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const version = useRef(0);
  const reload = useCallback(async () => {
    const attempt = ++version.current;
    setState("loading");
    try {
      const next = await fetchItems();
      if (attempt !== version.current) return;
      setItems(next);
      setState("ready");
    } catch {
      if (attempt === version.current) setState("error");
    }
  }, [fetchItems]);
  return { items, state, reload };
}

const fetchUsers = () => browserAdminClient().listUsers();
const fetchHistory = () => browserAdminClient().listPasswordResetHistory();

export function UsersScreen() {
  const { ask, confirmation } = useConfirmation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resetDialogRef = useRef<HTMLDialogElement>(null);
  const permissionsDialogRef = useRef<HTMLDialogElement>(null);
  const [session, setSession] = useState<AdminSession | null>(null);
  const { items: users, state: usersState, reload: reloadUsers } = useList(fetchUsers);
  const { items: passwordHistory, state: historyState, reload: reloadHistory } = useList(fetchHistory);
  const [sessionFailed, setSessionFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [dialogError, setDialogError] = useState("");
  const [changing, setChanging] = useState(false);
  const [login, setLogin] = useState("");
  const [role, setRole] = useState<AdminRole>("editor");
  const [password, setPassword] = useState("");
  const [resetUser, setResetUser] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [createCapabilities, setCreateCapabilities] = useState<EditorCapability[]>([]);
  const [permissionUser, setPermissionUser] = useState<AdminUser | null>(null);
  const [permissionDraft, setPermissionDraft] = useState<EditorCapability[]>([]);
  const [view, setView] = useState<"users" | "history">("users");
  const [message, setMessage] = useState("");
  const activeAdmins = users.filter((user) => user.role === "admin" && !user.disabled).length;

  useEffect(() => {
    let active = true;
    void browserAdminClient().getSession().then((next) => {
      if (!active) return;
      setSession(next);
      if (next.role === "admin") {
        void reloadUsers();
        void reloadHistory();
      }
    }).catch(() => { if (active) setSessionFailed(true); });
    return () => { active = false; };
  }, [attempt, reloadUsers, reloadHistory]);

  if (sessionFailed) return <main className={styles.screen}>
    <p role="alert">Не удалось проверить доступ.</p>
    <button type="button" onClick={() => { setSessionFailed(false); setAttempt(attempt + 1); }}>Повторить</button>
  </main>;
  if (session == null) return <main className={styles.screen}><AdminLoading /></main>;
  if (session.role !== "admin") {
    return (
      <main className={styles.screen}>
        <h1>Управление пользователями</h1>
        <div className={styles.notice}><Icon name="users" size={24}/><p><strong>Этот раздел доступен только администратору</strong><br/>Попросите администратора управлять учётными записями.</p></div>
      </main>
    );
  }

  function showDialogError(error: unknown) {
    setDialogError(userError(error));
  }

  async function changeRole(user: AdminUser, next: AdminRole) {
    if (next === user.role || changing) return;
    const removed = user.capabilities.map(key => CAPABILITY_LABEL[key]);
    const resetWarning = user.role === "editor" && removed.length
      ? "Дополнительные права будут сброшены. При возврате их нужно выбрать заново.\n" + removed.join("\n")
      : "";
    const warning = next === "editor" ? "После смены роли выберите дополнительные права редактора."
      : next === "admin" ? "Пользователь получит полный доступ к CMS."
      : next === "sales_manager" ? "Пользователь сможет обрабатывать заявки клиентов."
      : "У наблюдателя нет доступа к редактированию и заявкам.";
    if (!await ask({
      title: "Изменить роль?",
      message: [`${user.login} · ${ROLE_LABEL[user.role]} → ${ROLE_LABEL[next]}`, warning, resetWarning].filter(Boolean).join("\n"),
      action: "Изменить роль",
    })) return;
    setChanging(true);
    setMessage("");
    try {
      const updated = await browserAdminClient().setUserRole(user.id, next);
      if (user.login === session?.login) {
        window.location.reload();
        return;
      }
      await reloadUsers();
      if (next === "editor") openPermissions(updated);
      else setMessage(`Роль изменена для ${user.login}.`);
    } catch (error) {
      setMessage(error instanceof AdminClientError && error.code === "last_admin"
        ? "Нельзя снять роль у последнего администратора" : userError(error));
    } finally { setChanging(false); }
  }

  async function changeAccess(user: AdminUser) {
    const restoring = user.disabled;
    const rights = user.capabilities.map(key => CAPABILITY_LABEL[key]).join("\n");
    if (!await ask({
      title: restoring ? "Восстановить доступ?" : "Отключить доступ?",
      message: restoring
        ? `${user.login} сможет снова войти с прежним паролем. Роль «${ROLE_LABEL[user.role]}» и права сохранятся.\n${rights}`
        : `Пользователь ${user.login} больше не сможет войти в админку. Администратор сможет восстановить доступ.`,
      action: restoring ? "Восстановить" : "Отключить",
      destructive: !restoring,
    })) return;
    setChanging(true);
    setMessage("");
    try {
      const client = browserAdminClient();
      if (restoring) await client.enableUser(user.id);
      else await client.disableUser(user.id);
      await reloadUsers();
      setMessage(`Доступ ${user.login} ${restoring ? "восстановлен" : "отключён"}.`);
    } catch (error) {
      setMessage(userError(error));
    } finally { setChanging(false); }
  }

  function openCreate() {
    setLogin("");
    setRole("editor");
    setPassword("");
    setCreateCapabilities([]);
    setMessage("");
    setDialogError("");
    dialogRef.current?.showModal();
  }

  function openPasswordReset(user: AdminUser) {
    setResetUser(user);
    setNewPassword("");
    setConfirmPassword("");
    setMessage("");
    setDialogError("");
    resetDialogRef.current?.showModal();
  }

  function toggleCapability(current: EditorCapability[], capability: EditorCapability, checked: boolean) {
    return checked ? [...current, capability] : current.filter((item) => item !== capability);
  }

  function saveCapabilities(userId: string, capabilities: EditorCapability[]) {
    if (changing) return;
    setMessage("");
    setDialogError("");
    setChanging(true);
    void browserAdminClient().setUserCapabilities(userId, capabilities).then(() => {
      permissionsDialogRef.current?.close();
      setPermissionUser(null);
      setMessage("Права редактора сохранены.");
      return reloadUsers();
    }).catch(showDialogError).finally(() => setChanging(false));
  }

  function openPermissions(user: AdminUser) {
    setMessage("");
    setDialogError("");
    setPermissionUser(user);
    setPermissionDraft(user.capabilities ?? []);
    permissionsDialogRef.current?.showModal();
  }

  const listState = view === "users" ? usersState : historyState;
  return (
    <main className={styles.screen}>
      <div className={styles.pageHead}><div><h1>{view === "users" ? "Пользователи" : "История сбросов пароля"}</h1><p className="subheading">Управление доступом к редактору BIZON.</p></div>{view === "users" ? <button className="primary" type="button" onClick={openCreate}><Icon name="plus" size={18}/> Добавить пользователя</button> : null}</div>
      {message ? <p role="status">{message}</p> : null}
      <div className={styles.viewTabs} role="tablist" aria-label="Раздел пользователей">
        <button type="button" role="tab" aria-selected={view === "users"} onClick={() => setView("users")}>Пользователи <span>{usersState === "ready" ? users.length : "—"}</span></button>
        <button type="button" role="tab" aria-selected={view === "history"} onClick={() => setView("history")}>История сбросов <span>{historyState === "ready" ? passwordHistory.length : "—"}</span></button>
      </div>
      <dialog onCancel={event => { if (changing) event.preventDefault(); }} ref={dialogRef} className={styles.dialog} aria-labelledby="create-user-heading">
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (changing) return;
          setDialogError("");
          setChanging(true);
          void browserAdminClient()
            .createUser({ login, role, password, capabilities: role === "editor" ? createCapabilities : [] })
            .then(() => {
              dialogRef.current?.close();
              return reloadUsers();
            })
            .catch(showDialogError).finally(() => setChanging(false));
        }}
      >
        <h2 id="create-user-heading">Новый пользователь</h2>
        <label>Логин<input autoComplete="off" placeholder="Имя для входа" aria-label="Логин" value={login} onChange={(event) => setLogin(event.target.value)} required /></label>
        <label>Роль<select aria-label="Роль" value={role} onChange={(event) => setRole(event.target.value as AdminRole)}>
          <option value="editor">Контент-менеджер</option>
          <option value="sales_manager">Менеджер продаж</option>
          <option value="viewer">Наблюдатель</option>
          <option value="admin">Администратор</option>
        </select></label>
        {role === "editor" ? (
          <fieldset className={styles.capabilitySet} disabled={changing}>
            <legend>Права редактора</legend>
            <p className={styles.hint}>{BASE_RIGHTS}</p>
            {(Object.keys(CAPABILITY_LABEL) as EditorCapability[]).map((capability) => (
              <label key={capability}>
                <input
                  type="checkbox"
                  checked={createCapabilities.includes(capability)}
                  onChange={(event) => setCreateCapabilities(toggleCapability(createCapabilities, capability, event.target.checked))}
                />
                {CAPABILITY_LABEL[capability]}
              </label>
            ))}
          </fieldset>
        ) : <p className={styles.hint}>{role === "admin" ? "Полный доступ" : role === "sales_manager" ? "Доступ к заявкам клиентов" : "Доступ к разделам контента пока не предоставлен; заявки и пользователи скрыты"}</p>}
        <label>Пароль при создании<input
          aria-label="Пароль"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        /><span className={styles.hint}>Пароль сразу хешируется на сервере. Посмотреть его позже нельзя.</span></label>
        {dialogError ? <p role="alert">{dialogError}</p> : null}
        <div className={styles.actions}><button type="button" className="ghost" disabled={changing} onClick={() => dialogRef.current?.close()}>Отмена</button><button className="primary" disabled={changing} type="submit"><Icon name="plus" size={18}/> Добавить</button></div>
      </form>
      </dialog>
      <dialog onCancel={event => { if (changing) event.preventDefault(); }} aria-labelledby="reset-user-heading" ref={resetDialogRef} className={styles.dialog}>
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            if (resetUser == null) return;
            if (newPassword !== confirmPassword) {
              setDialogError("Пароли не совпадают");
              return;
            }
            if (changing) return;
            setDialogError("");
            setChanging(true);
            void browserAdminClient()
              .resetUserPassword(resetUser.id, newPassword)
              .then(() => {
                resetDialogRef.current?.close();
                setNewPassword("");
                setConfirmPassword("");
                setResetUser(null);
                setMessage(`Пароль пользователя ${resetUser.login} обновлён. Все его входы завершены.`);
                return reloadHistory();
              })
              .catch(showDialogError).finally(() => setChanging(false));
          }}
        >
          <h2 id="reset-user-heading">Новый пароль · {resetUser?.login}</h2>
          <label>Новый пароль<input
            aria-label="Новый пароль"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          /><span className={styles.hint}>Не менее 12 символов. Пароль нельзя будет посмотреть после сохранения.</span></label>
          <label>Повторите пароль<input
            aria-label="Повторите пароль"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          /></label>
          {dialogError ? <p role="alert">{dialogError}</p> : null}
          <div className={styles.actions}><button type="button" className="ghost" disabled={changing} onClick={() => resetDialogRef.current?.close()}>Отмена</button><button className="primary" disabled={changing} type="submit">Сохранить новый пароль</button></div>
        </form>
      </dialog>
      <dialog onCancel={event => { if (changing) event.preventDefault(); }} aria-labelledby="permissions-user-heading" ref={permissionsDialogRef} className={styles.dialog}>
        <form className={styles.form} onSubmit={(event) => { event.preventDefault(); if (permissionUser) saveCapabilities(permissionUser.id, permissionDraft); }}>
          <h2 id="permissions-user-heading">Права · {permissionUser?.login}</h2>
          <fieldset className={styles.capabilitySet} disabled={changing}>
            <legend>Доступ редактора</legend>
            <p className={styles.hint}>{BASE_RIGHTS}</p>
            {(Object.keys(CAPABILITY_LABEL) as EditorCapability[]).map((capability) => <label key={capability}><input type="checkbox" checked={permissionDraft.includes(capability)} onChange={(event) => setPermissionDraft(toggleCapability(permissionDraft, capability, event.target.checked))}/>{CAPABILITY_LABEL[capability]}</label>)}
          </fieldset>
          {dialogError ? <p role="alert">{dialogError}</p> : null}
          <div className={styles.actions}><button type="button" disabled={changing} className="ghost" onClick={() => permissionsDialogRef.current?.close()}>Отмена</button><button className="primary" disabled={changing} type="submit">Сохранить права</button></div>
        </form>
      </dialog>
      {listState === "loading" ? <AdminLoading /> : listState === "error" ? <div role="alert">
        <p>{view === "users" ? "Не удалось загрузить список пользователей." : "Не удалось загрузить историю сбросов."}</p>
        <button type="button" onClick={view === "users" ? reloadUsers : reloadHistory}>Повторить</button>
      </div> : view === "users" ? <>
      <ul className={styles.userList}>
        {users.map((user) => (
          <li className={styles.userRow} key={user.id}>
            <div className={styles.identity}><strong>{user.login}</strong>{user.login === session.login ? <span className={styles.you}>Вы</span> : null}</div>
            <label className={styles.roleField}>Роль
            <select
              aria-label={`Роль ${user.login}`}
              value={user.role}
              disabled={user.disabled || changing}
              onChange={(event) => void changeRole(user, event.target.value as AdminRole)}
            >
              <option value="editor">Контент-менеджер</option>
              <option value="sales_manager">Менеджер продаж</option>
              <option value="viewer">Наблюдатель</option>
              <option value="admin">Администратор</option>
            </select>
            </label>
            {user.role === "admin" ? <p className={styles.fullAccess}>Полный доступ</p> : user.role === "editor" ? <button type="button" className="ghost" disabled={user.disabled || changing} onClick={() => openPermissions(user)}>Настроить права</button> : <p className={styles.hint}>{user.role === "sales_manager" ? "Доступ к заявкам клиентов" : "Доступ к разделам контента пока не предоставлен; заявки и пользователи скрыты"}</p>}
            <span className={user.disabled ? styles.badge : styles.badgeOnSite}>{user.disabled ? "Отключён" : "Активен"}</span>
            <div className={styles.userActions}>
              {user.disabled ? (
                <button type="button" disabled={changing} onClick={() => void changeAccess(user)}>Восстановить доступ</button>
              ) : user.login === session.login ? (
                <span className={styles.hint}>Сбросить пароль может другой администратор</span>
              ) : <>
                <button type="button" className="ghost" disabled={changing} onClick={() => openPasswordReset(user)}>Сбросить пароль</button>
                {user.role === "admin" && activeAdmins < 2 ? <span className={styles.hint}>Нельзя отключить последнего администратора</span> : (
                  <button type="button" disabled={changing} className={`ghost ${styles.disableButton}`} onClick={() => void changeAccess(user)}>Отключить</button>
                )}
              </>}
            </div>
          </li>
        ))}
      </ul>
      <div className={styles.tableFoot}>{users.filter((user) => !user.disabled).length} активных из {users.length}</div>
      </> : <section aria-labelledby="password-history-heading">
        <h2 id="password-history-heading" className={styles.srOnly}>История сбросов пароля</h2>
        {passwordHistory.length === 0 ? <p className={styles.hint}>Сбросов пока не было</p> : (
          <ul className={styles.userList}>
            {passwordHistory.map((entry) => (
              <li className={styles.historyRow} key={entry.id}>
                <strong>{entry.targetLogin}</strong>
                <span>Сбросил: {entry.resetBy}</span>
                <time dateTime={entry.resetAt}>{new Date(entry.resetAt).toLocaleString("ru-RU")}</time>
              </li>
            ))}
          </ul>
        )}
      </section>}
      {confirmation}
    </main>
  );
}
