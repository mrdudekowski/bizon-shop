// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { focusPublishBlocker, registerDocumentTabs, resetDocumentTabs } from "./documentTabs";

afterEach(() => {
  document.body.innerHTML = "";
  resetDocumentTabs();
  vi.unstubAllGlobals();
});

it("opens a collapsed detail before focusing a publish blocker", () => {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { callback(0); return 1; });
  HTMLElement.prototype.scrollIntoView = vi.fn();
  document.body.innerHTML = `<main><section id="card"><details><summary>Дополнительные поля</summary><label>Адрес<input /></label></details></section></main>`;
  registerDocumentTabs([{ id: "card", label: "Карточка", slug: "card" }]);

  focusPublishBlocker({ text: "Укажите адрес", tab: "Карточка", field: "Адрес" });

  expect(document.querySelector("details")?.open).toBe(true);
  expect(document.activeElement).toBe(document.querySelector("input"));
});
