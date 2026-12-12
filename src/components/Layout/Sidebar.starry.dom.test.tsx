// @vitest-environment happy-dom
// 最左侧工具栏 SidebarRail + 侧栏内容面板 SidebarContent 的「星夜流心」接入测试。
//
// 两类断言并重：
//   1) 星夜皮肤：挂对了 sf- 工具类、去掉了会盖掉类样式的内联值、皮肤专属 DOM
//     （动态指示条 / 右缘流心竖条 / 点击光波层）齐全；
//   2) 非星夜皮肤（默认 / 少女粉）：零改动——没有任何 sf- 类，内联样式与悬停脚本
//     与改造前逐项一致。
//
// 说明：zustand 的 useStore 在 renderToStaticMarkup 下走 getServerSnapshot（= store 初始状态），
// setState({ skin }) 对静态渲染不可见；皮肤切换一律用 createRoot + act 的客户端渲染来断言。
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as PropertySymbol from "happy-dom/lib/PropertySymbol.js";
import CSSPropertyList from "happy-dom/lib/css/declaration/CSSPropertyList.js";
import { SidebarRail, SidebarContent } from "./Sidebar";
import { useSettingsStore } from "@/store/settingsStore";
import { useEditorStore } from "@/store/editorStore";

// 内容面板（便签 / 文件树 / 搜索 / 工具 / 插件 / HTTP）各有自己的测试，
// 这里整体替身掉，只验证 Sidebar 自己的 DOM
vi.mock("@/components/FileTree/FilePanel", () => ({ default: () => null, FileTreePanel: () => null }));
vi.mock("@/components/Search/GlobalSearch", () => ({ default: () => null }));
vi.mock("@/components/Tools/ToolsPanel", () => ({ default: () => null }));
vi.mock("@/components/PluginManager/PluginPanel", () => ({ default: () => null }));
vi.mock("@/components/Http/HttpPanel", () => ({ default: () => null }));

// React 19 要求在 act 环境中显式标记
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * happy-dom 解析含 var() 的简写属性时会丢信息（border-right: 0.5px solid var(--border) 会被拆成
 * 三个值全是 var(--border) 的 longhand；悬停脚本二次赋值后读到的还是旧值），直接读 CSSOM
 * 核对不了「组件到底写了什么」。这里改为记录每一次写入内联 style 的原始字符串：
 * React 的 style 属性与悬停脚本（e.currentTarget.style.xxx = ...）最终都经过 setProperty，
 * 所属元素挂在声明对象的内部键上。
 */
// happy-dom 的属性表里没有带厂商前缀的属性：style.WebkitBackdropFilter = ... 会被它的 Proxy 静默丢弃。
// 补上这一条，内联的 -webkit-backdrop-filter 才能像在浏览器里一样写入并被记录到。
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

type Skin = "starryFlow" | "default" | "pink";

/** 图标栏自上而下的 6 个视图 + 底部设置 */
const RAIL_LABELS = ["便签", "文件", "搜索", "HTTP", "工具", "插件", "设置"] as const;

/** 改造前图标按钮共有的内联样式（布局部分，两种皮肤下都不变） */
const BUTTON_LAYOUT = {
  display: "flex",
  "align-items": "center",
  "justify-content": "center",
  width: "36px",
  height: "36px",
  "border-radius": "9px",
  cursor: "pointer",
};

const HOVER_TRANSITION = "all 180ms cubic-bezier(0.4, 0, 0.2, 1)";

/** 与 sf- 工具类职责重叠的属性：星夜皮肤下组件不能再写这些内联值（内联优先级高于类） */
const CLASS_OWNED_PROPS = [
  "color",
  "background",
  "background-color",
  "transition",
  "box-shadow",
  "filter",
  "transform",
];

let host: HTMLDivElement;
let root: Root | null = null;

function setSkin(skin: Skin) {
  act(() => {
    useSettingsStore.setState({ skin });
  });
}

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

const railOf = (c: HTMLElement) => c.firstElementChild as HTMLElement;
const buttonsOf = (c: HTMLElement) => Array.from(c.querySelectorAll("button")) as HTMLElement[];
const classesOf = (el: Element) => Array.from(el.classList);
const propNames = (el: HTMLElement) => Object.keys(rawStyle(el));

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
    el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button, clientX: 26, clientY: 60 }));
  });
}

