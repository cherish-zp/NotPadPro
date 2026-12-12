// @vitest-environment happy-dom
// 浮层 / 菜单 / 下拉 / 搜索命令类的「星夜流心」接入测试：
//   Modal、ContextMenu、Dropdown、QuickOpen、GoToLine、CommandPalette、FindReplace
//
// 两类断言并重：
//   1) 星夜皮肤：面板挂 sf-glass-card sf-enter、输入框挂 sf-input、图标按钮挂 sf-icon-btn + 点击光波；
//      同时去掉会盖住类样式的内联值（背景 / 文字色 / 边框 / 阴影 / 毛玻璃 / 进场动画），
//      悬停脚本不挂（内联样式优先级高于类）；遮罩颜色保持不变；
//   2) 非星夜皮肤：零改动——没有任何 sf- 类，内联样式与悬停脚本与改造前逐项一致
//      （逐字节的完整比对见 nonStarryGolden.starry.dom.test.tsx）。
//
// 说明：zustand 的 useStore 在 renderToStaticMarkup 下走 getServerSnapshot（= store 初始状态），
// setState({ skin }) 对静态渲染不可见；皮肤切换一律用 createRoot + act 的客户端渲染来断言。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as PropertySymbol from "happy-dom/lib/PropertySymbol.js";
import CSSPropertyList from "happy-dom/lib/css/declaration/CSSPropertyList.js";
import Modal from "./Modal";
import ContextMenu from "./ContextMenu";
import Dropdown from "./Dropdown";
import QuickOpen from "@/components/Search/QuickOpen";
import GoToLine from "@/components/Search/GoToLine";
import CommandPalette from "@/components/CommandPalette/CommandPalette";
import FindReplace from "@/components/Search/FindReplace";
import { useSettingsStore } from "@/store/settingsStore";
import { useTabStore } from "@/store/tabStore";
import { useEditorStore } from "@/store/editorStore";
import { useSearchStore } from "@/store/searchStore";
import type { SkinId, Tab } from "@/types";

// React 19 要求在 act 环境中显式标记
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// ───────── 内联样式原始写入记录 ─────────
// happy-dom 的 CSSOM 在属性写入 var(...) 之后再写具体值不会更新（悬停脚本「移出还原」读到的仍是旧值），
// 直接读 style 属性核对不了组件到底写了什么。这里记录每一次写入内联 style 的原始字符串
// （React 的 style 属性与悬停脚本最终都经过 setProperty），得到逻辑上的内联样式。
(CSSPropertyList.camelCase as Record<string, string>).WebkitBackdropFilter = "-webkit-backdrop-filter";
(CSSPropertyList.kebabCase as Record<string, string>)["-webkit-backdrop-filter"] = "WebkitBackdropFilter";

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
const propNames = (el: HTMLElement) => Object.keys(rawStyle(el));
const classesOf = (el: Element) => Array.from(el.classList);
function starryClasses(c: HTMLElement): string[] {
  return Array.from(c.querySelectorAll("*")).flatMap(classesOf).filter((cls) => cls.startsWith("sf-"));
}

let host: HTMLElement;
let root: Root | null = null;

function unmount() {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
}

function mount(el: ReactElement): HTMLElement {
  unmount();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(el);
  });
  return host;
}

const noop = () => {};
/** React 的 onMouseEnter 由原生 mouseover 合成（relatedTarget 为空 = 从窗口外移入） */
function enter(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: null }));
  });
}
function leave(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: null }));
  });
}
function click(el: Element) {
  act(() => {
    (el as HTMLElement).click();
  });
}
/** 主键按下（触发点击光波） */
function press(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 20, clientY: 20 }));
  });
}
/** 推进定时器（组件内部有防抖 / 延时聚焦） */
async function tick(ms = 0) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const setSkin = (skin: SkinId) => act(() => { useSettingsStore.setState({ skin }); });
const byTitle = (c: Element, title: string) =>
  [...c.querySelectorAll("button")].find((b) => b.getAttribute("title") === title) as HTMLElement;
const byText = (c: Element, text: string) =>
  [...c.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text) as HTMLElement;

// ───────── 共用断言 ─────────
/** 与 sf- 工具类职责重叠的属性：星夜皮肤下组件不能再写这些内联值（内联优先级高于类） */
const PANEL_OWNED = ["background", "border", "border-color", "box-shadow", "backdrop-filter", "-webkit-backdrop-filter", "animation"];
const INPUT_OWNED = ["background", "border", "border-color", "color", "transition"];
const ICONBTN_OWNED = ["color", "background", "transition", "box-shadow", "filter", "transform"];

