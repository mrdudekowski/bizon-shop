// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { BlockNav, DocumentActions } from "./DocumentUI";
import { setPublishBlockers } from "./documentTabs";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("mobile document navigation", () => {
  it("selects a section and exposes its publication blockers", async () => {
    render(createElement("main", null,
      createElement(BlockNav),
      createElement("section", null, createElement("h2", null, "Карточка")),
      createElement("section", null, createElement("h2", null, "Фото")),
      createElement("section", null, createElement("h2", null, "Для поиска")),
    ));
    setPublishBlockers([{ text: "Добавьте фото", tab: "Фото" }]);

    const picker = await screen.findByRole("combobox", { name: "Раздел документа" });
    expect(screen.getByRole("option", { name: "Фото · 1 не заполнено" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Перед публикацией: 1 поле требует внимания");
    fireEvent.change(picker, { target: { value: "document-panel-2" } });

    await waitFor(() => expect(screen.getByRole("tab", { name: "Для поиска" }).getAttribute("aria-selected")).toBe("true"));
    expect(document.getElementById("document-panel-0")?.hidden).toBe(true);
    expect(document.getElementById("document-panel-2")?.hidden).toBe(false);
  });

  it("keeps secondary document actions reachable from the compact menu", () => {
    const previousMatchMedia = window.matchMedia;
    window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    render(createElement(DocumentActions, null,
      createElement("p", null, "Черновик сохранён"),
      createElement("button", { type: "button" }, "Сохранить"),
      createElement("button", { type: "button" }, "Опубликовать"),
      createElement("button", { type: "button" }, "Скрыть с сайта"),
    ));
    const menu = screen.getByText("Действия");
    fireEvent.click(menu);
    expect(menu.closest("details")?.open).toBe(true);
    expect(menu.closest("details")?.textContent).toContain("Опубликовать");
    expect(menu.closest("details")?.textContent).toContain("Скрыть с сайта");
    window.matchMedia = previousMatchMedia;
  });
});