beforeEach(() => {
  // store 是模块级单例：store 默认皮肤就是星夜流心，这里显式归位，测试内再按需切换
  useSettingsStore.setState({ skin: "starryFlow", backgroundImage: "" });
  useEditorStore.setState({ activeSidebarView: "tabs", sidebarVisible: true, settingsOpen: false });
});

afterEach(unmount);

describe("SidebarRail · 星夜流心", () => {
  it("容器挂 sf-rail：去掉冲突的内联背景 / 右边框 / 毛玻璃，尺寸布局原样保留，并为流心竖条提供定位上下文", () => {
    setSkin("starryFlow");
    const rail = railOf(mount(<SidebarRail />));
    expect(classesOf(rail)).toEqual(["sf-rail"]);
    expect(rawStyle(rail)).toEqual({
      width: "52px",
      display: "flex",
      "flex-direction": "column",
      "align-items": "center",
      padding: "14px 0",
      gap: "2px",
      "flex-shrink": "0",
      position: "relative",
    });
  });

  it("图标按钮：每个都挂 sf-icon-btn、带 aria-label 与光波层；按下即在按钮内产生一枚光波", () => {
    setSkin("starryFlow");
    const c = mount(<SidebarRail />);
    const buttons = buttonsOf(c);
    expect(buttons).toHaveLength(7);
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([...RAIL_LABELS]);
    for (const b of buttons) {
      const label = b.getAttribute("aria-label") ?? "";
      expect(classesOf(b), label).toContain("sf-icon-btn");
      expect(Array.from(b.children).some((ch) => classesOf(ch).includes("sf-ripple-host")), label).toBe(true);
    }
    // 平时没有波纹元素
    expect(c.querySelectorAll(".sf-ripple")).toHaveLength(0);

    press(buttons[1], 0);
    expect(buttons[1].querySelectorAll(".sf-ripple")).toHaveLength(1);
    expect(c.querySelectorAll(".sf-ripple")).toHaveLength(1);

    // 右键（上下文菜单）不触发光波
    press(buttons[2], 2);
    expect(c.querySelectorAll(".sf-ripple")).toHaveLength(1);
  });

  it("图标按钮不写会盖掉类样式的内联值；保持 36×36 / 相对定位 / 圆角，且自身不裁切（指示条要伸出左缘）", () => {
    setSkin("starryFlow");
    const buttons = buttonsOf(mount(<SidebarRail />));
    expect(buttons).toHaveLength(7);
    for (const b of buttons) {
      const label = b.getAttribute("aria-label") ?? "";
      for (const p of CLASS_OWNED_PROPS) expect(propNames(b), `${label} 不应内联 ${p}`).not.toContain(p);
      // 按钮自身不能 overflow:hidden——选中指示条要伸出按钮左缘 8px
      expect(propNames(b), `${label} 不能 overflow:hidden`).not.toContain("overflow");
      expect(rawStyle(b), label).toEqual({ ...BUTTON_LAYOUT, position: "relative" });
    }
  });

  it("选中项：sf-active + aria-pressed=true，内部是动态流光指示条 .sf-indicator，不再有静态三像素竖条", () => {
    setSkin("starryFlow");
    const buttons = buttonsOf(mount(<SidebarRail />)); // 默认选中「便签」
    const active = buttons[0];
    expect(classesOf(active)).toEqual(["sf-icon-btn", "sf-active"]);
    expect(active.getAttribute("aria-pressed")).toBe("true");

    const indicator = active.querySelector(".sf-indicator");
    expect(indicator).not.toBeNull();
    // 指示条完全交给样式表（left:-8px / top:50% / 流动高光），不带内联样式
    expect(indicator!.getAttribute("style")).toBeNull();
    // 按钮内的 span 只有指示条与光波层：旧竖条（内联 left:-8px + 3×18 + 实色背景）不复存在
    expect(Array.from(active.querySelectorAll("span")).map((s) => s.className)).toEqual([
      "sf-indicator",
      "sf-ripple-host",
    ]);

    // 其余 5 个视图按钮：未选中
    for (const other of buttons.slice(1, 6)) {
      expect(classesOf(other), other.title).toEqual(["sf-icon-btn"]);
      expect(other.getAttribute("aria-pressed"), other.title).toBe("false");
      expect(other.querySelector(".sf-indicator"), other.title).toBeNull();
    }
    // 设置按钮不参与选中态
    expect(classesOf(buttons[6])).toEqual(["sf-icon-btn"]);
    expect(buttons[6].querySelector(".sf-indicator")).toBeNull();
  });

  it("悬停色按奇偶序号交替：奇数序号星河紫（data-tone=purple），偶数用默认极光青（不写 data-tone）", () => {
    setSkin("starryFlow");
    const buttons = buttonsOf(mount(<SidebarRail />));
    const tones = buttons.slice(0, 6).map((b) => b.getAttribute("data-tone") ?? "default");
    expect(tones).toEqual(["purple", "default", "purple", "default", "purple", "default"]);
    // 相邻图标两两不同
    for (let i = 1; i < tones.length; i++) expect(tones[i]).not.toBe(tones[i - 1]);
  });

  it("悬停不再由脚本改内联样式（内联值会盖掉 .sf-icon-btn:hover 的发光反馈）", () => {
    setSkin("starryFlow");
    const buttons = buttonsOf(mount(<SidebarRail />));
    const before = buttons.map((b) => rawStyle(b));
    for (const b of [buttons[1], buttons[6]]) {
      enter(b);
      leave(b);
    }
    expect(buttons.map((b) => rawStyle(b))).toEqual(before);
  });

  it("设置按钮：sf-icon-btn + aria-label，是普通动作按钮而非开关（不带 aria-pressed）", () => {
    setSkin("starryFlow");
    const settings = buttonsOf(mount(<SidebarRail />))[6];
    expect(classesOf(settings)).toEqual(["sf-icon-btn"]);
    expect(settings.getAttribute("aria-label")).toBe("设置");
    expect(settings.hasAttribute("aria-pressed")).toBe(false);
  });

  it("右缘第二条流心竖条：一条 .sf-streak，贴右缘、2px 宽、裁切、不拦指针、aria-hidden，带错峰延迟", () => {
    setSkin("starryFlow");
    const rail = railOf(mount(<SidebarRail />));
    const streaks = rail.querySelectorAll(".sf-streak");
    expect(streaks).toHaveLength(1);
    const streak = streaks[0] as HTMLElement;
    expect(streak.getAttribute("aria-hidden")).toBe("true");
    expect(rawStyle(streak)).toEqual({
      position: "absolute",
      right: "0",
      top: "0",
      bottom: "0",
      width: "2px",
      overflow: "hidden",
      "pointer-events": "none",
      "--streak-delay": "-2.2s",
    });
    // 绝对定位、不占布局：工具栏的直接子元素仍是 6 个图标 + 占位 + 分隔线 + 设置按钮 + 竖条
    expect(rail.children.length).toBe(10);
    expect(classesOf(rail.lastElementChild!)).toEqual(["sf-streak"]);
  });

  it("切换视图：选中态 / 指示条 / aria-pressed 跟着走", () => {
    setSkin("starryFlow");
    mount(<SidebarRail />);
    act(() => {
      useEditorStore.setState({ activeSidebarView: "files" });
    });
    const buttons = buttonsOf(host);
    expect(classesOf(buttons[0])).toEqual(["sf-icon-btn"]);
    expect(buttons[0].getAttribute("aria-pressed")).toBe("false");
    expect(buttons[0].querySelector(".sf-indicator")).toBeNull();
    expect(classesOf(buttons[1])).toEqual(["sf-icon-btn", "sf-active"]);
    expect(buttons[1].getAttribute("aria-pressed")).toBe("true");
    expect(buttons[1].querySelector(".sf-indicator")).not.toBeNull();
  });

  it("点击行为不变：点图标打开对应视图，点设置打开设置面板", () => {
    setSkin("starryFlow");
    mount(<SidebarRail />);
    const buttons = buttonsOf(host);
    act(() => {
      buttons[2].click();
    });
    expect(useEditorStore.getState().activeSidebarView).toBe("search");
    expect(useEditorStore.getState().sidebarVisible).toBe(true);

    act(() => {
      useEditorStore.setState({ settingsOpen: false });
      buttons[6].click();
    });
    expect(useEditorStore.getState().settingsOpen).toBe(true);
  });
});