/** 浮层卡片：挂 sf-glass-card sf-enter，且不再内联背景 / 边框 / 阴影 / 毛玻璃 / 进场动画 */
function expectGlassCard(el: HTMLElement) {
  expect(classesOf(el)).toEqual(["sf-glass-card", "sf-enter"]);
  for (const p of PANEL_OWNED) expect(propNames(el), `浮层卡片不应内联 ${p}`).not.toContain(p);
}

/** 输入框：挂 sf-input，且不再内联背景 / 边框 / 文字色（聚焦发光由类提供） */
function expectSfInput(el: HTMLElement) {
  expect(classesOf(el)).toEqual(["sf-input"]);
  for (const p of INPUT_OWNED) expect(propNames(el), `输入框不应内联 ${p}`).not.toContain(p);
}

/** 图标按钮：挂 sf-icon-btn（开启态再加 sf-active）、带光波层，且不内联文字色 / 底色 */
function expectIconBtn(el: HTMLElement, active = false) {
  expect(classesOf(el)).toEqual(active ? ["sf-icon-btn", "sf-active"] : ["sf-icon-btn"]);
  for (const p of ICONBTN_OWNED) expect(propNames(el), `图标按钮不应内联 ${p}`).not.toContain(p);
  expect(el.querySelector(":scope > .sf-ripple-host"), "图标按钮应带光波层").not.toBeNull();
}

/** 非星夜皮肤下：整个容器没有任何 sf- 类、没有光波层 */
function expectNoStarry(c: HTMLElement) {
  expect(starryClasses(c)).toEqual([]);
  expect(c.querySelectorAll(".sf-ripple-host, .sf-ripple")).toHaveLength(0);
}

const TABS: Tab[] = [
  {
    id: "t1", name: "便签一.md", filePath: "/tmp/notes/便签一.md",
    content: "hello world\nhello again\nbye", language: "markdown", encoding: "UTF-8",
    lineEnding: "LF", indentSize: 2, indentType: "spaces", dirty: true, createdAt: 1,
  },
  {
    id: "t2", name: "demo.ts", content: "const a = 1;\nhello world\n",
    language: "typescript", encoding: "UTF-8", lineEnding: "LF", indentSize: 4,
    indentType: "tab", dirty: false, createdAt: 2,
  },
];

beforeEach(() => {
  useSettingsStore.setState({ skin: "starryFlow" });
  useTabStore.setState({ tabs: TABS.map((t) => ({ ...t })), activeTabId: "t1" });
  useEditorStore.setState({ quickOpenOpen: false, goToLineOpen: false, commandPaletteOpen: false, editorView: null });
  useSearchStore.setState({ isOpen: false, mode: "find", query: "", replaceQuery: "", caseSensitive: false, useRegex: false });
});

afterEach(unmount);

const MENU_ITEMS = [
  { label: "打开", shortcut: "⌘O", action: noop },
  { label: "禁用项", disabled: true, action: noop },
  { label: "", divider: true, action: noop },
  { label: "删除", danger: true, action: noop },
];
const OPTIONS = [{ value: "a", label: "甲" }, { value: "b", label: "乙" }, { value: "c", label: "丙" }];

