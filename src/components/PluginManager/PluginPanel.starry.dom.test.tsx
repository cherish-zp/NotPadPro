// @vitest-environment happy-dom
// 侧栏「插件」面板的「星夜流心」接入测试。
//
//   1) 星夜皮肤：插件卡片用轻玻璃（--bg-secondary 底 + 0.5px 蓝紫细边），启用开关 / 卸载挂 sf-icon-btn
//      + 点击光波（启用中的开关把成功色留在图标上），「安装」挂 sf-btn-accent，
//      不再内联会盖住类样式的底色 / 文字色 / 边框；
//   2) 非星夜皮肤：零改动——没有任何 sf- 类，内联样式与改造前一致，唯一差异是约束 2
//      （「安装」的文字色由 var(--bg-primary) 改写为 var(--bg-solid, var(--bg-primary))，计算值相同）
//      （逐字节的完整比对见 Common/nonStarryGolden.starry.dom.test.tsx）。
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as PropertySymbol from "happy-dom/lib/PropertySymbol.js";
import CSSPropertyList from "happy-dom/lib/css/declaration/CSSPropertyList.js";
import PluginPanel from "./PluginPanel";
import { useSettingsStore } from "@/store/settingsStore";
import { usePluginStore } from "@/store/pluginStore";
import type { Plugin, SkinId } from "@/types";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// ───────── 内联样式原始写入记录 ─────────
// happy-dom 的 CSSOM 解析含 var() 的简写时会丢信息，直接读 style 属性核对不了组件到底写了什么；
// 这里记录每一次写入内联 style 的原始字符串，得到逻辑上的内联样式。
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
const rawStyle = (el: HTMLElement): Record<string, string> => Object.fromEntries(rawWrites.get(el) ?? []);
const propNames = (el: HTMLElement) => Object.keys(rawStyle(el));
const classesOf = (el: Element) => Array.from(el.classList);
const starryClasses = (c: HTMLElement) =>
  [...c.querySelectorAll("*"), c.firstElementChild as Element].flatMap(classesOf).filter((cls) => cls.startsWith("sf-"));

let host: HTMLElement;
let root: Root | null = null;
function mount(el: ReactElement): HTMLElement {
  if (root) act(() => root!.unmount());
  host?.remove();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(el);
  });
  return host;
}
const click = (el: Element) => act(() => { (el as unknown as HTMLElement).click(); });
const press = (el: Element) =>
  act(() => { el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 10, clientY: 10 })); });
const setSkin = (skin: SkinId) => act(() => { useSettingsStore.setState({ skin }); });
const byTitle = (c: Element, title: string) =>
  [...c.querySelectorAll("button")].find((b) => b.getAttribute("title") === title) as HTMLElement;
const byText = (c: Element, text: string) =>
  [...c.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text) as HTMLElement;
/** 插件卡片（圆角 8px、内边距 8px 的行） */
const cardsOf = (c: HTMLElement) =>
  [...c.querySelectorAll("div")].filter((d) => rawStyle(d)["border-radius"] === "8px" && rawStyle(d).padding === "8px") as HTMLElement[];

function expectIconBtn(el: HTMLElement) {
  expect(classesOf(el)).toEqual(["sf-icon-btn"]);
  for (const p of ["color", "background", "transition", "box-shadow", "filter", "transform"]) {
    expect(propNames(el), `图标按钮不应内联 ${p}`).not.toContain(p);
  }
  expect(rawStyle(el)).toEqual({ padding: "4px", cursor: "pointer" });
  expect(el.querySelector(":scope > .sf-ripple-host"), "光波层").not.toBeNull();
}

const INSTALLED: Plugin[] = [
  { id: "p1", name: "插件甲", description: "描述甲", author: "作者", version: "1.0.0", enabled: true, installed: true, icon: "🔧" },
  { id: "p2", name: "插件乙", description: "描述乙", author: "作者", version: "0.1.0", enabled: false, installed: true },
];
const AVAILABLE: Plugin[] = [
  { id: "p3", name: "插件丙", description: "描述丙", author: "作者", version: "2.0.0", enabled: false, installed: false },
];

beforeEach(() => {
  setSkin("starryFlow");
  usePluginStore.setState({ installed: INSTALLED.map((p) => ({ ...p })), available: AVAILABLE.map((p) => ({ ...p })) });
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
});

