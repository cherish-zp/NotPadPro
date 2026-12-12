// @vitest-environment happy-dom
// 侧栏内容面板 FilePanel（便签列表 NotesPanel + 文件树 FileTreePanel）的「星夜流心」接入测试。
//
// 两类断言并重：
//   1) 星夜皮肤：头部图标按钮挂 sf-icon-btn + 点击光波、搜索框挂 sf-input、文件树行挂 sf-item，
//      当前激活标签对应的文件行再加 sf-selected / sf-flow-line / sf-flow-border；
//      强调色按钮上的文字改用实色 var(--bg-solid, …)；
//   2) 非星夜皮肤（默认 / 少女粉）：零改动——没有任何 sf- 类，内联样式与悬停脚本与改造前逐项一致。
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as PropertySymbol from "happy-dom/lib/PropertySymbol.js";
import NotesPanel, { FileTreePanel } from "./FilePanel";
import { useSettingsStore } from "@/store/settingsStore";
import { useEditorStore } from "@/store/editorStore";
import { useTabStore } from "@/store/tabStore";
import type { Tab } from "@/types";

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));
// FilePanel 通过动态 import("@tauri-apps/api/core") 调 invoke：替身掉，文件树目录内容由此提供
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invokeMock(...args) }));

// React 19 要求在 act 环境中显式标记
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * happy-dom 解析含 var() 的简写属性时会丢信息（border: 1px solid var(--border) 会被拆成值全是
 * var(--border) 的 longhand；悬停脚本二次赋值后读到的还是旧值），直接读 CSSOM 核对不了
 * 「组件到底写了什么」。这里改为记录每一次写入内联 style 的原始字符串：
 * React 的 style 属性与悬停脚本（e.currentTarget.style.xxx = ...）最终都经过 setProperty，
 * 所属元素挂在声明对象的内部键上。
 */
const rawWrites = new WeakMap<HTMLElement, Map<string, string>>();
const originalSetProperty = CSSStyleDeclaration.prototype.setProperty;
CSSStyleDeclaration.prototype.setProperty = function (name, value, priority) {
  const element = (this as unknown as Record<symbol, HTMLElement | null>)[PropertySymbol.element];
  if (element) {
    let map = rawWrites.get(element);
    if (!map) rawWrites.set(element, (map = new Map()));
    const text = String(value).trim();
    if (text) map.set(name, text);
    else map.delete(name);
  }
  return originalSetProperty.call(this, name, value, priority);
};

/** 元素内联样式的逻辑快照：{ 属性名(连字符): 最后一次写入的原始值 }；没写的属性不出现 */
function rawStyle(el: HTMLElement): Record<string, string> {
  return Object.fromEntries(rawWrites.get(el) ?? []);
}

type Skin = "starryFlow" | "default" | "pink";

const ROOT = "/Users/me/star-proj";

/** 目录路径 → 目录项（list_directory 的返回） */
const DIRS: Record<string, Array<{ name: string; path: string; is_dir: boolean }>> = {
  [ROOT]: [
    { name: "src", path: `${ROOT}/src`, is_dir: true },
    { name: "a.ts", path: `${ROOT}/a.ts`, is_dir: false },
    { name: "b.ts", path: `${ROOT}/b.ts`, is_dir: false },
  ],
  [`${ROOT}/src`]: [{ name: "c.ts", path: `${ROOT}/src/c.ts`, is_dir: false }],
};

/** 改造前面板头部小图标按钮（24×24）共有的布局内联值 */
const ICON_BUTTON_LAYOUT = {
  display: "flex",
  "align-items": "center",
  "justify-content": "center",
  width: "24px",
  height: "24px",
  "border-radius": "6px",
  cursor: "pointer",
};

/** 改造前搜索输入框与皮肤无关的内联值 */
const INPUT_LAYOUT = {
  width: "100%",
  padding: "4px 8px",
  "font-size": "12px",
  "border-radius": "6px",
  outline: "none",
};

/** 文件树行的左内边距按深度缩进（每层 16px） */
const rowPadding = (depth: number) => `3px 8px 3px ${8 + depth * 16}px`;

/** 改造前文件树行与皮肤 / 选中态无关的内联值 */
const ROW_LAYOUT = (depth: number) => ({
  display: "flex",
  "align-items": "center",
  gap: "4px",
  padding: rowPadding(depth),
  "font-size": "13px",
  cursor: "pointer",
  "border-radius": "4px",
  outline: "none",
  "outline-offset": "-1px",
});