describe.each(["default", "pink"] as const)("SidebarRail · 非星夜皮肤（%s）零改动", (skin) => {
  it("没有任何 sf- 类与皮肤专属 DOM（指示条 / 流心竖条 / 光波层 / data-tone / 无障碍属性）", () => {
    setSkin(skin);
    const c = mount(<SidebarRail />);
    expect(starryClasses(c)).toEqual([]);
    expect(c.querySelector(".sf-indicator")).toBeNull();
    expect(c.querySelector(".sf-streak")).toBeNull();
    expect(c.querySelector(".sf-ripple-host")).toBeNull();
    // 悬停色标记与无障碍属性都是星夜下才补的：其它皮肤的 DOM 与改造前完全一致
    expect(c.querySelector("[data-tone]")).toBeNull();
    expect(c.querySelector("[aria-label]")).toBeNull();
    expect(c.querySelector("[aria-pressed]")).toBeNull();
  });

  it("容器保持原来的内联玻璃底 / 右边框 / 毛玻璃，且不是定位上下文", () => {
    setSkin(skin);
    const rail = railOf(mount(<SidebarRail />));
    expect(rail.getAttribute("class")).toBeNull();
    expect(rawStyle(rail)).toEqual({
      width: "52px",
      display: "flex",
      "flex-direction": "column",
      "align-items": "center",
      padding: "14px 0",
      gap: "2px",
      "border-right": "0.5px solid var(--border)",
      "flex-shrink": "0",
      background: "var(--glass-bg)",
      "-webkit-backdrop-filter": "var(--glass-blur)",
      "backdrop-filter": "var(--glass-blur)",
    });
  });

  it("选中按钮：内联强调色 + accent-soft 底 + 原来的静态三像素竖条；未选中：text-secondary + 透明底", () => {
    setSkin(skin);
    const buttons = buttonsOf(mount(<SidebarRail />)); // 默认选中「便签」
    const active = buttons[0];
    expect(active.getAttribute("class")).toBeNull();
    expect(rawStyle(active)).toEqual({
      ...BUTTON_LAYOUT,
      color: "var(--accent)",
      background: "var(--accent-soft)",
      transition: HOVER_TRANSITION,
      position: "relative",
    });
    // 旧竖条原样保留：一个不带类名的内联 span
    const bars = active.querySelectorAll("span");
    expect(bars).toHaveLength(1);
    expect(bars[0].getAttribute("class")).toBeNull();
    expect(rawStyle(bars[0] as HTMLElement)).toEqual({
      position: "absolute",
      left: "-8px",
      top: "50%",
      transform: "translateY(-50%)",
      width: "3px",
      height: "18px",
      "border-radius": "2px",
      background: "var(--accent)",
    });

    for (const other of buttons.slice(1, 6)) {
      expect(other.getAttribute("class"), other.title).toBeNull();
      expect(rawStyle(other), other.title).toMatchObject({
        color: "var(--text-secondary)",
        background: "transparent",
      });
    }
    // 设置按钮原本不写 background / position
    expect(rawStyle(buttons[6])).toEqual({
      ...BUTTON_LAYOUT,
      color: "var(--text-secondary)",
      transition: HOVER_TRANSITION,
    });
  });

  it("悬停脚本仍在：未选中按钮悬停换底色与文字色、移出还原；选中按钮悬停不变", () => {
    setSkin(skin);
    mount(<SidebarRail />);
    const [active, files] = buttonsOf(host);

    enter(files);
    expect(rawStyle(files)).toMatchObject({ background: "var(--bg-hover)", color: "var(--text-primary)" });
    leave(files);
    expect(rawStyle(files)).toMatchObject({ background: "transparent", color: "var(--text-secondary)" });

    enter(active);
    expect(rawStyle(active)).toMatchObject({ background: "var(--accent-soft)", color: "var(--accent)" });
  });

  it("设置按钮悬停脚本仍在；按下不产生任何光波", () => {
    setSkin(skin);
    const settings = buttonsOf(mount(<SidebarRail />))[6];
    enter(settings);
    expect(rawStyle(settings)).toMatchObject({ background: "var(--bg-hover)", color: "var(--text-primary)" });
    leave(settings);
    expect(rawStyle(settings)).toMatchObject({ background: "transparent", color: "var(--text-secondary)" });

    press(settings, 0);
    expect(host.querySelector(".sf-ripple")).toBeNull();
  });
});

