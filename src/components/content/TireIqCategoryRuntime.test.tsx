// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const publishedApi = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock("@/lib/content/browserPublishedClient", () => ({
  fetchBrowserPublishedList: publishedApi.list,
}));

vi.mock("./TireIqCategoryDirectory", () => ({
  TireIqCategoryDirectory: ({ categories, actions }: { categories: Array<{ name: string; slug: string }>; actions?: ReactNode }) =>
    createElement("section", null, actions, createElement("ul", null, categories.map((category) => createElement("li", { key: category.slug }, category.name)))),
}));

vi.mock("./TireIqPrimaryActions", () => ({
  TireIqPrimaryActions: ({ hasKnowledge }: { hasKnowledge: boolean }) =>
    createElement("output", { "data-has-knowledge": String(hasKnowledge) }),
}));

import { TireIqCategoryRuntime } from "./TireIqCategoryRuntime";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const category = {
  id: "1",
  name: "Эксплуатация и обслуживание",
  slug: "operation-maintenance",
  sortOrder: 1,
  articleCount: 0,
};

describe("TireIqCategoryRuntime", () => {
  let host: HTMLDivElement;
  let root: Root;

  afterEach(async () => {
    await act(async () => root?.unmount());
    host?.remove();
    publishedApi.list.mockReset();
  });

  it("refreshes the category directory from the published API after static rendering", async () => {
    publishedApi.list.mockResolvedValue([category]);
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);

    await act(async () => {
      root.render(createElement(TireIqCategoryRuntime, { categories: [] }));
    });

    expect(publishedApi.list).toHaveBeenCalledWith("/v1/tire-iq/categories", expect.any(AbortSignal));
    expect(host.textContent).toContain("Эксплуатация и обслуживание");
    expect(host.querySelector("output")?.getAttribute("data-has-knowledge")).toBe("true");
  });
});