describe("Modal", () => {
  it("星夜：面板卡片挂 sf-glass-card sf-enter，去掉内联底色 / 边框 / 阴影 / 进场动画；遮罩保持不变", () => {
    const c = mount(<Modal isOpen onClose={noop} title="标题" showClose><p>内容</p></Modal>);
    const mask = c.firstElementChild as HTMLElement;
    const card = mask.firstElementChild as HTMLElement;
    expectGlassCard(card);
    expect(rawStyle(card)).toEqual({
      "border-radius": "16px",
      width: "100%",
      "max-width": "600px",
      overflow: "hidden",
    });
    // 遮罩：颜色、毛玻璃、淡入动画都不变，也不挂任何类
    expect(classesOf(mask)).toEqual([]);
    expect(rawStyle(mask)).toEqual({
      position: "fixed",
      inset: "0",
      "z-index": "1000",
      display: "flex",
      "align-items": "flex-start",
      "justify-content": "center",
      "padding-top": "12vh",
      background: "rgba(0,0,0,0.55)",
      "backdrop-filter": "blur(8px) saturate(1.1)",
      animation: "fadeIn 180ms cubic-bezier(0.4, 0, 0.2, 1)",
    });
    // 标题栏的底部分隔线仍在
    expect(rawStyle(card.firstElementChild as HTMLElement)["border-bottom"]).toBe("1px solid var(--border)");
  });

  it("星夜：关闭钮挂 sf-icon-btn + 光波层，不挂悬停脚本；按下产生一枚光波", () => {
    const c = mount(<Modal isOpen onClose={noop} title="标题" showClose><p>内容</p></Modal>);
    const closeBtn = c.querySelector("button") as HTMLElement;
    expectIconBtn(closeBtn);
    expect(rawStyle(closeBtn)).toEqual({ padding: "5px", "border-radius": "8px", display: "flex" });
    const before = rawStyle(closeBtn);
    enter(closeBtn);
    expect(rawStyle(closeBtn)).toEqual(before);
    press(closeBtn);
    expect(closeBtn.querySelectorAll(".sf-ripple")).toHaveLength(1);
  });

  it("默认皮肤：没有任何 sf- 类；卡片保留内联底色 / 边框 / 阴影 / 缩放进场，关闭钮悬停脚本照旧", () => {
    setSkin("default");
    const c = mount(<Modal isOpen onClose={noop} title="标题" showClose><p>内容</p></Modal>);
    expectNoStarry(c);
    const card = c.firstElementChild!.firstElementChild as HTMLElement;
    expect(rawStyle(card)).toEqual({
      background: "var(--bg-surface)",
      "border-radius": "16px",
      border: "1px solid var(--border)",
      "box-shadow": "var(--shadow-xl), 0 0 0 1px rgba(255,255,255,0.03)",
      width: "100%",
      "max-width": "600px",
      animation: "scaleIn 200ms cubic-bezier(0.34, 1.56, 0.64, 1)",
      overflow: "hidden",
    });
    const closeBtn = c.querySelector("button") as HTMLElement;
    expect(rawStyle(closeBtn)).toEqual({
      padding: "5px", "border-radius": "8px", display: "flex",
      color: "var(--text-secondary)", transition: "all 150ms",
    });
    enter(closeBtn);
    expect(rawStyle(closeBtn)).toMatchObject({ background: "var(--bg-hover)", color: "var(--text-primary)" });
    leave(closeBtn);
    expect(rawStyle(closeBtn)).toMatchObject({ background: "none", color: "var(--text-secondary)" });
  });

  it("运行中切换皮肤：类与内联值互不残留（含悬停脚本写进内联样式的值）", () => {
    setSkin("default");
    const c = mount(<Modal isOpen onClose={noop} title="标题" showClose><p>内容</p></Modal>);
    enter(c.querySelector("button") as HTMLElement); // 悬停脚本写下底色与文字色
    // 悬停脚本写的 background 不在 React 的 style 里，React 不会在切皮肤时自动清：
    // 组件必须自己保证它不残留（否则会一直盖住 sf-icon-btn 的悬停底色）
    setSkin("starryFlow");
    const card = c.firstElementChild!.firstElementChild as HTMLElement;
    expectGlassCard(card);
    expectIconBtn(card.querySelector("button") as HTMLElement);

    setSkin("default");
    expectNoStarry(c);
    expect(rawStyle(c.querySelector("button") as HTMLElement)).toEqual({
      padding: "5px", "border-radius": "8px", display: "flex",
      color: "var(--text-secondary)", transition: "all 150ms",
    });
  });
});