describe("SidebarContent", () => {
  /** 与皮肤无关的布局属性 */
  const LAYOUT = {
    flex: "1",
    overflow: "hidden",
    display: "flex",
    "flex-direction": "column",
    "min-width": "0",
    "border-right": "0.5px solid var(--border)",
  };

  it("星夜：统一暗化面板——挂 sf-panel sf-text-shadow（背景交给类，内联无底色），布局与右边框保留（与有无背景图无关）", () => {
    for (const backgroundImage of ["", "/Users/me/pic.jpg"]) {
      setSkin("starryFlow");
      act(() => {
        useSettingsStore.setState({ backgroundImage });
      });
      mount(<SidebarContent />);
      const panel = host.firstElementChild as HTMLElement;
      expect(classesOf(panel).sort()).toEqual(["sf-panel", "sf-text-shadow"]);
      expect(rawStyle(panel)).toEqual({ ...LAYOUT, "border-right": "1px solid var(--panel-edge, var(--border))" });
    }
  });

  it("非星夜（默认）：保持原来的 hasImage 逻辑——无背景图铺 bg-primary 且无毛玻璃，有背景图铺玻璃底 + 毛玻璃；无 sf- 类", () => {
    setSkin("default");
    mount(<SidebarContent />);
    const panel = host.firstElementChild as HTMLElement;
    expect(starryClasses(host)).toEqual([]);
    expect(panel.getAttribute("class")).toBeNull();
    expect(rawStyle(panel)).toEqual({
      ...LAYOUT,
      background: "var(--sidebar-bg, var(--bg-primary))",
      "border-right": "1px solid var(--panel-edge, var(--border))",
    });

    act(() => {
      useSettingsStore.setState({ backgroundImage: "/Users/me/pic.jpg" });
    });
    expect(host.firstElementChild).toBe(panel);
    expect(panel.getAttribute("class")).toBeNull();
    expect(rawStyle(panel)).toEqual({
      ...LAYOUT,
      background: "var(--glass-bg)",
      "-webkit-backdrop-filter": "var(--glass-blur)",
      "backdrop-filter": "var(--glass-blur)",
      "border-right": "1px solid var(--panel-edge, var(--border))",
    });
  });

  it("非星夜（少女粉）：同样没有任何 sf- 类，样式走 hasImage 原逻辑", () => {
    setSkin("pink");
    act(() => {
      useSettingsStore.setState({ backgroundImage: "/Users/me/pic.jpg" });
    });
    mount(<SidebarContent />);
    const panel = host.firstElementChild as HTMLElement;
    expect(starryClasses(host)).toEqual([]);
    expect(rawStyle(panel)).toMatchObject({ background: "var(--glass-bg)", "backdrop-filter": "var(--glass-blur)" });
  });
});

