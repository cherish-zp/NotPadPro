import type { Tab } from "@/types";

/** 是否 HTTP 请求文件 tab（kind === "http"，不进便签列表） */
export function isHttpTab(t: Pick<Tab, "kind">): boolean {
  return t.kind === "http";
}

export interface NoteTabEntry<T> {
  tab: T;
  /** 该 tab 在 store 全量 tabs 数组中的索引（拖拽 reorderTabs 需要全量索引） */
  storeIndex: number;
}

/**
 * 便签列表条目：全部 tabs 减去 HTTP 请求文件（kind === "http"），保序。
 * HTTP 请求文件独立于便签管理——只在 HTTP 面板的文件树中出现与打开。
 */
export function noteTabEntries<T extends Pick<Tab, "kind">>(tabs: T[]): NoteTabEntry<T>[] {
  const entries: NoteTabEntry<T>[] = [];
  tabs.forEach((tab, storeIndex) => {
    if (!isHttpTab(tab)) entries.push({ tab, storeIndex });
  });
  return entries;
}
