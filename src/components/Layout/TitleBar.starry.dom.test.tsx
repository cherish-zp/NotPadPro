// @vitest-environment happy-dom
// 顶部窗口栏 TitleBar 的「星夜流心」接入测试。
//
// 两类断言并重：
//   1) 星夜皮肤：容器挂 sf-titlebar、图标按钮挂 sf-icon-btn + 点击光波、设置面板挂
//      sf-glass-card sf-enter；同时去掉会盖住类样式的内联值（背景 / 文字色 / 边框 / 毛玻璃 / 阴影），
//      悬停脚本不挂（内联样式优先级高于类）；
//   2) 非星夜皮肤：零改动——没有任何 sf- 类，内联样式与悬停脚本与改造前逐项一致。
//
// 说明：zustand 的 useStore 在 renderToStaticMarkup 下走 getServerSnapshot（= store 初始状态），
// setState({ skin }) 对静态渲染不可见；皮肤切换一律用 createRoot + act 的客户端渲染来断言。
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, type ComponentType, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as PropertySymbol from "happy-dom/lib/PropertySymbol.js";
import CSSPropertyList from "happy-dom/lib/css/declaration/CSSPropertyList.js";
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
/** 容器内所有元素上的 sf- 前缀类（「非星夜零残留」断言用） */
function starryClasses(c: HTMLElement): string[] {
  return Array.from(c.querySelectorAll("*")).flatMap(classesOf).filter((cls) => cls.startsWith("sf-"));
}

const UA_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const UA_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
const HAPPY_UA = navigator.userAgent;

const TABS: Tab[] = [
  {
    id: "t1", name: "便签一.md", filePath: "/tmp/notes/便签一.md",
    content: "hello\nworld", language: "markdown", encoding: "UTF-8",
    lineEnding: "CRLF", indentSize: 2, indentType: "spaces", dirty: true, createdAt: 1,
  },
];

/** 顶栏图标钮的布局内联样式（两种皮肤下都不变；color / background 由皮肤决定） */
const ICON_LAYOUT = {
  display: "flex",
  "align-items": "center",
  "justify-content": "center",
  width: "26px",
  height: "26px",
  "border-radius": "6px",
  cursor: "pointer",
  "flex-shrink": "0",
};
/** 容器的布局内联样式（两种皮肤下都不变；数值 0 由 React 写成不带单位的 "0"） */
const ROOT_LAYOUT = {
  display: "flex",
  "align-items": "center",
  height: "40px",
  "flex-shrink": "0",
  "padding-left": "12px",
  "padding-right": "0",
  position: "relative",
  "z-index": "100",
  "user-select": "none",
};
/** 容器在非星夜皮肤下的内联玻璃底 */
const ROOT_GLASS = {
  background: "var(--glass-bg)",
  "-webkit-backdrop-filter": "var(--glass-blur)",
  "backdrop-filter": "var(--glass-blur)",
  "border-bottom": "0.5px solid var(--border)",
};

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

const btnByTitle = (c: Element, title: string) =>
  [...c.querySelectorAll("button")].find((b) => b.getAttribute("title") === title) as HTMLElement;
const byText = (c: Element, text: string) =>
  [...c.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text) as HTMLElement;

type Env = "default" | "mac" | "win";
type Loaded = { TitleBar: ComponentType; setSkin: (skin: SkinId) => void };

/**
 * 加载 TitleBar 并切到指定皮肤。
 * IS_MAC / IS_TAURI 在模块求值时定死：只能动态导入，resetModules 后重导入才能换环境；
 * 重导入会得到全新的 store 实例，播种与切皮肤也要用这批新实例。
 */
