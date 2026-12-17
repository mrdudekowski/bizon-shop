"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ROUTES } from "@/constants/navigation";
import type { ContactIntent } from "@/lib/requests/contactIntent";
import { submitRequest } from "@/lib/requests/submitRequest";
import { HONEYPOT_FIELD } from "@/lib/requests/validateRequest";
import { isValidRussianInn } from "@/lib/requests/inn";
import { matchResponsiveBreakpoint } from "@/lib/responsiveBreakpoints";

import styles from "./ContextualContactForm.module.css";

type FormValues = {
  name: string;
  phone: string;
  email: string;
  company: string;
  inn: string;
  comment: string;
  size: string;
  quantity: string;
  privacyConsent: boolean;
  axle: string;
  region: string;
  desiredTerm: string;
};
const EMPTY_VALUES: FormValues = {
  name: "",
  phone: "",
  email: "",
  company: "",
  inn: "",
  comment: "",
  size: "",
  quantity: "",
  privacyConsent: false,
  axle: "",
  region: "",
  desiredTerm: "",
};

const DEFAULT_INTENT: ContactIntent = {
  sourceForm: "contact",
  title: "Контакты",
  description: "Расчёт и консультация по шинам.",
  formEyebrow: "Связаться с BIZON",
  formHeading: "Обсудим вашу задачу",
};