/** 与 sf- 工具类职责重叠的属性：星夜皮肤下组件不能再写这些内联值（内联优先级高于类） */
const CLASS_OWNED_PROPS = ["color", "background", "border", "transition", "box-shadow", "filter", "transform"];

let host: HTMLDivElement;
let root: Root | null = null;

const noop = () => {};
const classesOf = (el: Element) => Array.from(el.classList);
const propNames = (el: HTMLElement) => Object.keys(rawStyle(el));

function setSkin(skin: Skin) {
  act(() => {
    useSettingsStore.setState({ skin });
  });
}

function makeTab(overrides: Partial<Tab> = {}): Tab {
  return {
    id: "tab-x",
    name: "a.ts",
    content: "",
    language: "typescript",
    encoding: "UTF-8",
    lineEnding: "LF",
    indentSize: 2,
    indentType: "spaces",
    dirty: false,
    createdAt: 0,
    ...overrides,
  };
}

/** 等动态 import + invoke 的 promise 链全部落定 */
async function settle() {
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function unmount() {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
}

/** 挂载面板前先卸载上一个：文件树实例若跨用例残留，会继续订阅 store 并与新实例并发加载 */
async function mountPanel(panel: "notes" | "tree"): Promise<HTMLElement> {
  unmount();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(panel === "notes" ? <NotesPanel /> : <FileTreePanel />);
  });
  await settle();
  return host;
}

const byTitle = (c: HTMLElement, title: string) => c.querySelector(`[title="${title}"]`) as HTMLElement;
const byText = (c: HTMLElement, tag: string, text: string) =>
  Array.from(c.querySelectorAll(tag)).find((el) => el.textContent === text) as HTMLElement | undefined;

/** 文件树行：按节点名找（行的直接文本就是节点名） */
function rowOf(c: HTMLElement, name: string): HTMLElement {
  const label = Array.from(c.querySelectorAll("span")).find((s) => s.textContent === name);
  expect(label, `未找到节点 ${name}`).toBeTruthy();
  return label!.parentElement as HTMLElement;
}

/** 容器内所有元素上的 sf- 前缀类（「非星夜零残留」断言用） */
function starryClasses(c: HTMLElement): string[] {
  return Array.from(c.querySelectorAll("*")).flatMap(classesOf).filter((cls) => cls.startsWith("sf-"));
}

/** React 的 onMouseEnter 由原生 mouseover 合成（relatedTarget 为空 = 从窗口外移入），需冒泡到根容器 */
function enter(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: null }));
  });
}

/** React 的 onMouseLeave 由原生 mouseout 合成 */
function leave(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: null }));
  });
}

function press(el: Element, button: number) {
  act(() => {
    el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button, clientX: 12, clientY: 12 }));
  });
}

function click(el: Element) {
  act(() => {
    (el as HTMLElement).click();
  });
}

/** 两个文件标签：a.ts（当前激活）与 b.ts */
function seedTabs() {
  useTabStore.setState({
    tabs: [
      makeTab({ id: "tab-a", name: "a.ts", filePath: `${ROOT}/a.ts` }),
      makeTab({ id: "tab-b", name: "b.ts", filePath: `${ROOT}/b.ts` }),
    ],
    activeTabId: "tab-a",
    hydrated: true,
  });
}

beforeEach(() => {
  invokeMock.mockReset();
  invokeMock.mockImplementation(async (cmd: string, args?: { path?: string }) => {
    if (cmd === "list_directory") return DIRS[args?.path ?? ""] ?? [];
    return null;
  });
  // store 是模块级单例：store 默认皮肤就是星夜流心，这里显式归位，测试内再按需切换
  useSettingsStore.setState({ skin: "starryFlow" });
  useEditorStore.setState({ openFolders: [] });
  useTabStore.setState({ tabs: [], activeTabId: null });
  localStorage.removeItem("npp-show-hidden");
});

afterEach(unmount);