describe("ContextMenu", () => {
  /** ContextMenu 经 portal 挂到 body：取 body 的最后一个子节点 */
  function mountMenu(skin: SkinId) {
    setSkin(skin);
    mount(<ContextMenu x={10} y={10} onClose={noop} items={MENU_ITEMS} />);
    return document.body.lastElementChild as HTMLElement;
  }

  it("星夜：菜单面板挂 sf-glass-card sf-enter，去掉内联底色 / 边框 / 阴影 / 进场动画；定位与尺寸不变", () => {
    const menu = mountMenu("starryFlow");
    expectGlassCard(menu);
    expect(rawStyle(menu)).toEqual({
      position: "fixed", left: "10px", top: "10px", "z-index": "9999",
      "border-radius": "8px", "min-width": "180px", "max-width": "280px",
      padding: "4px 0", overflow: "hidden",
    });
  });

  it("星夜：菜单项不挂类，悬停仍用 var(--bg-hover)（实色底由面板的 --bg-surface 提供）；禁用项不响应悬停", () => {
    const menu = mountMenu("starryFlow");
    const items = [...menu.querySelectorAll("button")] as HTMLElement[];
    expect(items).toHaveLength(3);
    for (const it of items) expect(classesOf(it)).toEqual([]);
    const base = { display: "flex", "align-items": "center", gap: "8px", width: "100%", padding: "7px 12px", "font-size": "13px", "text-align": "left", "border": "none", transition: "background 0.1s" };
    expect(rawStyle(items[0])).toEqual({ ...base, color: "var(--text-primary)", opacity: "1", cursor: "pointer", background: "none" });
    expect(rawStyle(items[1])).toEqual({ ...base, color: "var(--text-secondary)", opacity: "0.5", cursor: "default", background: "none" });
    expect(rawStyle(items[2])).toEqual({ ...base, color: "var(--error)", opacity: "1", cursor: "pointer", background: "none" });
    enter(items[0]);
    expect(rawStyle(items[0]).background).toBe("var(--bg-hover)");
    leave(items[0]);
    expect(rawStyle(items[0]).background).toBe("none");
    enter(items[1]);
    expect(rawStyle(items[1]).background).toBe("none");
    // 分隔线保留
    expect(rawStyle(menu.querySelector("div") as HTMLElement)).toEqual({ height: "1px", background: "var(--border)", margin: "4px 8px" });
  });

  it("默认皮肤：没有任何 sf- 类；面板保留内联底色 / 边框 / 阴影 / 缩放进场，菜单项悬停照旧", () => {
    const menu = mountMenu("default");
    expectNoStarry(menu);
    expect(rawStyle(menu)).toEqual({
      position: "fixed", left: "10px", top: "10px", "z-index": "9999",
      background: "var(--bg-surface)", "border-radius": "8px", border: "1px solid var(--border)",
      "box-shadow": "0 8px 32px rgba(0,0,0,0.5)", "min-width": "180px", "max-width": "280px",
      padding: "4px 0", animation: "scaleIn 0.08s ease", overflow: "hidden",
    });
    const first = menu.querySelector("button") as HTMLElement;
    expect(rawStyle(first).background).toBe("none");
    enter(first);
    expect(rawStyle(first).background).toBe("var(--bg-hover)");
    leave(first);
    expect(rawStyle(first).background).toBe("none");
  });
});

describe("Dropdown", () => {
  it("星夜：触发器挂 sf-input（聚焦发光），不再内联底色 / 边框 / 文字色", () => {
    const c = mount(<Dropdown value="b" options={OPTIONS} onChange={noop} width={100} title="提示" />);
    const trigger = c.querySelector("button") as HTMLElement;
    expectSfInput(trigger);
    expect(rawStyle(trigger)).toEqual({
      display: "flex", "align-items": "center", "justify-content": "space-between", gap: "4px",
      width: "100%", padding: "4px 8px", "font-size": "12px", "border-radius": "6px", cursor: "pointer",
    });
    expect(trigger.querySelector(".sf-ripple-host")).toBeNull();
    expect(starryClasses(c)).toEqual(["sf-input"]);
  });

  it("星夜：选项面板挂 sf-glass-card sf-enter，底色来自类的 var(--bg-surface) 而不是透明的 --bg-primary", () => {
    const c = mount(<Dropdown value="b" options={OPTIONS} onChange={noop} width={100} />);
    click(c.querySelector("button") as HTMLElement);
    const panel = c.querySelector("button")!.parentElement!.lastElementChild as HTMLElement;
    expectGlassCard(panel);
    expect(rawStyle(panel)).toEqual({
      position: "absolute", top: "100%", left: "0", right: "0", "margin-top": "4px",
      "border-radius": "8px", "max-height": "240px", "overflow-y": "auto", "z-index": "500",
    });
    // 选项面板绝不内联 --bg-primary（星夜流心下它是 transparent，菜单会糊在内容上）
    expect(JSON.stringify(rawStyle(panel))).not.toContain("--bg-primary");
    // 契约：sf-glass-card 的底色就是 var(--bg-surface)
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../skins/starryFlow.css"), "utf8");
    const start = css.indexOf(".skin-starry-flow .sf-glass-card {");
    expect(css.slice(start, css.indexOf("}", start))).toMatch(/background:\s*var\(--bg-surface\)/);
  });

  it("星夜：选项行逻辑不变——选中项 selection 底 + 强调色字，悬停 var(--bg-hover)，移出还原；选择后收起并回调", () => {
    const onChange = vi.fn();
    const c = mount(<Dropdown value="b" options={OPTIONS} onChange={onChange} width={100} />);
    click(c.querySelector("button") as HTMLElement);
    const rows = [...c.querySelectorAll("button")].slice(1) as HTMLElement[];
    for (const r of rows) expect(classesOf(r)).toEqual([]);
    expect(rawStyle(rows[1])).toMatchObject({ background: "var(--selection)", color: "var(--accent)" });
    expect(rawStyle(rows[0])).toMatchObject({ background: "transparent", color: "var(--text-primary)" });
    enter(rows[0]);
    expect(rawStyle(rows[0]).background).toBe("var(--bg-hover)");
    leave(rows[0]);
    expect(rawStyle(rows[0]).background).toBe("transparent");
    enter(rows[1]);
    expect(rawStyle(rows[1]).background).toBe("var(--bg-hover)");
    leave(rows[1]);
    expect(rawStyle(rows[1]).background).toBe("var(--selection)");
    click(rows[0]);
    expect(onChange).toHaveBeenCalledWith("a");
    expect(c.querySelectorAll("button")).toHaveLength(1);
  });

  it("默认皮肤：没有任何 sf- 类；触发器与选项面板保留不透明的 var(--bg-primary) 底 + 边框，面板带阴影与滑入进场", () => {
    setSkin("default");
    const c = mount(<Dropdown value="b" options={OPTIONS} onChange={noop} width={100} />);
    const trigger = c.querySelector("button") as HTMLElement;
    expectNoStarry(c);
    expect(rawStyle(trigger)).toEqual({
      display: "flex", "align-items": "center", "justify-content": "space-between", gap: "4px",
      width: "100%", padding: "4px 8px", "font-size": "12px",
      background: "var(--bg-primary)", border: "1px solid var(--border)",
      "border-radius": "6px", color: "var(--text-primary)", cursor: "pointer",
    });
    click(trigger);
    const panel = trigger.parentElement!.lastElementChild as HTMLElement;
    expect(rawStyle(panel)).toEqual({
      position: "absolute", top: "100%", left: "0", right: "0", "margin-top": "4px",
      background: "var(--bg-primary)", border: "1px solid var(--border)",
      "border-radius": "8px", "box-shadow": "0 8px 24px rgba(0,0,0,0.3)",
      "max-height": "240px", "overflow-y": "auto", "z-index": "500", animation: "slideDown 0.1s ease",
    });
    expectNoStarry(c);
  });
});