describe("PluginPanel · 星夜流心", () => {
  it("插件卡片：轻玻璃（--bg-secondary 底 + 0.5px 蓝紫细边 + 8px 圆角），星空隐约透出", () => {
    const c = mount(<PluginPanel />);
    const cards = cardsOf(c);
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      expect(classesOf(card)).toEqual([]);
      expect(rawStyle(card)).toEqual({
        display: "flex", "align-items": "center", gap: "8px", padding: "8px", "border-radius": "8px",
        "margin-bottom": "4px", background: "var(--bg-secondary)", border: "0.5px solid var(--sf-border)",
      });
    }
  });

  it("启用开关 / 卸载：挂 sf-icon-btn + 光波层；启用中的开关把成功色留在图标上；点击切换启用状态", () => {
    const c = mount(<PluginPanel />);
    const enabledToggle = byTitle(c, "已启用，点击禁用");
    const disabledToggle = byTitle(c, "已禁用，点击启用");
    const uninstall = byTitle(c, "卸载");
    expectIconBtn(enabledToggle);
    expectIconBtn(disabledToggle);
    expectIconBtn(uninstall);
    // 启用中：成功色写在图标上（按钮本身的文字色由类负责）
    expect(rawStyle(enabledToggle.querySelector("svg") as unknown as HTMLElement)).toEqual({ color: "var(--success)" });
    // 未启用：图标不带内联色，跟随类的灰蓝
    expect(rawStyle(disabledToggle.querySelector("svg") as unknown as HTMLElement)).toEqual({});
    press(enabledToggle);
    expect(enabledToggle.querySelectorAll(".sf-ripple")).toHaveLength(1);

    // 点一下关闭启用 → 标题与图标切换，内联色消失（卡片总数不变：2 已安装 + 1 可用）
    click(enabledToggle);
    const after = byTitle(c, "已禁用，点击启用");
    expect(cardsOf(c).length).toBe(3);
    expect(rawStyle(after.querySelector("svg") as unknown as HTMLElement)).toEqual({});
    expect(classesOf(after)).toEqual(["sf-icon-btn"]);
  });

  it("「安装」挂 sf-btn-accent：蓝紫渐变 + 光晕由类提供，不再内联强调色底与文字色；点击即安装", () => {
    const c = mount(<PluginPanel />);
    const install = byText(c, "安装");
    expect(classesOf(install)).toEqual(["sf-btn-accent"]);
    for (const p of ["background", "color", "box-shadow", "transition", "filter", "transform"]) {
      expect(propNames(install), `强调色按钮不应内联 ${p}`).not.toContain(p);
    }
    expect(rawStyle(install)).toEqual({
      display: "flex", "align-items": "center", gap: "4px", padding: "4px 10px", "border-radius": "6px", "font-size": "11px", cursor: "pointer",
    });
    click(install);
    expect(usePluginStore.getState().available).toHaveLength(0);
    expect(usePluginStore.getState().installed.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
    expect(cardsOf(c)).toHaveLength(3);
    expect(c.textContent).toContain("插件丙");
  });

  it("分组标题挂 sf-text-shadow：面板不铺底色，星空透出时仍可读", () => {
    const c = mount(<PluginPanel />);
    const labels = [...c.querySelectorAll("span")].filter((s) => ["已安装", "可用插件", "插件"].includes(s.textContent ?? "")) as HTMLElement[];
    expect(labels.map((s) => s.textContent)).toEqual(["插件", "已安装", "可用插件"]);
    for (const label of labels) expect(classesOf(label)).toEqual(["sf-text-shadow"]);
    for (const el of [c.firstElementChild as HTMLElement, c.querySelector("div > div:nth-child(2)") as HTMLElement]) {
      expect(propNames(el)).not.toContain("background");
    }
  });
});

describe("PluginPanel · 非星夜皮肤", () => {
  it("默认皮肤：没有任何 sf- 类；卡片 var(--bg-surface) 底、开关内联成功色，「安装」的文字用带回退的实色", () => {
    setSkin("default");
    const c = mount(<PluginPanel />);
    expect(starryClasses(c)).toEqual([]);
    expect(c.querySelectorAll(".sf-ripple-host")).toHaveLength(0);
    const cards = cardsOf(c);
    expect(rawStyle(cards[0])).toEqual({
      display: "flex", "align-items": "center", gap: "8px", padding: "8px", "border-radius": "8px",
      "margin-bottom": "4px", background: "var(--bg-surface)",
    });
    expect(rawStyle(byTitle(c, "已启用，点击禁用"))).toEqual({ padding: "4px", color: "var(--success)", cursor: "pointer" });
    expect(rawStyle(byTitle(c, "已禁用，点击启用"))).toEqual({ padding: "4px", color: "var(--text-secondary)", cursor: "pointer" });
    expect(rawStyle(byTitle(c, "卸载"))).toEqual({ padding: "4px", color: "var(--text-secondary)", cursor: "pointer" });
    // 约束 2：强调色上的文字用带回退的实色（其它皮肤下回退到 var(--bg-primary），计算值与改造前相同）
    expect(rawStyle(byText(c, "安装"))).toEqual({
      display: "flex", "align-items": "center", gap: "4px", padding: "4px 10px", "border-radius": "6px", "font-size": "11px",
      background: "var(--accent)", color: "var(--bg-solid, var(--bg-primary))", cursor: "pointer",
    });
    expect(rawStyle(byTitle(c, "已启用，点击禁用").querySelector("svg") as unknown as HTMLElement)).toEqual({});
  });

  it("少女粉皮肤：与默认皮肤走同一套原样式，没有任何 sf- 类", () => {
    setSkin("pink");
    const c = mount(<PluginPanel />);
    expect(starryClasses(c)).toEqual([]);
    expect(rawStyle(cardsOf(c)[0]).background).toBe("var(--bg-surface)");
    expect(rawStyle(byText(c, "安装")).background).toBe("var(--accent)");
  });
});