export function ContextualContactForm({
  intent = DEFAULT_INTENT,
  introCopy,
  selectionDetails,
  showIntentSummary = true,
}: {
  intent?: ContactIntent;
  introCopy?: { heading: string; description: string };
  selectionDetails?: string;
  showIntentSummary?: boolean;
}) {
  const pathname = usePathname();
  const isProcurement = intent.subject === "procurement";
  const [values, setValues] = useState<FormValues>(EMPTY_VALUES);
  const [status, setStatus] = useState<"idle" | "loading" | "error" | "success">("idle");
  const [optionalExpanded, setOptionalExpanded] = useState(false);
  const [error, setError] = useState("");
  const [requestId, setRequestId] = useState<string | number>();
  const confirmationRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tabletLayout = matchResponsiveBreakpoint("tablet-layout", "at-or-above");
    setOptionalExpanded(tabletLayout?.matches ?? false);
  }, []);

  useEffect(() => {
    if (status === "success" && requestId != null) confirmationRef.current?.focus();
  }, [status, requestId]);

  const setValue = (key: keyof FormValues, value: string | boolean) =>
    setValues((current) => ({ ...current, [key]: value }));

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    if (formData.get(HONEYPOT_FIELD)) return;
    if (!values.privacyConsent) {
      setError("Подтвердите согласие на обработку персональных данных");
      setStatus("error");
      return;
    }
    if (!isValidRussianInn(values.inn.trim())) {
      setError("Укажите ИНН из 10 или 12 цифр с корректными контрольными цифрами");
      setStatus("error");
      return;
    }
    setStatus("loading");
    setError("");
    try {
      const result = await submitRequest({
        sourceForm: intent.sourceForm,
        formContract: "standard",
        sourcePage: pathname || "/contact",
        body: {
          name: values.name,
          phone: values.phone,
          email: values.email,
          companyName: values.company,
          inn: values.inn.trim(),
          privacyConsent: values.privacyConsent,
          ...(intent.item ? { items: [intent.item] } : {}),
          message: selectionDetails?.trim()
            ? [selectionDetails.trim(), values.comment.trim()].filter(Boolean).join("\n\n")
            : values.comment,
          ...(isProcurement
            ? {
                message: [
                  `Типоразмер: ${values.size}`,
                  `Количество: ${values.quantity}`,
                  `Ось: ${values.axle}`,
                  `Регион: ${values.region}`,
                  `Желаемый срок: ${values.desiredTerm}`,
                  `Комментарий: ${values.comment}`,
                ].join("\n"),
              }
            : {}),
        },
      });
      setRequestId(result.requestId);
      setStatus("success");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не удалось отправить заявку");
      setStatus("error");
    }
  }

  if (status === "success" && requestId != null) {
    return (
      <div
        ref={confirmationRef}
        id="contextual-contact-success"
        className={styles.confirmation}
        role="status"
        aria-live="polite"
        tabIndex={-1}
      >
        <h2>Спасибо за вашу заявку!</h2>
        <p>Ваша заявка успешно отправлена. Наш менеджер свяжется с вами в ближайшее время.</p>
        <p>
          А пока приглашаем вас познакомиться поближе с сообществом <strong>BIZON</strong> и заглянуть в{" "}
          <strong>BIZON SHOP</strong> — пространство фирменных товаров и аксессуаров.
        </p>
        <div className={styles.confirmationLinks}>
          <Link className="btn-accent" href={ROUTES.shop}>Перейти в бизон шоп</Link>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.layout}>
      {showIntentSummary && intent.summaryLabel ? (
        <aside className={styles.intentSummary} aria-label="Контекст заявки">
          <p className={styles.eyebrow}>Контекст</p>
          <p>
            <strong>{intent.item?.name ?? intent.summaryLabel}</strong>
          </p>
        </aside>
      ) : null}
      <form className={styles.form} onSubmit={handleSubmit}>
        <input
          type="text"
          name={HONEYPOT_FIELD}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className={styles.honeypot}
        />
        <div className={styles.formIntro}>
          <p className={styles.eyebrow}>{intent.formEyebrow}</p>
          <h2>{introCopy?.heading ?? intent.formHeading}</h2>
          <p>{introCopy?.description ?? "Укажите номер телефона — менеджер свяжется с вами."}</p>
        </div>
        <div className={styles.fieldGrid}>
          {isProcurement ? (
            <>
              <label>
                <span>Типоразмер *</span>
                <input name="size" required placeholder="315/80 R22.5" value={values.size} onChange={(event) => setValue("size", event.target.value)} />
              </label>
              <label>
                <span>Количество *</span>
                <input name="quantity" required type="number" min="1" max="99999" step="1" inputMode="numeric" value={values.quantity} onChange={(event) => setValue("quantity", event.target.value)} />
              </label>
            </>
          ) : null}
          <label>
            <span>Имя *</span>
            <input
              name="name"
              required
              autoComplete="name"
              value={values.name}
              onChange={(event) => setValue("name", event.target.value)}
            />
          </label>
          {!isProcurement ? <label>
              <span>Компания</span>
              <input name="company" autoComplete="organization" value={values.company} onChange={(event) => setValue("company", event.target.value)} />
            </label> : null}
          <label>
            <span>Телефон *</span>
            <input
              name="phone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              required
              value={values.phone}
              onChange={(event) => setValue("phone", event.target.value)}
            />
          </label>
          <label>
            <span>ИНН *</span>
            <input
              name="inn"
              required
              inputMode="numeric"
              autoComplete="off"
              maxLength={12}
              pattern="[0-9]{10}|[0-9]{12}"
              value={values.inn}
              onChange={(event) => setValue("inn", event.target.value.replace(/\D/g, "").slice(0, 12))}
              aria-describedby={status === "error" ? "contact-form-error" : undefined}
            />
          </label>
          <label>
            <span>Email</span>
            <input
              name="email"
              type="email"
              autoComplete="email"
              value={values.email}
              onChange={(event) => setValue("email", event.target.value)}
            />
          </label>
        </div>
        {isProcurement ? (
          <details className={styles.optionalFields} open={optionalExpanded} onToggle={(event) => setOptionalExpanded(event.currentTarget.open)}>
            <summary>Добавить детали к заявке</summary>
            <div className={styles.optionalGrid}>
              <label><span>Ось</span><input name="axle" placeholder="Ведущая / прицепная" value={values.axle} onChange={(event) => setValue("axle", event.target.value)} /></label>
              <label><span>Регион</span><input name="region" autoComplete="address-level1" value={values.region} onChange={(event) => setValue("region", event.target.value)} /></label>
              <label><span>Желаемый срок</span><input name="desiredTerm" placeholder="Например, до 15 сентября" value={values.desiredTerm} onChange={(event) => setValue("desiredTerm", event.target.value)} /></label>
              <label><span>Компания</span><input name="company" autoComplete="organization" value={values.company} onChange={(event) => setValue("company", event.target.value)} /></label>
              <label className={styles.comment}>
                <span>Комментарий</span>
                <textarea name="comment" rows={4} value={values.comment} onChange={(event) => setValue("comment", event.target.value)} />
              </label>
            </div>
          </details>
        ) : <label className={styles.comment}>
          <span>Комментарий</span>
          <textarea
            name="comment"
            rows={4}
            value={values.comment}
            onChange={(event) => setValue("comment", event.target.value)}
          />
        </label>}
        <label className={styles.consent}>
          <input
            type="checkbox"
            name="privacyConsent"
            required
            checked={values.privacyConsent}
            onChange={(event) => setValue("privacyConsent", event.target.checked)}
          />
          <span>
            Я даю <Link href={ROUTES.personalDataConsent}>согласие на обработку персональных данных</Link> и ознакомлен(а) с{" "}
            <Link href={ROUTES.privacyPolicy}>Политикой конфиденциальности</Link>.
          </span>
        </label>
        {status === "error" && (
          <p id="contact-form-error" className={styles.error} role="alert">
            {error}. Проверьте данные и попробуйте ещё раз.
          </p>
        )}
        <button className="btn-accent" type="submit" disabled={status === "loading"}>
          {status === "loading" ? "Отправка…" : "Отправить заявку"}
        </button>
      </form>
    </div>
  );
}