/** QuickOpen / CommandPalette 共用的「面板 + 搜索框 + 结果行」结构断言 */
describe("QuickOpen", () => {
  beforeEach(() => {
    useEditorStore.setState({ quickOpenOpen: true });
  });

  it("星夜：面板挂 sf-glass-card sf-enter；输入框挂 sf-input 并内缩成圆角搜索框（聚焦发光不被面板裁掉）", () => {
    const c = mount(<QuickOpen />);
    const mask = c.firstElementChild as HTMLElement;
    const panel = mask.firstElementChild as HTMLElement;
    expectGlassCard(panel);
    expect(rawStyle(panel)).toEqual({ width: "500px", "max-height": "400px", "border-radius": "12px", overflow: "hidden" });
    const input = panel.querySelector("input") as HTMLElement;
    expectSfInput(input);
    expect(rawStyle(input)).toEqual({
      display: "block", width: "calc(100% - 24px)", margin: "10px 12px 8px",
      padding: "12px 16px", "font-size": "15px", "border-radius": "8px", outline: "none",
    });
    // 遮罩颜色保持
    expect(rawStyle(mask)).toMatchObject({ background: "rgba(0,0,0,0.4)", "backdrop-filter": "blur(4px)" });
  });

  it("星夜：结果行挂 sf-item，当前选中行加 sf-selected；键盘上下移动时选中态跟着走", () => {
    const c = mount(<QuickOpen />);
    const rows = [...c.querySelectorAll("button")] as HTMLElement[];
    expect(rows).toHaveLength(2);
    expect(classesOf(rows[0])).toEqual(["sf-item", "sf-selected"]);
    expect(classesOf(rows[1])).toEqual(["sf-item"]);
    for (const r of rows) {
      // 行的底色 / 文字色全由类提供
      for (const p of ["background", "color", "transition"]) expect(propNames(r), `结果行不应内联 ${p}`).not.toContain(p);
      expect(rawStyle(r)).toEqual({
        display: "flex", "align-items": "center", gap: "10px", width: "100%",
        padding: "8px 16px", "font-size": "13px", cursor: "pointer", "text-align": "left",
      });
      expect(r.querySelector(":scope > .sf-ripple-host")).not.toBeNull();
    }
    const input = c.querySelector("input") as HTMLInputElement;
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(classesOf(rows[0])).toEqual(["sf-item"]);
    expect(classesOf(rows[1])).toEqual(["sf-item", "sf-selected"]);
    // 鼠标移入第一行同样切换选中
    enter(rows[0]);
    expect(classesOf(rows[0])).toEqual(["sf-item", "sf-selected"]);
    // 按下产生光波
    press(rows[0]);
    expect(rows[0].querySelectorAll(".sf-ripple")).toHaveLength(1);
  });

  it("默认皮肤：没有任何 sf- 类；面板 / 输入框 / 结果行与改造前一致", () => {
    setSkin("default");
    const c = mount(<QuickOpen />);
    expectNoStarry(c);
    const panel = c.firstElementChild!.firstElementChild as HTMLElement;
    expect(rawStyle(panel)).toEqual({
      width: "500px", "max-height": "400px", background: "var(--bg-surface)",
      "border-radius": "12px", border: "1px solid var(--border)",
      "box-shadow": "0 16px 48px rgba(0,0,0,0.4)", overflow: "hidden", animation: "scaleIn 0.1s ease",
    });
    const input = panel.querySelector("input") as HTMLElement;
    expect(rawStyle(input)).toEqual({
      width: "100%", padding: "12px 16px", "font-size": "15px", background: "transparent", border: "none",
      "border-bottom": "1px solid var(--border)", color: "var(--text-primary)", outline: "none",
    });
    const rows = [...c.querySelectorAll("button")] as HTMLElement[];
    expect(rawStyle(rows[0])).toMatchObject({ background: "var(--bg-hover)", color: "var(--text-primary)" });
    expect(rawStyle(rows[1])).toMatchObject({ background: "transparent", color: "var(--text-primary)" });
  });
});