describe("NotesPanel · 星夜流心", () => {
  it("头部搜索 / 新建按钮：挂 sf-icon-btn + aria-label + 光波层；不写会盖掉类样式的内联值；按下产生光波", () => {
    setSkin("starryFlow");
    return mountPanel("notes").then((c) => {
      const search = byTitle(c, "搜索便签");
      const add = byTitle(c, "新建（下拉选择类型）");
      for (const b of [search, add]) {
        expect(classesOf(b), b.title).toEqual(["sf-icon-btn"]);
        expect(b.getAttribute("aria-label"), b.title).toBe(b.title);
        expect(Array.from(b.children).some((ch) => classesOf(ch).includes("sf-ripple-host")), b.title).toBe(true);
        for (const p of CLASS_OWNED_PROPS) expect(propNames(b), `${b.title} 不应内联 ${p}`).not.toContain(p);
        expect(rawStyle(b), b.title).toEqual(ICON_BUTTON_LAYOUT);
      }
      expect(c.querySelectorAll(".sf-ripple")).toHaveLength(0);
      press(add, 0);
      expect(add.querySelectorAll(".sf-ripple")).toHaveLength(1);
    });
  });

  it("悬停 / 移出不再由脚本改内联样式", () => {
    setSkin("starryFlow");
    return mountPanel("notes").then((c) => {
      const add = byTitle(c, "新建（下拉选择类型）");
      const before = rawStyle(add);
      enter(add);
      leave(add);
      expect(rawStyle(add)).toEqual(before);
    });
  });

  it("搜索开关打开后：按钮加 sf-active，输入框挂 sf-input 且不写内联 background / border / color；再点一次收起", () => {
    setSkin("starryFlow");
    return mountPanel("notes").then(async (c) => {
      const search = byTitle(c, "搜索便签");
      click(search);
      expect(classesOf(search)).toEqual(["sf-icon-btn", "sf-active"]);
      const input = c.querySelector("input") as HTMLElement;
      expect(input.getAttribute("class")).toBe("sf-input");
      expect(rawStyle(input)).toEqual(INPUT_LAYOUT);
      for (const p of CLASS_OWNED_PROPS) expect(propNames(input), `输入框不应内联 ${p}`).not.toContain(p);

      click(search);
      expect(classesOf(search)).toEqual(["sf-icon-btn"]);
      // 过滤框现为常驻（Porcelain），开关只切换高亮
      expect(c.querySelector("input")).not.toBeNull();
    });
  });

  it("列表里的便签行接到 TabItem 的星夜样式：每行 sf-item，当前便签再加选中态", async () => {
    setSkin("starryFlow");
    seedTabs();
    const c = await mountPanel("notes");
    const rows = Array.from(c.querySelectorAll(".sf-item")) as HTMLElement[];
    expect(rows).toHaveLength(2);
    expect(classesOf(rows[0])).toEqual(["sf-item", "sf-selected", "sf-flow-line", "sf-flow-border"]);
    expect(rows[0].getAttribute("aria-selected")).toBe("true");
    expect(classesOf(rows[1])).toEqual(["sf-item"]);
  });
});

describe.each(["default", "pink"] as const)("NotesPanel · 非星夜皮肤（%s）零改动", (skin) => {
  it("没有任何 sf- 类与无障碍属性；按钮保留内联 color / background 与悬停脚本；按下不产生光波", async () => {
    setSkin(skin);
    const c = await mountPanel("notes");
    expect(starryClasses(c)).toEqual([]);
    // 无障碍属性是星夜下才补的：其它皮肤的 DOM 与改造前完全一致
    expect(c.querySelector("[aria-label]")).toBeNull();
    const search = byTitle(c, "搜索便签");
    const add = byTitle(c, "新建（下拉选择类型）");
    // 普通按钮：初始透明底 + 次要文字色
    expect(rawStyle(add)).toEqual({ ...ICON_BUTTON_LAYOUT, color: "var(--text-secondary)", background: "transparent" });
    // 开关按钮（关闭态）与之相同
    expect(rawStyle(search)).toEqual({ ...ICON_BUTTON_LAYOUT, color: "var(--text-secondary)", background: "transparent" });

    enter(search);
    expect(rawStyle(search)).toMatchObject({ background: "var(--bg-hover)" });
    leave(search);
    expect(rawStyle(search)).toMatchObject({ background: "transparent" });

    press(add, 0);
    expect(c.querySelector(".sf-ripple")).toBeNull();
  });

  it("搜索开关打开后：按钮内联 accent + bg-hover 且移出不还原；输入框保持 bg-primary 底 + 1px var(--border) 边框", async () => {
    setSkin(skin);
    const c = await mountPanel("notes");
    const search = byTitle(c, "搜索便签");
    click(search);
    expect(search.getAttribute("class")).toBeNull();
    expect(rawStyle(search)).toMatchObject({ color: "var(--accent)", background: "var(--bg-hover)" });
    enter(search);
    leave(search);
    expect(rawStyle(search)).toMatchObject({ background: "var(--bg-hover)" });

    const input = c.querySelector("input") as HTMLElement;
    expect(input.getAttribute("class")).toBeNull();
    expect(rawStyle(input)).toEqual({
      ...INPUT_LAYOUT,
      background: "var(--bg-primary)",
      border: "1px solid var(--border)",
      color: "var(--text-primary)",
    });
    expect(starryClasses(c)).toEqual([]);
  });
});