async function loadTitleBar(env: Env, skin: SkinId): Promise<Loaded> {
  if (env === "default") delete (navigator as { userAgent?: string }).userAgent;
  else Object.defineProperty(navigator, "userAgent", { configurable: true, value: env === "mac" ? UA_MAC : UA_WIN });
  if (env === "win") (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  else delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  vi.resetModules();
  const [mod, settings, tabs, editor] = await Promise.all([
    import("@/components/Layout/TitleBar"),
    import("@/store/settingsStore"),
    import("@/store/tabStore"),
    import("@/store/editorStore"),
  ]);
  const setSkin = (next: SkinId) => act(() => { settings.useSettingsStore.setState({ skin: next }); });
  setSkin(skin);
  act(() => {
    tabs.useTabStore.setState({ tabs: TABS.map((t) => ({ ...t })), activeTabId: "t1" });
    editor.useEditorStore.setState({ mdViewMode: "preview" });
  });
  return { TitleBar: mod.default, setSkin };
}

/** 打开右上的编辑设置面板，返回面板节点 */
function openPanel(c: HTMLElement): HTMLElement {
  click(btnByTitle(c, "编辑设置"));
  return btnByTitle(c, "编辑设置").parentElement!.lastElementChild as HTMLElement;
}

afterEach(() => {
  unmount();
  delete (navigator as { userAgent?: string }).userAgent;
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  expect(navigator.userAgent).toBe(HAPPY_UA);
  vi.resetModules();
});

describe("TitleBar · 星夜流心", () => {
  it("容器挂 sf-titlebar：去掉内联玻璃底 / 底边框 / 毛玻璃，布局、层级与定位原样保留", async () => {
    const { TitleBar } = await loadTitleBar("default", "starryFlow");
    const c = mount(<TitleBar />);
    const bar = c.firstElementChild as HTMLElement;
    expect(classesOf(bar)).toEqual(["sf-titlebar"]);
    // position 必须保留：星云流动伪元素靠它定位
    expect(rawStyle(bar)).toEqual(ROOT_LAYOUT);
  });

  it("窗口标题文字挂 sf-text-shadow，保证在流动星云上清晰", async () => {
    const { TitleBar } = await loadTitleBar("default", "starryFlow");
    const c = mount(<TitleBar />);
    const title = c.querySelector('span[title="便签一.md"]') as HTMLElement;
    expect(classesOf(title)).toEqual(["sf-text-shadow"]);
  });

  it("图标按钮：挂 sf-icon-btn + 光波层，不再内联 color / background；悬停色调青紫交替", async () => {
    const { TitleBar } = await loadTitleBar("default", "starryFlow");
    const c = mount(<TitleBar />);
    const newBtn = btnByTitle(c, "新建便签 (⌘N)");
    const saveBtn = btnByTitle(c, "保存 (⌘S)");
    const updateBtn = btnByTitle(c, "检查更新");
    const settingsBtn = btnByTitle(c, "编辑设置");

    for (const [label, b] of [["新建", newBtn], ["保存", saveBtn], ["更新", updateBtn], ["设置", settingsBtn]] as const) {
      expect(classesOf(b), label).toContain("sf-icon-btn");
      const layer = b.querySelector(":scope > .sf-ripple-host");
      expect(layer, `${label} 光波层`).not.toBeNull();
      expect(classesOf(layer!), `${label} 光波层不应带其它类`).toEqual(["sf-ripple-host"]);
      // 平时没有波纹元素（只在按下时创建一次）
      expect(b.querySelectorAll(".sf-ripple")).toHaveLength(0);
    }

    // 新建钮：不再内联文字色与底色（由类提供：默认柔和灰蓝，悬停发光 + 淡底）
    expect(rawStyle(newBtn)).toEqual(ICON_LAYOUT);
    expect(rawStyle(settingsBtn)).toEqual(ICON_LAYOUT);
    expect(rawStyle(saveBtn)).toEqual(ICON_LAYOUT);
    // 悬停色调在极光青（默认）与星河紫之间交替
    expect(newBtn.getAttribute("data-tone")).toBeNull();
    expect(saveBtn.getAttribute("data-tone")).toBe("purple");
    expect(settingsBtn.getAttribute("data-tone")).toBeNull();

    // md 三段式胶囊切换器（源码 / 分屏 / 预览）：普通 button，不带 sf- 类
    const segment = c.querySelector('[role="tablist"][aria-label="Markdown 视图模式"]') as HTMLElement;
    expect(segment).not.toBeNull();
    const segButtons = [...segment.querySelectorAll("button")];
    expect(segButtons.map((b) => b.textContent)).toEqual(["源码", "分屏", "预览"]);
    expect(segButtons[2].getAttribute("aria-selected")).toBe("true");
    for (const b of segButtons) expect(b.querySelector(".sf-ripple-host")).toBeNull();
  });

  it("图标按钮：星夜下不挂悬停脚本——移入移出不往内联样式写任何值；按下在按钮内产生一枚光波", async () => {
    const { TitleBar } = await loadTitleBar("default", "starryFlow");
    const c = mount(<TitleBar />);
    const newBtn = btnByTitle(c, "新建便签 (⌘N)");
    const before = rawStyle(newBtn);
    enter(newBtn);
    expect(rawStyle(newBtn)).toEqual(before);
    leave(newBtn);
    expect(rawStyle(newBtn)).toEqual(before);

    press(newBtn);
    const waves = newBtn.querySelectorAll(".sf-ripple");
    expect(waves).toHaveLength(1);
    expect(waves[0].parentElement).toBe(newBtn.querySelector(".sf-ripple-host"));
    // 光波动画结束后自动移除
    act(() => {
      waves[0].dispatchEvent(new Event("animationend", { bubbles: true }));
    });
    expect(newBtn.querySelectorAll(".sf-ripple")).toHaveLength(0);
  });

  it("Markdown 三段胶囊：选中段高亮（elevated 底 + 强调色），非选中段灰蓝", async () => {
    const { TitleBar } = await loadTitleBar("default", "starryFlow");
    const c = mount(<TitleBar />);
    const segment = c.querySelector('[role="tablist"][aria-label="Markdown 视图模式"]') as HTMLElement;
    const segButtons = [...segment.querySelectorAll("button")];
    const on = segButtons[2];
    expect(on.getAttribute("aria-selected")).toBe("true");
    expect(rawStyle(on)).toEqual({
      display: "flex",
      "align-items": "center",
      gap: "4px",
      padding: "3px 9px",
      "border-radius": "5px",
      "font-size": "11.5px",
      border: "none",
      cursor: "pointer",
      background: "var(--bg-elevated)",
      color: "var(--accent)",
      "box-shadow": "0 1px 2px rgba(15, 23, 42, 0.08)",
      "font-weight": "600",
      transition: "all 150ms ease",
    });
    expect(rawStyle(segButtons[1])).toMatchObject({ background: "transparent", color: "var(--text-secondary)" });
  });

  it("设置面板：挂 sf-glass-card sf-enter，去掉内联底色 / 边框 / 阴影 / 毛玻璃 / 进场动画", async () => {
    const { TitleBar } = await loadTitleBar("default", "starryFlow");
    const c = mount(<TitleBar />);
    const panel = openPanel(c);
    expect(classesOf(panel)).toEqual(["sf-glass-card", "sf-enter"]);
    expect(rawStyle(panel)).toEqual({
      position: "absolute",
      top: "100%",
      right: "0",
      "margin-top": "6px",
      width: "300px",
      padding: "8px 14px 12px",
      "border-radius": "10px",
      "z-index": "500",
    });
  });

  it("设置面板内的开关：开启的挂 sf-active，关闭后只剩 sf-icon-btn；都带光波层", async () => {
    const { TitleBar } = await loadTitleBar("default", "starryFlow");
    const settings = (await import("@/store/settingsStore")).useSettingsStore;
    // store 默认：自动换行 = 关、显示换行符 = 开
    act(() => {
      settings.getState().updateSetting("wordWrap", false);
      settings.getState().updateSetting("showLineEndings", true);
    });
    const c = mount(<TitleBar />);
    const panel = openPanel(c);
    const toggles = [...panel.querySelectorAll("button")].filter((b) => rawStyle(b).width === "28px") as HTMLElement[];
    expect(toggles).toHaveLength(2);
    expect(classesOf(toggles[0])).toEqual(["sf-icon-btn"]);
    expect(classesOf(toggles[1])).toEqual(["sf-icon-btn", "sf-active"]);
    // 开关钮不内联文字色 / 底色，开启态的蓝紫渐变底与浅色字全由 sf-active 提供
    expect(rawStyle(toggles[1])).toEqual({
      display: "flex",
      "align-items": "center",
      "justify-content": "center",
      width: "28px",
      height: "24px",
      "border-radius": "4px",
      cursor: "pointer",
    });
    for (const t of toggles) expect(t.querySelector(":scope > .sf-ripple-host")).not.toBeNull();

    // 点一下「自动换行」开启 → 挂上 sf-active；再点「显示换行符」关闭 → 摘掉
    click(toggles[0]);
    expect(classesOf(toggles[0])).toEqual(["sf-icon-btn", "sf-active"]);
    click(toggles[1]);
    expect(classesOf(toggles[1])).toEqual(["sf-icon-btn"]);
    // 面板里的字号加减也是图标钮
    expect(classesOf(btnByTitle(panel, "缩小字体 (⌘-)"))).toEqual(["sf-icon-btn"]);
    expect(classesOf(btnByTitle(panel, "放大字体 (⌘+)"))).toEqual(["sf-icon-btn"]);
  });

  it("面板里的设置钮在面板打开时挂 sf-active", async () => {
    const { TitleBar } = await loadTitleBar("default", "starryFlow");
    const c = mount(<TitleBar />);
    const settingsBtn = btnByTitle(c, "编辑设置");
    expect(classesOf(settingsBtn)).toEqual(["sf-icon-btn"]);
    openPanel(c);
    expect(classesOf(settingsBtn)).toEqual(["sf-icon-btn", "sf-active"]);
  });

  it("整条顶栏只有契约内的类，没有别的皮肤残留", async () => {
    const { TitleBar } = await loadTitleBar("default", "starryFlow");
    const c = mount(<TitleBar />);
    openPanel(c);
    const allowed = new Set(["sf-titlebar", "sf-text-shadow", "sf-icon-btn", "sf-active", "sf-glass-card", "sf-enter", "sf-ripple-host", "sf-input", "sf-item"]);
    const used = new Set([...starryClasses(c), ...classesOf(c.firstElementChild!)]);
    for (const cls of used) expect(allowed.has(cls), `出现契约外的类 ${cls}`).toBe(true);
  });

  it("运行中切换皮肤：星夜 ↔ 默认来回切换，类与内联值（含悬停脚本写下的）互不残留", async () => {
    const { TitleBar, setSkin } = await loadTitleBar("default", "default");
    const c = mount(<TitleBar />);
    const bar = c.firstElementChild as HTMLElement;
    const newBtn = btnByTitle(c, "新建便签 (⌘N)");
    enter(newBtn); // 悬停脚本写下 var(--bg-hover) 底
    expect(rawStyle(newBtn).background).toBe("var(--bg-hover)");
    openPanel(c);

    // → 星夜
    setSkin("starryFlow");
    expect(classesOf(bar)).toEqual(["sf-titlebar"]);
    expect(rawStyle(bar)).toEqual(ROOT_LAYOUT);
    expect(rawStyle(newBtn)).toEqual(ICON_LAYOUT);
    expect(classesOf(newBtn)).toEqual(["sf-icon-btn"]);
    expect(newBtn.querySelector(".sf-ripple-host")).not.toBeNull();

    // → 默认
    setSkin("default");
    expect(classesOf(bar)).toEqual([]);
    expect(rawStyle(bar)).toEqual({ ...ROOT_LAYOUT, ...ROOT_GLASS });
    expect(rawStyle(newBtn)).toEqual({ ...ICON_LAYOUT, color: "var(--text-secondary)", background: "transparent" });
    expect(starryClasses(c)).toEqual([]);
    expect(newBtn.querySelector(".sf-ripple-host")).toBeNull();
  });

  it("mac 布局：同样挂 sf-titlebar，红绿灯保留区与左右留白不变", async () => {
    const { TitleBar } = await loadTitleBar("mac", "starryFlow");
    const c = mount(<TitleBar />);
    const bar = c.firstElementChild as HTMLElement;
    expect(classesOf(bar)).toEqual(["sf-titlebar"]);
    expect(rawStyle(bar)).toEqual({ ...ROOT_LAYOUT, "padding-left": "0", "padding-right": "8px" });
    const spacer = bar.firstElementChild as HTMLElement;
    expect(spacer.getAttribute("data-tauri-drag-region")).toBe("");
    expect(rawStyle(spacer)).toEqual({ width: "78px", "flex-shrink": "0" });
  });

  it("Windows 自绘窗口控制（关闭 / 最小化 / 最大化）保持原样：无 sf- 类，关闭钮悬停仍是 #e81123 红底白字", async () => {
    const { TitleBar } = await loadTitleBar("win", "starryFlow");
    const c = mount(<TitleBar />);
    const closeBtn = btnByTitle(c, "关闭");
    const minBtn = btnByTitle(c, "最小化");
    const maxBtn = btnByTitle(c, "最大化 / 还原");
    for (const b of [closeBtn, minBtn, maxBtn]) {
      expect(classesOf(b)).toEqual([]);
      expect(b.querySelector(".sf-ripple-host")).toBeNull();
    }
    enter(closeBtn);
    expect(rawStyle(closeBtn)).toMatchObject({ background: "#e81123", color: "#fff" });
    leave(closeBtn);
    expect(rawStyle(closeBtn)).toMatchObject({ background: "transparent", color: "var(--text-secondary)" });
    enter(minBtn);
    expect(rawStyle(minBtn).background).toBe("var(--bg-hover)");
    enter(maxBtn);
    expect(rawStyle(maxBtn).background).toBe("var(--bg-hover)");
  });
});

describe("TitleBar · 非星夜皮肤", () => {
  it("默认皮肤：没有任何 sf- 类；容器保留内联玻璃底 + 毛玻璃 + 底边框", async () => {
    const { TitleBar } = await loadTitleBar("default", "default");
    const c = mount(<TitleBar />);
    const bar = c.firstElementChild as HTMLElement;
    expect(starryClasses(c)).toEqual([]);
    expect(classesOf(bar)).toEqual([]);
    expect(rawStyle(bar)).toEqual({ ...ROOT_LAYOUT, ...ROOT_GLASS });
    // 面板打开后同样零残留
    openPanel(c);
    expect(starryClasses(c)).toEqual([]);
    expect(classesOf(c.querySelector('span[title="便签一.md"]')!)).toEqual([]);
  });

  it("默认皮肤：图标按钮没有光波层，内联文字色 / 底色照旧，悬停脚本移入铺底、移出还原", async () => {
    const { TitleBar } = await loadTitleBar("default", "default");
    const c = mount(<TitleBar />);
    const newBtn = btnByTitle(c, "新建便签 (⌘N)");
    const saveBtn = btnByTitle(c, "保存 (⌘S)");
    const settingsBtn = btnByTitle(c, "编辑设置");
    const rest = { ...ICON_LAYOUT, color: "var(--text-secondary)", background: "transparent" };
    expect(rawStyle(newBtn)).toEqual(rest);
    expect(rawStyle(saveBtn)).toEqual(rest);
    expect(rawStyle(settingsBtn)).toEqual(rest);
    for (const b of c.querySelectorAll("button")) expect(b.querySelector(".sf-ripple-host")).toBeNull();

    enter(newBtn);
    expect(rawStyle(newBtn)).toEqual({ ...rest, background: "var(--bg-hover)" });
    leave(newBtn);
    expect(rawStyle(newBtn)).toEqual(rest);

    // 面板打开：设置钮 = 强调色 + 悬停底；鼠标移出后底色回到透明（改造前即如此）
    openPanel(c);
    expect(rawStyle(settingsBtn)).toEqual({ ...ICON_LAYOUT, color: "var(--accent)", background: "var(--bg-hover)" });
    leave(settingsBtn);
    expect(rawStyle(settingsBtn)).toEqual({ ...ICON_LAYOUT, color: "var(--accent)", background: "transparent" });

    // Markdown 三段胶囊：选中段（预览）elevated 底 + 强调色，非选中段灰蓝；均无光波层
    const segment = c.querySelector('[role="tablist"][aria-label="Markdown 视图模式"]') as HTMLElement;
    const segButtons = [...segment.querySelectorAll("button")] as HTMLElement[];
    expect(segButtons[2].getAttribute("aria-selected")).toBe("true");
    for (const [i, b] of segButtons.entries()) {
      expect(rawStyle(b)).toEqual({
        display: "flex", "align-items": "center", gap: "4px", padding: "3px 9px", "border-radius": "5px",
        "font-size": "11.5px", border: "none", cursor: "pointer",
        ...(i === 2
          ? { background: "var(--bg-elevated)", color: "var(--accent)", "box-shadow": "0 1px 2px rgba(15, 23, 42, 0.08)", "font-weight": "600", transition: "all 150ms ease" }
          : { background: "transparent", color: "var(--text-secondary)", "box-shadow": "none", "font-weight": "400", transition: "all 150ms ease" }),
      });
    }
  });

  it("默认皮肤：设置面板仍是内联强玻璃底 + 毛玻璃 + 细边 + 阴影 + 原进场动画", async () => {
    const { TitleBar } = await loadTitleBar("default", "default");
    const c = mount(<TitleBar />);
    const panel = openPanel(c);
    expect(classesOf(panel)).toEqual([]);
    expect(rawStyle(panel)).toEqual({
      position: "absolute", top: "100%", right: "0", "margin-top": "6px",
      width: "300px", padding: "8px 14px 12px",
      background: "var(--glass-bg-strong)",
      "-webkit-backdrop-filter": "var(--glass-blur)",
      "backdrop-filter": "var(--glass-blur)",
      border: "0.5px solid var(--border-strong)",
      "border-radius": "10px",
      "box-shadow": "var(--shadow-lg)",
      "z-index": "500",
      animation: "slideDown 0.12s ease",
    });
    // 面板内字号下拉仍是原样式（选项面板的断言在 Common/overlays 测试里）
    const fontTrigger = byText(panel, "14px");
    expect(rawStyle(fontTrigger)).toMatchObject({ background: "var(--bg-primary)", color: "var(--text-primary)" });
    click(fontTrigger);
    // 触发器的外层是 position: relative 的包装，展开的选项面板是它的最后一个子节点
    const list = fontTrigger.parentElement!.lastElementChild as HTMLElement;
    expect(rawStyle(list)).toMatchObject({
      position: "absolute",
      background: "var(--bg-primary)",
      border: "1px solid var(--border)",
      "box-shadow": "0 8px 24px rgba(0,0,0,0.3)",
      animation: "slideDown 0.1s ease",
    });
    // 选项行：选中项铺 selection 底 + 强调色字，其余透明底
    const rows = [...list.querySelectorAll("button")] as HTMLElement[];
    expect(rawStyle(rows[0])).toMatchObject({ background: "transparent", color: "var(--text-primary)" });
    expect(rawStyle(byText(list, "14px"))).toMatchObject({ background: "var(--selection)", color: "var(--accent)" });
  });

  it("少女粉皮肤：与默认皮肤走同一套原样式，没有任何 sf- 类", async () => {
    const { TitleBar } = await loadTitleBar("default", "pink");
    const c = mount(<TitleBar />);
    openPanel(c);
    expect(starryClasses(c)).toEqual([]);
    expect(rawStyle(c.firstElementChild as HTMLElement).background).toBe("var(--glass-bg)");
  });
});

describe("TitleBar · 源码约束", () => {
  it("Windows 自绘窗口控制那一段源码与改造前逐字节一致（摘要锁定）", () => {
    // happy-dom 环境里的全局 URL 不是 Node 的，readFileSync 需要 Node 的 file URL 或普通路径
    const source = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "TitleBar.tsx"), "utf8");
    const start = source.indexOf("/** Windows 自绘窗口控制");
    const end = source.indexOf("const rowStyle");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const segment = source.slice(start, end);
    expect(createHash("sha256").update(segment).digest("hex")).toBe(
      "7abb414040e8400f903a6573d09fbfee196428295465cb2d4c27bc7cff0accc2"
    );
  });
});
