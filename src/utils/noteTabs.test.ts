import { describe, expect, it } from "vitest";
import { isHttpTab, noteTabEntries } from "./noteTabs";
import type { Tab } from "@/types";

function tab(partial: Partial<Tab>): Tab {
  return {
    id: partial.id ?? Math.random().toString(),
    name: partial.name ?? "n",
    kind: partial.kind,
    content: "",
    language: "plaintext",
    encoding: "UTF-8",
    lineEnding: "LF",
    indentSize: 2,
    indentType: "spaces",
    dirty: false,
    createdAt: 1,
    ...partial,
  } as Tab;
}

describe("noteTabEntries（便签列表 = 全部 tab 减去 HTTP 请求文件）", () => {
  it("isHttpTab：kind http 为 true，file/undefined 为 false", () => {
    expect(isHttpTab({ kind: "http" })).toBe(true);
    expect(isHttpTab({ kind: "file" })).toBe(false);
    expect(isHttpTab({})).toBe(false);
  });

  it("noteTabEntries 过滤 http tab 并保留原 store 索引", () => {
    const tabs = [
      tab({ id: "a", name: "便签一" }),
      tab({ id: "h1", name: "req.http", kind: "http" }),
      tab({ id: "b", name: "便签二", pinned: true }),
      tab({ id: "h2", name: "req2.rest", kind: "http" }),
      tab({ id: "c", name: "便签三" }),
    ];
    const entries = noteTabEntries(tabs);
    expect(entries.map((e) => e.tab.id)).toEqual(["a", "b", "c"]);
    // storeIndex 指向原数组位置（拖拽 reorderTabs 需要全量索引）
    expect(entries.map((e) => e.storeIndex)).toEqual([0, 2, 4]);
  });

  it("全部是 http tab：entries 为空（便签列表空，编辑器仍显示 http 文件）", () => {
    expect(noteTabEntries([tab({ id: "h", kind: "http" })])).toEqual([]);
  });
});