describe("FileTreePanel · 星夜流心", () => {
  it("头部按钮（搜索文件 / 显示隐藏文件 / 打开文件夹）：sf-icon-btn + aria-label + 光波层，不写冲突内联值；开关打开后加 sf-active", async () => {
    setSkin("starryFlow");
    // 文件树的搜索框只在打开了文件夹（树里有节点）时才渲染
    useEditorStore.setState({ openFolders: [ROOT] });
    const c = await mountPanel("tree");
    const search = byTitle(c, "搜索文件");
    const hidden = byTitle(c, "显示隐藏文件");
    const open = byTitle(c, "打开文件夹");
    for (const b of [search, hidden, open]) {
      expect(classesOf(b), b.title).toEqual(["sf-icon-btn"]);
      expect(b.getAttribute("aria-label"), b.title).toBe(b.title);
      expect(Array.from(b.children).some((ch) => classesOf(ch).includes("sf-ripple-host")), b.title).toBe(true);
      for (const p of CLASS_OWNED_PROPS) expect(propNames(b), `${b.title} 不应内联 ${p}`).not.toContain(p);
      expect(rawStyle(b), b.title).toEqual(ICON_BUTTON_LAYOUT);
    }

    click(hidden);
    expect(classesOf(hidden)).toEqual(["sf-icon-btn", "sf-active"]);
    expect(hidden.getAttribute("aria-label")).toBe("隐藏以点开头的文件");

    click(search);
    expect(classesOf(search)).toEqual(["sf-icon-btn", "sf-active"]);
    const input = c.querySelector("input") as HTMLElement;
    expect(input.getAttribute("class")).toBe("sf-input");
    expect(rawStyle(input)).toEqual(INPUT_LAYOUT);
  });

  it("文件树行：每行挂 sf-item 且不写内联 color；当前激活标签对应的文件行再加 sf-selected sf-flow-line sf-flow-border，并成为圆角裁切的定位上下文", async () => {
    setSkin("starryFlow");
    seedTabs();
    useEditorStore.setState({ openFolders: [ROOT] });
    const c = await mountPanel("tree");

    const fileA = rowOf(c, "a.ts");
    expect(classesOf(fileA)).toEqual(["sf-item", "sf-selected", "sf-flow-line", "sf-flow-border"]);
    expect(rawStyle(fileA)).toEqual({
      ...ROW_LAYOUT(1),
      position: "relative",
      overflow: "hidden",
    });

    // 其它文件行只有 sf-item
    expect(classesOf(rowOf(c, "b.ts"))).toEqual(["sf-item"]);
    // 文件夹行同样是列表条目
    expect(classesOf(rowOf(c, "star-proj"))).toEqual(["sf-item"]);
    expect(classesOf(rowOf(c, "src"))).toEqual(["sf-item"]);
    for (const name of ["b.ts", "star-proj", "src"]) {
      expect(rawStyle(rowOf(c, name)), name).not.toHaveProperty("color");
    }
  });

  it("切换激活标签：选中态跟着走到新的文件行；关闭该标签后不再有选中行", async () => {
    setSkin("starryFlow");
    seedTabs();
    useEditorStore.setState({ openFolders: [ROOT] });
    const c = await mountPanel("tree");

    act(() => {
      useTabStore.setState({ activeTabId: "tab-b" });
    });
    expect(classesOf(rowOf(c, "a.ts"))).toEqual(["sf-item"]);
    expect(classesOf(rowOf(c, "b.ts"))).toEqual(["sf-item", "sf-selected", "sf-flow-line", "sf-flow-border"]);

    act(() => {
      useTabStore.setState({ tabs: [], activeTabId: null });
    });
    expect(c.querySelectorAll(".sf-selected")).toHaveLength(0);
  });

  it("展开子目录后，嵌套的子行同样挂 sf-item（递归渲染的行不漏）", async () => {
    setSkin("starryFlow");
    useTabStore.setState({
      tabs: [makeTab({ id: "tab-c", name: "c.ts", filePath: `${ROOT}/src/c.ts` })],
      activeTabId: "tab-c",
    });
    useEditorStore.setState({ openFolders: [ROOT] });
    const c = await mountPanel("tree");
    expect(byText(c, "span", "c.ts")).toBeUndefined();

    click(rowOf(c, "src"));
    await settle();
    expect(classesOf(rowOf(c, "c.ts"))).toEqual(["sf-item", "sf-selected", "sf-flow-line", "sf-flow-border"]);
  });

  it("行悬停 / 移出不再由脚本改内联底色（.sf-item:hover 负责）", async () => {
    setSkin("starryFlow");
    useEditorStore.setState({ openFolders: [ROOT] });
    const c = await mountPanel("tree");
    const row = rowOf(c, "b.ts");
    const before = rawStyle(row);
    enter(row);
    expect(rawStyle(row)).toEqual(before);
    leave(row);
    expect(rawStyle(row)).toEqual(before);
  });

  it("空状态「打开文件夹」与删除确认框的按钮：强调色上的文字用实色 var(--bg-solid, …)，取消按钮不变", async () => {
    setSkin("starryFlow");
    const c = await mountPanel("tree"); // 未打开文件夹 → 空状态
    const emptyOpen = byText(c, "button", "打开文件夹");
    expect(emptyOpen).toBeTruthy();
    expect(rawStyle(emptyOpen!)).toMatchObject({
      background: "var(--accent)",
      color: "var(--bg-solid, #fff)",
    });

    // 右键文件 → 菜单（portal 到 body）→ 删除文件 → 确认框
    act(() => {
      useEditorStore.setState({ openFolders: [ROOT] });
    });
    await settle();
    act(() => {
      rowOf(c, "a.ts").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 10, clientY: 10 }));
    });
    const deleteItem = byText(document.body as unknown as HTMLElement, "button", "删除文件");
    expect(deleteItem).toBeTruthy();
    click(deleteItem!);
    expect(rawStyle(byText(c, "button", "删除")!)).toMatchObject({
      background: "var(--error)",
      color: "var(--bg-solid, #fff)",
    });
    expect(rawStyle(byText(c, "button", "取消")!)).toMatchObject({
      background: "var(--bg-hover)",
      color: "var(--text-primary)",
    });
  });
});