describe("Sidebar · 与样式表的契约", () => {
  it("星夜下挂的每个 sf- 类都在 starryFlow.css 里有定义，且限定在 .skin-starry-flow 作用域内", () => {
    setSkin("starryFlow");
    mount(<SidebarRail />);
    press(buttonsOf(host)[1], 0); // 产生一枚 .sf-ripple
    const railClasses = new Set(starryClasses(host));
    mount(<SidebarContent />);
    const contentClasses = starryClasses(host);
    // happy-dom 环境下的全局 URL 不是 Node 的 URL，读文件要显式用 node:url 的
    const skinCss = readFileSync(new NodeURL("../../skins/starryFlow.css", import.meta.url), "utf8");
    const emitted = [...railClasses, ...contentClasses].sort();
    expect(emitted).toEqual(
      expect.arrayContaining(["sf-rail", "sf-icon-btn", "sf-active", "sf-indicator", "sf-streak", "sf-ripple", "sf-panel", "sf-text-shadow"])
    );
    for (const cls of emitted) {
      expect(skinCss, `${cls} 未在样式表中定义`).toMatch(new RegExp(`\\.skin-starry-flow \\.${cls}(?![\\w-])`));
    }
  });
});

describe("换肤往返不留残留", () => {
  it("默认 → 星夜 → 默认：类与皮肤专属 DOM 随皮肤增删，切回后内联样式与改造前一致", () => {
    setSkin("default");
    mount(<SidebarRail />);
    const rail = railOf(host);
    const buttons = buttonsOf(host);
    const [active, files] = buttons;
    const defaultStyles = buttons.map((b) => rawStyle(b));
    const defaultRail = rawStyle(rail);
    const defaultBar = rawStyle(active.querySelector("span") as HTMLElement);
    expect(starryClasses(host)).toEqual([]);

    setSkin("starryFlow");
    expect(classesOf(rail)).toEqual(["sf-rail"]);
    expect(active.querySelector(".sf-indicator")).not.toBeNull();
    expect(rail.querySelector(".sf-streak")).not.toBeNull();
    expect(host.querySelectorAll(".sf-ripple-host")).toHaveLength(7);
    // 星夜期间悬停不会往 DOM 里写内联值
    enter(files);
    expect(propNames(files)).not.toContain("background");

    setSkin("default");
    expect(starryClasses(host)).toEqual([]);
    expect(host.querySelector(".sf-streak")).toBeNull();
    expect(host.querySelector(".sf-ripple-host")).toBeNull();
    expect(host.querySelector("[data-tone]")).toBeNull();
    expect(rawStyle(rail)).toEqual(defaultRail);
    expect(buttons.map((b) => rawStyle(b))).toEqual(defaultStyles);
    expect(active.querySelectorAll("span")).toHaveLength(1);
    expect(rawStyle(active.querySelector("span") as HTMLElement)).toEqual(defaultBar);
    // 切回后悬停脚本恢复生效
    enter(files);
    expect(rawStyle(files)).toMatchObject({ background: "var(--bg-hover)" });
    leave(files);
    expect(rawStyle(files)).toMatchObject({ background: "transparent" });
  });

  it("默认皮肤下悬停过（脚本已往 DOM 写入内联值）再切到星夜：残留的内联 color / background 被清掉", () => {
    setSkin("default");
    mount(<SidebarRail />);
    const [, files, , , , , settings] = buttonsOf(host);
    // 悬停后移出：脚本在 DOM 上留下 background:transparent / color:var(--text-secondary)
    for (const b of [files, settings]) {
      enter(b);
      leave(b);
      expect(rawStyle(b)).toMatchObject({ background: "transparent", color: "var(--text-secondary)" });
    }
    // 停在悬停中直接换肤：DOM 上是 background:var(--bg-hover)
    enter(settings);
    expect(rawStyle(settings)).toMatchObject({ background: "var(--bg-hover)" });

    setSkin("starryFlow");
    for (const b of [files, settings]) {
      expect(propNames(b), b.title).not.toContain("background");
      expect(propNames(b), b.title).not.toContain("color");
    }
  });
});

