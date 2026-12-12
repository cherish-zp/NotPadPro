// @vitest-environment happy-dom
// 侧栏「全局搜索」面板的「星夜流心」接入测试。
//
//   1) 星夜皮肤：输入框挂 sf-input，两个开关挂 sf-icon-btn + 点击光波（开启时加 sf-active），
//      不再内联会盖住类样式的底色 / 边框 / 文字色；面板头与空态提示挂 sf-text-shadow，
//      在透出的星空上保持可读；
//   2) 非星夜皮肤：零改动——没有任何 sf- 类，内联样式与改造前逐项一致
//      （逐字节的完整比对见 Common/nonStarryGolden.starry.dom.test.tsx）。
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as PropertySymbol from "happy-dom/lib/PropertySymbol.js";
import CSSPropertyList from "happy-dom/lib/css/declaration/CSSPropertyList.js";
import GlobalSearch from "./GlobalSearch";
import { useSettingsStore } from "@/store/settingsStore";
import type { SkinId } from "@/types";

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
/** 容器内所有元素上的 sf- 前缀类（「非星夜零残留」断言用；图标自带的 lucide 类不算） */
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
const click = (el: Element) => act(() => { (el as HTMLElement).click(); });
/** 主键按下（触发点击光波） */
const press = (el: Element) =>
  act(() => { el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 10, clientY: 10 })); });
const setSkin = (skin: SkinId) => act(() => { useSettingsStore.setState({ skin }); });
const byTitle = (c: Element, title: string) =>
  [...c.querySelectorAll("button")].find((b) => b.getAttribute("title") === title) as HTMLElement;

beforeEach(() => setSkin("starryFlow"));
afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
});

describe("GlobalSearch · 星夜流心", () => {
  it("输入框挂 sf-input：不再内联底色 / 边框 / 文字色（深海蓝底 + 聚焦发光由类提供）", () => {
    const c = mount(<GlobalSearch />);
    const input = c.querySelector("input") as HTMLElement;
    expect(classesOf(input)).toEqual(["sf-input"]);
    expect(rawStyle(input)).toEqual({ flex: "1", padding: "6px 8px", "font-size": "13px", "border-radius": "6px", outline: "none" });
  });

  it("区分大小写 / 正则两个开关：挂 sf-icon-btn + 光波层，开启时加 sf-active；点击即切换", () => {
    const c = mount(<GlobalSearch />);
    const caseBtn = byTitle(c, "区分大小写");
    const regexBtn = byTitle(c, "正则表达式");
    expect(classesOf(caseBtn)).toEqual(["sf-icon-btn"]);
    expect(classesOf(regexBtn)).toEqual(["sf-icon-btn"]);
    for (const b of [caseBtn, regexBtn]) {
      // 文字色 / 底色 / 过渡全由类提供
      for (const p of ["color", "background", "transition", "box-shadow", "filter", "transform"]) {
        expect(propNames(b), `开关不应内联 ${p}`).not.toContain(p);
      }
      expect(rawStyle(b)).toEqual({ padding: "4px", "border-radius": "4px", cursor: "pointer" });
      expect(b.querySelector(":scope > .sf-ripple-host"), "光波层").not.toBeNull();
    }
    click(caseBtn);
    expect(classesOf(caseBtn)).toEqual(["sf-icon-btn", "sf-active"]);
    expect(rawStyle(caseBtn)).toEqual(rawStyle(regexBtn));
    click(regexBtn);
    expect(classesOf(regexBtn)).toEqual(["sf-icon-btn", "sf-active"]);
    click(caseBtn);
    expect(classesOf(caseBtn)).toEqual(["sf-icon-btn"]);
    press(regexBtn);
    expect(regexBtn.querySelectorAll(".sf-ripple")).toHaveLength(1);
  });

  it("面板头与空态提示挂 sf-text-shadow：面板本身不铺底色，星空透出时文字仍可读", () => {
    const c = mount(<GlobalSearch />);
    const header = c.firstElementChild!.firstElementChild as HTMLElement;
    expect(classesOf(header)).toEqual(["sf-text-shadow"]);
    expect(rawStyle(header)).toEqual({ padding: "8px 12px", "border-bottom": "1px solid var(--border)" });
    // 取最内层的那个空态容器（外层列表容器的 textContent 也包含这段文字）
    const empty = ([...c.querySelectorAll("div")] as HTMLDivElement[]).reverse().find((d) => d.textContent?.includes("输入关键词搜索文件内容")) as HTMLElement;
    expect(classesOf(empty)).toEqual(["sf-text-shadow"]);
    expect(propNames(c.firstElementChild as HTMLElement)).not.toContain("background");
  });
});

describe("GlobalSearch · 非星夜皮肤", () => {
  it("默认皮肤：没有任何 sf- 类；输入框 var(--bg-primary) 底 + 边框，开关内联灰蓝字，与改造前一致", () => {
    setSkin("default");
    const c = mount(<GlobalSearch />);
    expect(starryClasses(c)).toEqual([]);
    expect(c.querySelectorAll(".sf-ripple-host")).toHaveLength(0);
    expect(rawStyle(c.querySelector("input") as HTMLElement)).toEqual({
      flex: "1", padding: "6px 8px", "font-size": "13px", background: "var(--bg-primary)",
      border: "1px solid var(--border)", "border-radius": "6px", color: "var(--text-primary)", outline: "none",
    });
    expect(rawStyle(byTitle(c, "区分大小写"))).toEqual({ padding: "4px", "border-radius": "4px", color: "var(--text-secondary)", cursor: "pointer" });
    click(byTitle(c, "区分大小写"));
    expect(rawStyle(byTitle(c, "区分大小写"))).toEqual({ padding: "4px", "border-radius": "4px", color: "var(--accent)", cursor: "pointer" });
    expect(c.firstElementChild!.firstElementChild!.className).toBe("");
  });

  it("少女粉皮肤：与默认皮肤走同一套原样式，没有任何 sf- 类", () => {
    setSkin("pink");
    const c = mount(<GlobalSearch />);
    expect(starryClasses(c)).toEqual([]);
    expect(rawStyle(c.querySelector("input") as HTMLElement).background).toBe("var(--bg-primary)");
  });
});