describe("GoToLine", () => {
  beforeEach(() => {
    useEditorStore.setState({ goToLineOpen: true });
  });

  it("星夜：面板挂 sf-glass-card sf-enter 并留出内边距；输入框挂 sf-input", () => {
    const c = mount(<GoToLine />);
    const panel = c.firstElementChild!.firstElementChild as HTMLElement;
    expectGlassCard(panel);
    expect(rawStyle(panel)).toEqual({ width: "300px", "border-radius": "10px", overflow: "hidden", padding: "8px" });
    const input = panel.querySelector("input") as HTMLElement;
    expectSfInput(input);
    expect(rawStyle(input)).toEqual({ width: "100%", padding: "10px 14px", "font-size": "14px", "border-radius": "6px", outline: "none" });
  });

  it("默认皮肤：没有任何 sf- 类；面板与输入框与改造前一致", () => {
    setSkin("default");
    const c = mount(<GoToLine />);
    expectNoStarry(c);
    const panel = c.firstElementChild!.firstElementChild as HTMLElement;
    expect(rawStyle(panel)).toEqual({
      width: "300px", background: "var(--bg-surface)", "border-radius": "10px", border: "1px solid var(--border)",
      "box-shadow": "0 8px 32px rgba(0,0,0,0.3)", overflow: "hidden", animation: "scaleIn 0.1s ease",
    });
    expect(rawStyle(panel.querySelector("input") as HTMLElement)).toEqual({
      width: "100%", padding: "10px 14px", "font-size": "14px", background: "transparent", border: "none",
      color: "var(--text-primary)", outline: "none",
    });
  });
});

