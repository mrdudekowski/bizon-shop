"use client";

import { useEffect, useId, useRef, useState } from "react";
import styles from "./Confirmation.module.css";

interface Confirmation {
  title: string;
  message: string;
  action: string;
  destructive?: boolean;
}

export function useConfirmation() {
  const [question, setQuestion] = useState<Confirmation | null>(null);
  const pending = useRef<((accepted: boolean) => void) | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const messageId = useId();

  useEffect(() => () => {
    pending.current?.(false);
    pending.current = null;
  }, []);

  useEffect(() => {
    if (question) dialog.current?.showModal();
  }, [question]);

  function ask(options: Confirmation): Promise<boolean> {
    if (pending.current) return Promise.resolve(false);
    return new Promise((resolve) => {
      pending.current = resolve;
      setQuestion(options);
    });
  }

  function finish(accepted: boolean) {
    const resolve = pending.current;
    if (!resolve) return;
    pending.current = null;
    dialog.current?.close();
    setQuestion(null);
    resolve(accepted);
  }

  const confirmation = question && (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} aria-describedby={messageId}
      onCancel={(event) => { event.preventDefault(); finish(false); }}
      onClose={() => finish(false)}>
      <div className={styles.body}>
        <h2 id={titleId}>{question.title}</h2>
        <p id={messageId}>{question.message}</p>
        <div className={styles.actions}>
          <button type="button" onClick={() => finish(false)}>Отмена</button>
          <button type="button" className={question.destructive ? styles.danger : "primary"} onClick={() => finish(true)}>
            {question.action}
          </button>
        </div>
      </div>
    </dialog>
  );

  return { ask, confirmation };
}