describe("Sidebar · 非星夜金样（与改造前逐字节一致）", () => {
  /**
   * 非星夜皮肤下的两份记录合并后的 SHA-256：
   *   1) DOM 序列化结果 —— 结构、属性、文案；
   *   2) 内联样式「逻辑值」—— 每个元素每个属性最后一次写入的原始值。必须单独记这一份：
   *      happy-dom 的序列化会弄丢含 var() 的简写（border-right: 0.5px solid var(--border) 被拆得只剩颜色）。
   * 约束 2（「强调色上的文字」改写为 var(--bg-solid, …)）是唯一允许的差异——其它皮肤下 --bg-solid
   * 未定义、计算值不变——比对前先还原成改造前的写法。
   * 若确实要有意改动这些组件在非星夜皮肤下的 DOM：同步修改实现后执行
   *   npx vitest run src/components/Layout/Sidebar.starry.dom.test.tsx -u
   * 更新基线，并人工确认 diff 只包含预期的状态。
   */
  function digest(root: HTMLElement): string {
    const logic = [root, ...root.querySelectorAll<HTMLElement>("*")]
      .map((el) => `${el.tagName}[${Object.entries(rawStyle(el)).map(([k, v]) => `${k}:${v}`).join(";")}]`)
      .join("\n");
    const text = `${root.innerHTML}\n${logic}`
      .replace(/var\(--bg-solid,\s*var\(--bg-primary\)\)/g, "var(--bg-primary)")
      .replace(/var\(--bg-solid,\s*#fff\)/gi, "#fff");
    return createHash("sha256").update(text).digest("hex");
  }

  /** 采集非星夜皮肤下 SidebarRail / SidebarContent 的全部状态 */
  function collectGolden(): Record<string, string> {
    unmount();
    const out: Record<string, string> = {};
    useSettingsStore.setState({ backgroundImage: "" });
    useEditorStore.setState({ activeSidebarView: "tabs", sidebarVisible: true, settingsOpen: false });
    mount(<SidebarRail />);
    const [active, files, , , , , settings] = buttonsOf(host);
    out.railTabs = digest(host);
    enter(files); out.railHover = digest(host);
    leave(files); out.railLeave = digest(host);
    enter(active); out.railActiveHover = digest(host);
    leave(active);
    enter(settings); out.railSettingsHover = digest(host);
    leave(settings); out.railSettingsLeave = digest(host);
    for (const view of ["files", "search", "tools", "plugins", "http"] as const) {
      act(() => {
        useEditorStore.setState({ activeSidebarView: view });
      });
      out[`railView_${view}`] = digest(host);
    }
    mount(<SidebarContent />);
    out.contentNoImage = digest(host);
    act(() => {
      useSettingsStore.setState({ backgroundImage: "/Users/me/pic.jpg" });
    });
    out.contentImage = digest(host);
    return out;
  }

  it("默认 / 少女粉下各状态的 DOM 与内联样式逻辑值，与精修后基线一致（rail 48px / 1.5 描边 / 图标顺序），且两套皮肤完全相同", () => {
    setSkin("default");
    const base = collectGolden();
    setSkin("pink");
    expect(collectGolden()).toEqual(base);
    expect(base).toMatchInlineSnapshot(`
      {
        "contentImage": "1dbf64cc72d377909dbc8a60261863bea2719272e9dbcd787c277e147b80c5a5",
        "contentNoImage": "70c43ca57e4488a5f41998ca191533a7dbf3beac4e8cab7a714700a2c7180875",
        "railActiveHover": "2a9dd68af109cc57bd58dc25928e65537090fc14311de03f3e7dc07473c47e88",
        "railHover": "dababc0787c8aa4493125d3e03588e5ea560422af568e64c16a5d3f8fcf3c71b",
        "railLeave": "2a9dd68af109cc57bd58dc25928e65537090fc14311de03f3e7dc07473c47e88",
        "railSettingsHover": "ea80d0618523d6141a9c8098a6791844f1d0a3d33fa65125167d8e75a118d1bc",
        "railSettingsLeave": "efc774fee2e821acd37209e5f4f365107c47fa1639e30993f8cfb87a964d3f9b",
        "railTabs": "95ff56d67f0893e75f761bb3198cd2b7f8139fe89f87d083a8c3887a8c5d1b7c",
        "railView_files": "7d610230f1e1b39a8d423543e009437db22431c486381fcf74f95eab3dfb361d",
        "railView_http": "5dd8dbc3363b354efb39d545cc7eafc6b2231710664703b0d84bb7803c8aa3b1",
        "railView_plugins": "bbd2aefc31c53799f13e8943f43a06e40798db4039b4a6237ce46b39cd1992b3",
        "railView_search": "e38c76766193e8089c9edf802ea5776816d82d736e76d852225d9dddd539c554",
        "railView_tools": "03b30786120a82b82b17bbc8fb71fe88f88e17f5699716da0b87f6189be7f006",
      }
    `);
  });
});