describe("CommandPalette", () => {
  beforeEach(() => {
    useEditorStore.setState({ commandPaletteOpen: true });
  });

  it("星夜：面板挂 sf-glass-card sf-enter；输入框挂 sf-input；命令行挂 sf-item / sf-selected", () => {
    const c = mount(<CommandPalette />);
    const panel = c.firstElementChild!.firstElementChild as HTMLElement;
    expectGlassCard(panel);
    expect(rawStyle(panel)).toEqual({ width: "520px", "max-height": "420px", "border-radius": "12px", overflow: "hidden" });
    const input = panel.querySelector("input") as HTMLElement;
    expectSfInput(input);
    const rows = [...c.querySelectorAll("button")] as HTMLElement[];
    expect(rows.length).toBeGreaterThan(10);
    expect(classesOf(rows[0])).toEqual(["sf-item", "sf-selected"]);
    expect(classesOf(rows[1])).toEqual(["sf-item"]);
    for (const r of rows) {
      for (const p of ["background", "color"]) expect(propNames(r), `命令行不应内联 ${p}`).not.toContain(p);
      expect(r.querySelector(":scope > .sf-ripple-host")).not.toBeNull();
    }
    // 悬停切换选中行
    enter(rows[2]);
    expect(classesOf(rows[0])).toEqual(["sf-item"]);
    expect(classesOf(rows[2])).toEqual(["sf-item", "sf-selected"]);
  });

  /** 第一条命令的快捷键小标签（命令行末尾带 2px 6px 内边距的 span） */
  const shortcutChip = (c: HTMLElement) =>
    [...c.querySelectorAll("button > span")].find((s) => rawStyle(s as HTMLElement).padding === "2px 6px") as HTMLElement;

  it("星夜：快捷键小标签不再用透明的 --bg-primary 做底，改用半透明的 --bg-tertiary", () => {
    const c = mount(<CommandPalette />);
    expect(rawStyle(shortcutChip(c))).toMatchObject({ background: "var(--bg-tertiary)", color: "var(--text-secondary)" });
  });

  it("默认皮肤：没有任何 sf- 类；面板 / 输入框 / 命令行 / 快捷键标签与改造前一致", () => {
    setSkin("default");
    const c = mount(<CommandPalette />);
    expectNoStarry(c);
    const panel = c.firstElementChild!.firstElementChild as HTMLElement;
    expect(rawStyle(panel)).toEqual({
      width: "520px", "max-height": "420px", background: "var(--bg-surface)",
      "border-radius": "12px", border: "1px solid var(--border)",
      "box-shadow": "0 16px 48px rgba(0,0,0,0.4)", overflow: "hidden", animation: "scaleIn 0.1s ease",
    });
    expect(rawStyle(panel.querySelector("input") as HTMLElement)).toMatchObject({
      background: "transparent", border: "none", "border-bottom": "1px solid var(--border)", color: "var(--text-primary)",
    });
    const rows = [...c.querySelectorAll("button")] as HTMLElement[];
    expect(rawStyle(rows[0])).toMatchObject({ background: "var(--bg-hover)", color: "var(--text-primary)" });
    expect(rawStyle(shortcutChip(c))).toMatchObject({ background: "var(--bg-primary)" });
  });
});

describe("FindReplace", () => {
  beforeEach(async () => {
    useSearchStore.setState({ isOpen: true, mode: "replace", query: "hello", replaceQuery: "hi" });
    useTabStore.setState({ tabs: TABS.map((t) => ({ ...t })), activeTabId: "t1" });
  });

  it("星夜：面板挂 sf-glass-card sf-enter，去掉内联底色 / 底边框 / 进场动画；两个输入框挂 sf-input", async () => {
    const c = mount(<FindReplace />);
    await tick(260);
    const panel = c.firstElementChild as HTMLElement;
    expectGlassCard(panel);
    expect(rawStyle(panel)).toEqual({ display: "flex", "flex-direction": "column", gap: "4px", padding: "8px 12px" });
    const inputs = [...c.querySelectorAll("input")] as HTMLElement[];
    expect(inputs).toHaveLength(2);
    for (const input of inputs) {
      expectSfInput(input);
      expect(rawStyle(input)).toEqual({ flex: "1", padding: "4px 8px", "font-size": "13px", "border-radius": "6px", outline: "none" });
    }
  });

  it("星夜：图标按钮挂 sf-icon-btn + 光波层；开启的开关（区分大小写 / 正则）加 sf-active，并随点击切换", async () => {
    useSearchStore.setState({ caseSensitive: true, useRegex: false });
    const c = mount(<FindReplace />);
    await tick(260);
    const caseBtn = byTitle(c, "区分大小写");
    const regexBtn = byTitle(c, "正则表达式");
    expectIconBtn(caseBtn, true);
    expectIconBtn(regexBtn, false);
    for (const title of ["上一个 (⇧⏎)", "下一个 (⏎)", "关闭 (Esc)", "替换当前", "全部替换"]) {
      expectIconBtn(byTitle(c, title));
    }
    for (const b of c.querySelectorAll("button")) expect(rawStyle(b as HTMLElement)).toEqual({ padding: "4px", "border-radius": "4px", cursor: "pointer" });
    // 点击正则开关：开启 → 挂 sf-active
    click(regexBtn);
    expectIconBtn(regexBtn, true);
    click(caseBtn);
    expectIconBtn(caseBtn, false);
    // 星夜下不挂悬停脚本
    const before = rawStyle(regexBtn);
    enter(regexBtn);
    expect(rawStyle(regexBtn)).toEqual(before);
  });

  it("默认皮肤：没有任何 sf- 类；面板 / 输入框 / 按钮与悬停无关的内联样式与改造前一致", async () => {
    setSkin("default");
    useSearchStore.setState({ caseSensitive: true });
    const c = mount(<FindReplace />);
    await tick(260);
    expectNoStarry(c);
    expect(rawStyle(c.firstElementChild as HTMLElement)).toEqual({
      display: "flex", "flex-direction": "column", gap: "4px", padding: "8px 12px",
      background: "var(--bg-secondary)", "border-bottom": "1px solid var(--border)", animation: "slideDown 0.15s ease",
    });
    expect(rawStyle(c.querySelector("input") as HTMLElement)).toEqual({
      flex: "1", padding: "4px 8px", "font-size": "13px", background: "var(--bg-primary)",
      border: "1px solid var(--border)", "border-radius": "6px", color: "var(--text-primary)", outline: "none",
    });
    expect(rawStyle(byTitle(c, "区分大小写"))).toEqual({
      padding: "4px", "border-radius": "4px", color: "var(--accent)", background: "var(--bg-hover)", cursor: "pointer",
    });
    expect(rawStyle(byTitle(c, "正则表达式"))).toEqual({
      padding: "4px", "border-radius": "4px", color: "var(--text-secondary)", background: "transparent", cursor: "pointer",
    });
    expect(rawStyle(byTitle(c, "关闭 (Esc)"))).toEqual({ padding: "4px", "border-radius": "4px", color: "var(--text-secondary)", cursor: "pointer" });
  });
});