describe.each(["default", "pink"] as const)("FileTreePanel · 非星夜皮肤（%s）零改动", (skin) => {
  it("没有任何 sf- 类；头部按钮保留内联样式与悬停脚本；输入框保持原内联", async () => {
    setSkin(skin);
    // 文件树的搜索框只在打开了文件夹（树里有节点）时才渲染
    useEditorStore.setState({ openFolders: [ROOT] });
    const c = await mountPanel("tree");
    expect(starryClasses(c)).toEqual([]);
    const search = byTitle(c, "搜索文件");
    expect(rawStyle(search)).toEqual({ ...ICON_BUTTON_LAYOUT, color: "var(--text-secondary)", background: "transparent" });
    enter(search);
    expect(rawStyle(search)).toMatchObject({ background: "var(--bg-hover)" });
    leave(search);
    expect(rawStyle(search)).toMatchObject({ background: "transparent" });

    click(search);
    const input = c.querySelector("input") as HTMLElement;
    expect(input.getAttribute("class")).toBeNull();
    expect(rawStyle(input)).toEqual({
      ...INPUT_LAYOUT,
      background: "var(--bg-primary)",
      border: "1px solid var(--border)",
      color: "var(--text-primary)",
    });
    expect(starryClasses(c)).toEqual([]);
  });

  it("行保持原内联样式与悬停脚本（悬停 → var(--bg-hover)，移出 → none）；即使有匹配的激活标签也不加任何类", async () => {
    setSkin(skin);
    seedTabs();
    useEditorStore.setState({ openFolders: [ROOT] });
    const c = await mountPanel("tree");
    const row = rowOf(c, "a.ts");
    expect(row.getAttribute("class")).toBeNull();
    expect(rawStyle(row)).toEqual({ ...ROW_LAYOUT(1), color: "var(--text-primary)" });
    enter(row);
    expect(rawStyle(row)).toMatchObject({ background: "var(--bg-hover)" });
    leave(row);
    expect(rawStyle(row)).toMatchObject({ background: "none" });
    expect(starryClasses(c)).toEqual([]);
  });

  it("强调色 / 危险色按钮上的文字写作 var(--bg-solid, #fff)：本皮肤未定义 --bg-solid，回落为原来的 #fff", async () => {
    setSkin(skin);
    const c = await mountPanel("tree");
    const emptyOpen = byText(c, "button", "打开文件夹");
    expect(rawStyle(emptyOpen!)).toMatchObject({ background: "var(--accent)", color: "var(--bg-solid, #fff)" });
  });
});

