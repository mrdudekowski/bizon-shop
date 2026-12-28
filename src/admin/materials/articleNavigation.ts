import type { DocumentStatus } from "@/admin/domain/types";

export type ArticleFilters = {
  query: string;
  statusFilter: DocumentStatus | "all";
  categoryFilter: string;
};

export const emptyFilters: ArticleFilters = { query: "", statusFilter: "all", categoryFilter: "all" };

export function readFilters(params: Pick<URLSearchParams, "get">): ArticleFilters {
  const status = params.get("status");
  return {
    query: params.get("q") ?? "",
    categoryFilter: params.get("category") || "all",
    statusFilter: status === "draft" || status === "on_site" || status === "hidden" ? status : "all",
  };
}

export function articleParams({ query, categoryFilter, statusFilter }: ArticleFilters) {
  const params = new URLSearchParams({ view: "articles" });
  if (query) params.set("q", query);
  if (statusFilter !== "all") params.set("status", statusFilter);
  if (categoryFilter !== "all") params.set("category", categoryFilter);
  return params.toString();
}

export function articleReturnHref(params: Pick<URLSearchParams, "get">) {
  const category = params.get("fromCategory");
  if (category) return `/materials/category/?id=${encodeURIComponent(category)}`;
  return `/materials/?${articleParams(readFilters(params))}`;
}
