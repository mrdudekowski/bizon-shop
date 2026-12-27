"use client";

import { useEffect, useState } from "react";
import { actionErrorText } from "@/admin/client/actionFeedback";

// Mount the editor with key={id} so a new route starts with a fresh draft.
export function useInitialEditorLoad<T>(load: () => Promise<T>, apply: (result: T) => void) {
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [{ request, accept }] = useState(() => ({ request: load, accept: apply }));

  useEffect(() => {
    let active = true;
    void request().then((result) => {
      if (active) accept(result);
    }).catch((reason) => {
      if (active) setError(actionErrorText(reason, "Не удалось загрузить данные. Проверьте соединение."));
    });
    return () => { active = false; };
  }, [attempt, request, accept]);

  if (!error) return null;
  return <main>
    <p role="alert">{error}</p>
    <button type="button" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Повторить загрузку</button>
  </main>;
}