describe("约束 2：「强调色底上的文字」必须是实色", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  /** 本次改造负责的全部组件源码 */
  const SOURCES = [
    "../Layout/TitleBar.tsx",
    "../Layout/StatusBar.tsx",
    "./Modal.tsx",
    "./ContextMenu.tsx",
    "./Dropdown.tsx",
    "../Search/QuickOpen.tsx",
    "../Search/GoToLine.tsx",
    "../CommandPalette/CommandPalette.tsx",
    "../Search/FindReplace.tsx",
    "../Search/GlobalSearch.tsx",
    "../Tools/ToolsPanel.tsx",
    "../PluginManager/PluginPanel.tsx",
    "../Http/HttpBlockBar.tsx",
    "../Http/HttpResultPanel.tsx",
    "../Http/HttpPanel.tsx",
    "../Update/UpdateBanner.tsx",
    "../Update/UpdateButton.tsx",
    "../Diff/DiffView.tsx",
    "../Diff/DiffViewImpl.tsx",
  ];
  const read = (file: string) => readFileSync(resolve(here, file), "utf8");

  it("源码里不再有 color: \"var(--bg-primary)\"（星夜流心下 --bg-primary 是 transparent，强调色上的字会消失）", () => {
    const offenders = SOURCES.filter((file) => /color:\s*"var\(--bg-primary\)"/.test(read(file)));
    expect(offenders).toEqual([]);
  });

  it("源码里不再有 color: \"#fff\"（应写成带实色回退的 var(--bg-solid, #fff)）", () => {
    const offenders = SOURCES.filter((file) => /color:\s*"#fff"/.test(read(file)));
    expect(offenders).toEqual([]);
  });

  it("原先的写法都已换成带 --bg-solid 回退的实色", () => {
    for (const [file, form] of [
      ["../PluginManager/PluginPanel.tsx", "var(--bg-solid, var(--bg-primary))"],
      ["../Update/UpdateBanner.tsx", "var(--bg-solid, var(--bg-primary))"],
      ["../Tools/ToolsPanel.tsx", "var(--bg-solid, #fff)"],
      ["../Update/UpdateButton.tsx", "var(--bg-solid, #fff)"],
    ] as const) {
      expect(read(file), file).toContain(form);
    }
  });

  it("--bg-solid 只定义在星夜流心作用下：其它皮肤下回退到原来的值，计算值不变", () => {
    const skinCss = read("../../skins/starryFlow.css");
    const skinBlock = skinCss.slice(skinCss.indexOf(".skin-starry-flow {"), skinCss.indexOf("}", skinCss.indexOf(".skin-starry-flow {")));
    expect(skinBlock).toMatch(/--bg-solid:\s*#0B1530/i);
    // 默认 / 深色 / 少女粉的令牌表里没有 --bg-solid
    const indexCss = read("../../index.css");
    expect(indexCss).not.toContain("--bg-solid:");
    // 契约自身对「强调色上的文字」也是这么用的
    expect(skinCss).toMatch(/\.cm-le-lf\s*\{\s*color:\s*var\(--bg-solid\)/);
  });
});
