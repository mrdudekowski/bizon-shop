"use client";

import { useEffect, useRef, useState } from "react";

import { AdminClientError } from "@/admin/client/errors";
import { ERROR_TEXT } from "@/admin/client/errorText";
import { useConfirmation } from "@/admin/ui/useConfirmation";
import { browserAdminClient } from "@/admin/client/localStore";
import type { AdminRole, AdminSession, AdminUser, EditorCapability } from "@/admin/domain/types";
import type { PasswordResetHistoryItem } from "@/admin/domain/types";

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
  create_catalog_items: "Новые модели шин, дисков и товаров",
  edit_site_pages: "Контент и тексты на страницах",
};

export function UsersScreen() {
  const { ask, confirmation } = useConfirmation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resetDialogRef = useRef<HTMLDialogElement>(null);
  const permissionsDialogRef = useRef<HTMLDialogElement>(null);
  const [session, setSession] = useState<AdminSession | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [passwordHistory, setPasswordHistory] = useState<PasswordResetHistoryItem[]>([]);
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

  async function reload() {
    const client = browserAdminClient();
    const [nextUsers, nextHistory] = await Promise.all([
      client.listUsers(),
      client.listPasswordResetHistory(),
    ]);
    setUsers(nextUsers);
    setPasswordHistory(nextHistory);
  }

  useEffect(() => {
    void browserAdminClient()
      .getSession()
      .then((next) => {
        setSession(next);
        if (next.role === "admin") void reload().catch(showError);
      });
  }, []);

  if (session == null) return <main className={styles.screen}><AdminLoading /></main>;
  if (session.role !== "admin") {
    return (
      <main className={styles.screen}>
        <h1>Управление пользователями</h1>
        <div className={styles.notice}><Icon name="users" size={24}/><p><strong>Этот раздел доступен только администратору</strong><br/>Попросите администратора управлять учётными записями.</p></div>
      </main>
    );
  }

  function showError(error: unknown) {
    const code = error instanceof AdminClientError ? error.code : "error";
    setMessage(USER_ERROR_TEXT[code] ?? code);
  }

  function openCreate() {
    setLogin("");
    setRole("editor");
    setPassword("");
    setCreateCapabilities([]);
    setMessage("");
    dialogRef.current?.showModal();
  }

  function openPasswordReset(user: AdminUser) {
    setResetUser(user);
    setNewPassword("");
    setConfirmPassword("");
    setMessage("");
    resetDialogRef.current?.showModal();
  }

  function toggleCapability(current: EditorCapability[], capability: EditorCapability, checked: boolean) {
    return checked ? [...current, capability] : current.filter((item) => item !== capability);
  }

  function saveCapabilities(userId: string, capabilities: EditorCapability[]) {
    setMessage("");
    void browserAdminClient().setUserCapabilities(userId, capabilities).then(() => {
      permissionsDialogRef.current?.close();
      setPermissionUser(null);
      return reload();
    }).catch(showError);
  }

  function openPermissions(user: AdminUser) {
    setPermissionUser(user);
    setPermissionDraft(user.capabilities ?? []);
    permissionsDialogRef.current?.showModal();
  }

  return (
    <main className={styles.screen}>
      <div className={styles.pageHead}><div><h1>{view === "users" ? "Пользователи" : "История сбросов пароля"}</h1><p className="subheading">Управление доступом к редактору BIZON.</p></div>{view === "users" ? <button className="primary" type="button" onClick={openCreate}><Icon name="plus" size={18}/> Добавить пользователя</button> : null}</div>
      {message ? <p role="status">{message}</p> : null}
      <div className={styles.viewTabs} role="tablist" aria-label="Раздел пользователей">
        <button type="button" role="tab" aria-selected={view === "users"} onClick={() => setView("users")}>Пользователи <span>{users.length}</span></button>
        <button type="button" role="tab" aria-selected={view === "history"} onClick={() => setView("history")}>История сбросов <span>{passwordHistory.length}</span></button>
      </div>
      <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="create-user-heading">
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          setMessage("");
          void browserAdminClient()
            .createUser({ login, role, password, capabilities: role === "editor" ? createCapabilities : [] })
            .then(() => {
              dialogRef.current?.close();
              return reload();
            })
            .catch(showError);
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
          <fieldset className={styles.capabilitySet}>
            <legend>Права редактора</legend>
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
        {message ? <p role="alert">{message}</p> : null}
        <div className={styles.actions}><button type="button" className="ghost" onClick={() => dialogRef.current?.close()}>Отмена</button><button className="primary" type="submit"><Icon name="plus" size={18}/> Добавить</button></div>
      </form>
      </dialog>
      <dialog ref={resetDialogRef} className={styles.dialog}>
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            if (resetUser == null) return;
            if (newPassword !== confirmPassword) {
              setMessage("Пароли не совпадают");
              return;
            }
            setMessage("");
            void browserAdminClient()
              .resetUserPassword(resetUser.id, newPassword)
              .then(() => {
                resetDialogRef.current?.close();
                setNewPassword("");
                setConfirmPassword("");
                setResetUser(null);
                setMessage(`Пароль пользователя ${resetUser.login} обновлён. Все его входы завершены.`);
                return reload();
              })
              .catch(showError);
          }}
        >
          <h2>Новый пароль: {resetUser?.login}</h2>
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
          {message ? <p role="alert">{message}</p> : null}
          <div className={styles.actions}><button type="button" className="ghost" onClick={() => resetDialogRef.current?.close()}>Отмена</button><button className="primary" type="submit">Сохранить новый пароль</button></div>
        </form>
      </dialog>
      <dialog ref={permissionsDialogRef} className={styles.dialog}>
        <form className={styles.form} onSubmit={(event) => { event.preventDefault(); if (permissionUser) saveCapabilities(permissionUser.id, permissionDraft); }}>
          <h2>Права: {permissionUser?.login}</h2>
          <fieldset className={styles.capabilitySet}>
            <legend>Доступ редактора</legend>
            {(Object.keys(CAPABILITY_LABEL) as EditorCapability[]).map((capability) => <label key={capability}><input type="checkbox" checked={permissionDraft.includes(capability)} onChange={(event) => setPermissionDraft(toggleCapability(permissionDraft, capability, event.target.checked))}/>{CAPABILITY_LABEL[capability]}</label>)}
          </fieldset>
          <div className={styles.actions}><button type="button" className="ghost" onClick={() => permissionsDialogRef.current?.close()}>Отмена</button><button className="primary" type="submit">Сохранить права</button></div>
        </form>
      </dialog>
      {view === "users" ? <>
      <ul className={styles.userList}>
        {users.map((user) => (
          <li className={styles.userRow} key={user.id}>
            <div className={styles.identity}><strong>{user.login}</strong>{user.login === session.login ? <span className={styles.you}>Вы</span> : null}</div>
            <label className={styles.roleField}>Роль
            <select
              aria-label={`Роль ${user.login}`}
              value={user.role}
              disabled={user.disabled}
              onChange={(event) => {
                setMessage("");
                void browserAdminClient()
                  .setUserRole(user.id, event.target.value as AdminRole)
                  .then(reload)
                  .catch((error) => {
                    if (error instanceof AdminClientError && error.code === "last_admin") {
                      setMessage("Нельзя снять роль у последнего администратора");
                      return;
                    }
                    showError(error);
                  });
              }}
            >
              <option value="editor">Контент-менеджер</option>
              <option value="sales_manager">Менеджер продаж</option>
              <option value="viewer">Наблюдатель</option>
              <option value="admin">Администратор</option>
            </select>
            </label>
            {user.role === "admin" ? <p className={styles.fullAccess}>Полный доступ</p> : user.role === "editor" ? <button type="button" className="ghost" disabled={user.disabled} onClick={() => openPermissions(user)}>Настроить права</button> : <p className={styles.hint}>{user.role === "sales_manager" ? "Доступ к заявкам клиентов" : "Доступ к разделам контента пока не предоставлен; заявки и пользователи скрыты"}</p>}
            <span className={user.disabled ? styles.badge : styles.badgeOnSite}>{user.disabled ? "Отключён" : "Активен"}</span>
            <div className={styles.userActions}>
              {user.login !== session.login ? <button type="button" className="ghost" onClick={() => openPasswordReset(user)}>Сбросить пароль</button> : <span className={styles.hint}>Сбросить пароль может другой администратор</span>}
              {user.disabled ? <span className={styles.hint}>Доступ отключён</span> : user.login === session.login ? <span className={styles.hint}>Нельзя отключить себя</span> : user.role === "admin" && activeAdmins < 2 ? <span className={styles.hint}>Администратора нельзя удалить</span> : (
              <button
                type="button"
                className={`ghost ${styles.disableButton}`}
                onClick={async () => {
                  if (!await ask({
                    title: "Отключить доступ?",
                    message: `Пользователь ${user.login} больше не сможет войти в админку.`,
                    action: "Отключить",
                    destructive: true,
                  })) return;
                  setMessage("");
                  void browserAdminClient().disableUser(user.id).then(reload).catch(showError);
                }}
              >
                Отключить
              </button>
              )}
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