describe("约束 2 的回落前提：--bg-solid 只在星夜流心作用域内定义", () => {
  it("index.css 不定义 --bg-solid；starryFlow.css 中定义它的规则都限定在 .skin-starry-flow 下", () => {
    // happy-dom 环境下的全局 URL 不是 Node 的 URL，读文件要显式用 node:url 的
    const indexCss = readFileSync(new NodeURL("../../index.css", import.meta.url), "utf8");
    const skinCss = readFileSync(new NodeURL("../../skins/starryFlow.css", import.meta.url), "utf8");
    expect(indexCss).not.toMatch(/--bg-solid\s*:/);
    // 逐个取最内层规则块：声明了 --bg-solid 的选择器必须带 .skin-starry-flow
    const defining = Array.from(skinCss.matchAll(/([^{}]+)\{([^{}]*)\}/g))
      .filter((m) => /--bg-solid\s*:/.test(m[2]))
      .map((m) => m[1].trim());
    expect(defining.length).toBeGreaterThan(0);
    for (const selector of defining) expect(selector).toContain(".skin-starry-flow");
  });
});

describe("FilePanel · 与样式表的契约", () => {
  it("星夜下挂的每个 sf- 类都在 starryFlow.css 里有定义，且限定在 .skin-starry-flow 作用域内", async () => {
    setSkin("starryFlow");
    seedTabs();
    useEditorStore.setState({ openFolders: [ROOT] });
    const emitted = new Set<string>();
    for (const panel of ["tree", "notes"] as const) {
      const c = await mountPanel(panel);
      // 搜索框只在展开搜索后才渲染
      click(byTitle(c, panel === "tree" ? "搜索文件" : "搜索便签"));
      for (const el of c.querySelectorAll("*")) {
        for (const cls of classesOf(el)) if (cls.startsWith("sf-")) emitted.add(cls);
      }
    }
    expect([...emitted].sort()).toEqual(
      expect.arrayContaining([
        "sf-icon-btn",
        "sf-input",
        "sf-item",
        "sf-selected",
        "sf-flow-line",
        "sf-flow-border",
        "sf-ripple-host",
      ])
    );
    // happy-dom 环境下的全局 URL 不是 Node 的 URL，读文件要显式用 node:url 的
    const skinCss = readFileSync(new NodeURL("../../skins/starryFlow.css", import.meta.url), "utf8");
    for (const cls of emitted) {
      expect(skinCss, `${cls} 未在样式表中定义`).toMatch(new RegExp(`\\.skin-starry-flow \\.${cls}(?![\\w-])`));
    }
  });
});

describe("FilePanel · 换肤往返不留残留", () => {
  it("星夜 → 默认 → 星夜：类随皮肤增删，切回默认后行的悬停脚本恢复生效", async () => {
    setSkin("starryFlow");
    seedTabs();
    useEditorStore.setState({ openFolders: [ROOT] });
    const c = await mountPanel("tree");
    const fileA = rowOf(c, "a.ts");
    const fileB = rowOf(c, "b.ts");
    const search = byTitle(c, "搜索文件");
    expect(classesOf(fileA)).toEqual(["sf-item", "sf-selected", "sf-flow-line", "sf-flow-border"]);

    setSkin("default");
    expect(starryClasses(c)).toEqual([]);
    expect(propNames(fileB)).not.toContain("overflow");
    enter(fileB);
    expect(rawStyle(fileB)).toMatchObject({ background: "var(--bg-hover)" });
    leave(fileB);
    expect(rawStyle(fileB)).toMatchObject({ background: "none" });
    // 头部按钮：悬停脚本留下 background:transparent / color:var(--text-secondary)
    enter(search);
    leave(search);
    expect(rawStyle(search)).toMatchObject({ background: "transparent", color: "var(--text-secondary)" });

    setSkin("starryFlow");
    expect(classesOf(fileA)).toEqual(["sf-item", "sf-selected", "sf-flow-line", "sf-flow-border"]);
    // 切到星夜后，默认皮肤期间脚本写进 DOM 的内联底色已被清掉
    //（行的 background 不在 React 的 style 里，不会被 React 的 diff 清掉，组件自己清）
    expect(propNames(fileB)).not.toContain("background");
    expect(propNames(search)).not.toContain("background");
    expect(propNames(search)).not.toContain("color");
  });
});

describe("FilePanel · 非星夜金样（与改造前逐字节一致）", () => {
  /**
   * 非星夜皮肤下的两份记录合并后的 SHA-256：
   *   1) DOM 序列化结果 —— 结构、属性、文案（右键菜单经 portal 渲染到 body，一并计入）；
   *   2) 内联样式「逻辑值」—— 每个元素每个属性最后一次写入的原始值。必须单独记这一份：
   *      happy-dom 的序列化会弄丢含 var() 的简写（border: 1px solid var(--border) 被拆得只剩颜色）。
   * 约束 2（实色按钮上的文字改写为 var(--bg-solid, #fff)）是唯一允许的差异——其它皮肤下
   * --bg-solid 未定义、计算值不变——比对前先还原成改造前的写法。
   * 若确实要有意改动 FilePanel 在非星夜皮肤下的 DOM：同步修改实现后执行
   *   npx vitest run src/components/FileTree/FilePanel.starry.dom.test.tsx -u
   * 更新基线，并人工确认 diff 只包含预期的状态。
   */
  function digest(root: HTMLElement, portal?: Element | null): string {
    const logic = [root, ...root.querySelectorAll<HTMLElement>("*")]
      .map((el) => `${el.tagName}[${Object.entries(rawStyle(el)).map(([k, v]) => `${k}:${v}`).join(";")}]`)
      .join("\n");
    const text = `${root.innerHTML}\n${logic}${portal ? `\n${portal.outerHTML}` : ""}`.replace(
      /var\(--bg-solid,\s*#fff\)/gi,
      "#fff"
    );
    return createHash("sha256").update(text).digest("hex");
  }

  /** 最近一次经 portal 渲染到 body 的浮层（右键菜单） */
  const portal = () => document.body.lastElementChild;

  /** React 受控 input 的测试辅助：用原生 value setter 绕过 React 劫持，再派发 input 事件 */
  async function setInput(input: HTMLElement | null, value: string) {
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
      setter.call(input, value);
      input!.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  const contextMenuOn = (el: Element) =>
    act(() => {
      el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 12, clientY: 34 }));
    });

  /** 采集非星夜皮肤下便签列表与文件树的全部状态 */
  async function collectGolden(): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    // 每轮采集都从干净状态开始：卸载上一轮的面板（改 store 不能在 act 之外触发组件更新），
    // 并清掉持久化的「显示隐藏文件」开关
    unmount();
    localStorage.removeItem("npp-show-hidden");
    // 置顶 + 自定义色 + 未保存 / 当前便签 / 关联磁盘文件的便签（三者之间出现置顶区分隔线）
    const tabs = [
      makeTab({ id: "g1", name: "置顶笔记.md", filePath: "/Users/me/notes/置顶笔记.md", color: "#f38ba8", pinned: true, pinnedAt: 1, dirty: true }),
      makeTab({ id: "g2", name: "需求梳理", content: "x" }),
      makeTab({ id: "g3", name: "demo.ts", filePath: "/Users/me/proj/demo.ts" }),
    ];

    // ── 便签列表 ──
    useEditorStore.setState({ openFolders: [] });
    useTabStore.setState({ tabs, activeTabId: "g2" });
    let c = await mountPanel("notes");
    const noteRows = () => Array.from(c.querySelectorAll<HTMLElement>("[data-tab-index]"));
    out.notesList = digest(c);
    enter(noteRows()[0]); out.notesRowHover = digest(c);
    leave(noteRows()[0]); out.notesRowLeave = digest(c);
    // 当前便签的关闭按钮常显：悬停 / 移出
    const close = noteRows()[1].querySelector("button") as HTMLElement;
    enter(close); out.notesCloseHover = digest(c);
    leave(close); out.notesCloseLeave = digest(c);

    click(byTitle(c, "搜索便签")); out.notesSearchOpen = digest(c);
    await setInput(c.querySelector("input"), "笔记"); out.notesSearchTyped = digest(c);
    await setInput(c.querySelector("input"), "zzz"); out.notesSearchNoMatch = digest(c);

    c = await mountPanel("notes");
    contextMenuOn(noteRows()[0]); out.notesContextMenu = digest(c, portal());

    unmount();
    useTabStore.setState({ tabs: [], activeTabId: null });
    c = await mountPanel("notes");
    out.notesEmpty = digest(c);

    // ── 文件树 ──
    unmount();
    useTabStore.setState({ tabs, activeTabId: "g3" });
    c = await mountPanel("tree");
    out.treeEmpty = digest(c);

    unmount();
    useEditorStore.setState({ openFolders: [ROOT] });
    c = await mountPanel("tree");
    out.treeLoaded = digest(c);
    click(rowOf(c, "src")); await settle(); out.treeExpanded = digest(c);
    enter(rowOf(c, "a.ts")); out.treeRowHover = digest(c);
    leave(rowOf(c, "a.ts")); out.treeRowLeave = digest(c);
    click(byTitle(c, "搜索文件")); out.treeSearchOpen = digest(c);
    await setInput(c.querySelector("input"), "c.ts"); out.treeSearchTyped = digest(c);
    click(byTitle(c, "搜索文件"));
    click(byTitle(c, "显示隐藏文件")); out.treeHiddenOn = digest(c);

    contextMenuOn(rowOf(c, "a.ts")); out.treeContextMenu = digest(c, portal());
    click(byText(document.body as unknown as HTMLElement, "button", "删除文件")!);
    out.treeConfirmDelete = digest(c);
    return out;
  }

  it("默认 / 少女粉下各状态的 DOM 与内联样式逻辑值，与改造前基线一致，且两套皮肤完全相同", async () => {
    setSkin("default");
    const base = await collectGolden();
    setSkin("pink");
    expect(await collectGolden()).toEqual(base);
    expect(base).toMatchInlineSnapshot(`
      {
        "notesCloseHover": "23300b87dbffbbc994785348c48dfc30edb3727bc1213bb86039ca39855313d5",
        "notesCloseLeave": "3d26577a5e24eb6715c06ab537b838c9809e4ca52c3c2ed2d56223e968af8e8e",
        "notesContextMenu": "f8ad8590868bbe07ec51e6ba643354285fda4d399b672f31254b08eb766859d3",
        "notesEmpty": "f255476707a5943e797704e4c9a72bbb6aa281ec1db679836929cf5f118ac37f",
        "notesList": "82b24e8b910bc2aa39b0f7bd45b95b27eeab23c9ed7a2d12c06595ad9bec913f",
        "notesRowHover": "79675269fc281ed066516b4e995bdc32feee13fc4682b631382f43c2767f3510",
        "notesRowLeave": "40def5ea771e94ea4a3f5e472e9052f5beca849d7671360e989764bc8054a0c2",
        "notesSearchNoMatch": "154d4275c06b004b088acb34963d418fb666976ecb27d884663789ef7802684d",
        "notesSearchOpen": "ea4a1d8b4f55c3d91c4df6800e892e113ef23ed2d8d7daf23eedf9f840df8dba",
        "notesSearchTyped": "f602b896901f3d4303640d11fb7ec3deb28cfb2671dff96d148d8a6884a0233a",
        "treeConfirmDelete": "386c34d284f5e89b41d92a87b4c0a82697f72dbf30ddfe5fa8e60cbdf8b9a5e4",
        "treeContextMenu": "c56057b3337699cc8bc411f474cec4a76c7741841da646c65ff517057a9e97f0",
        "treeEmpty": "bb18b66be0f04b6539370eec82b4dc943a288bc4e1c6aacfc46f8ae9f6a7f73c",
        "treeExpanded": "727e237fca50d96db61050a48d10e571c862dc33933b4878bf662450b497e0f2",
        "treeHiddenOn": "5e18e4386284d341329960cbf066068f2f7f131817220d04c159b9814d11ff79",
        "treeLoaded": "9e85efdf0872f025ac4c4fcdb7a937eeef08d5b01e08ce906250502f82b76c72",
        "treeRowHover": "474426c9a2ba9e549db91b649ba2e646ce565127dbb02b25abd5c42fc7da7698",
        "treeRowLeave": "73bda42b074fbca820ea7eab509188a2eb0c0158517ba2872e0f38265fe00f7e",
        "treeSearchOpen": "a3ea404c36811cf25cf759bd0308f496bebe38d98a31ba7c76ba896032d85d19",
        "treeSearchTyped": "25376097c68a11294cfc65650916db8c2316bc86d6efc9242bcf6660f5aeee18",
      }
    `);
  });
});
