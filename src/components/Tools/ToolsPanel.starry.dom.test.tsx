// @vitest-environment happy-dom
// 侧栏「工具箱」面板的「星夜流心」接入测试。
//
//   1) 星夜皮肤：工具页签挂 sf-icon-btn（当前页签加 sf-active）+ 点击光波，输入框 / 文本域挂 sf-input，
//      强调色按钮挂 sf-btn-accent，内嵌卡片用「--bg-secondary 底 + 0.5px 蓝紫细边」的轻玻璃，
//      不再内联会盖住类样式的底色 / 文字色 / 边框；
//   2) 非星夜皮肤：零改动——没有任何 sf- 类，内联样式与改造前一致，唯一差异是约束 2
//      （强调色上的文字由 #fff 改写为 var(--bg-solid, #fff)，其它皮肤下计算值相同）
//      （逐字节的完整比对见 Common/nonStarryGolden.starry.dom.test.tsx）。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as PropertySymbol from "happy-dom/lib/PropertySymbol.js";
import CSSPropertyList from "happy-dom/lib/css/declaration/CSSPropertyList.js";
import ToolsPanel from "./ToolsPanel";
import { useSettingsStore } from "@/store/settingsStore";
import { useTabStore } from "@/store/tabStore";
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
const starryClasses = (c: HTMLElement) =>
  [...c.querySelectorAll("*")].flatMap(classesOf).filter((cls) => cls.startsWith("sf-"));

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
const press = (el: Element) =>
  act(() => { el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 10, clientY: 10 })); });
async function typeIn(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    const proto = el instanceof HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const setSkin = (skin: SkinId) => act(() => { useSettingsStore.setState({ skin }); });
const byText = (c: Element, text: string) =>
  [...c.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text) as HTMLElement;
/** 工具页签行（内边距 4px 8px 的那一行）里的 5 个页签按钮 */
const toolChips = (c: HTMLElement) =>
  [...c.querySelectorAll("button")].filter((b) => (b.parentElement as HTMLElement).style.padding === "4px 8px") as HTMLElement[];
/** 切到某个工具页签 */
const openTool = (c: HTMLElement, label: string) => click(toolChips(c).find((b) => b.textContent?.trim() === label) as HTMLElement);

/** 类负责的属性：星夜皮肤下这些元素不能再写同名的内联值 */
function expectNoInline(el: HTMLElement, props: string[]) {
  for (const p of props) expect(propNames(el), `不应内联 ${p}`).not.toContain(p);
}
const ACCENT_OWNED = ["background", "color", "box-shadow", "transition", "filter", "transform"];
const INPUT_OWNED = ["background", "border", "color", "transition"];

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(1700000000000);
  setSkin("starryFlow");
  useTabStore.setState({ tabs: [], activeTabId: null });
});
afterEach(() => {
  vi.restoreAllMocks();
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
});

describe("ToolsPanel · 星夜流心", () => {
  it("工具页签：挂 sf-icon-btn + 光波层，当前页签加 sf-active；不再内联底色 / 文字色", () => {
    const c = mount(<ToolsPanel />);
    const chips = toolChips(c);
    expect(chips.map((b) => b.textContent?.trim())).toEqual(["JSON 格式化", "Base64", "时间戳", "颜色", "正则"]);
    expect(classesOf(chips[0])).toEqual(["sf-icon-btn", "sf-active"]);
    for (const chip of chips.slice(1)) expect(classesOf(chip)).toEqual(["sf-icon-btn"]);
    for (const chip of chips) {
      expectNoInline(chip, ["color", "background", "transition", "box-shadow", "filter", "transform"]);
      expect(rawStyle(chip)).toEqual({ padding: "4px 10px", "border-radius": "6px", "font-size": "11px", cursor: "pointer" });
      expect(chip.querySelector(":scope > .sf-ripple-host"), "光波层").not.toBeNull();
    }
    press(chips[1]);
    expect(chips[1].querySelectorAll(".sf-ripple")).toHaveLength(1);
    // 点选其它页签：选中态转移
    click(chips[1]);
    expect(classesOf(chips[0])).toEqual(["sf-icon-btn"]);
    expect(classesOf(chips[1])).toEqual(["sf-icon-btn", "sf-active"]);
  });

  it("JSON 页：文本域挂 sf-input；「格式化」挂 sf-btn-accent；描边的次按钮保持内联", () => {
    const c = mount(<ToolsPanel />);
    const textarea = c.querySelector("textarea") as HTMLElement;
    expect(classesOf(textarea)).toEqual(["sf-input"]);
    expectNoInline(textarea, INPUT_OWNED);
    expect(rawStyle(textarea)).toEqual({
      flex: "1", width: "100%", "min-height": "180px", padding: "8px", "font-size": "12px",
      "font-family": "monospace", "border-radius": "6px", resize: "none",
    });
    const primary = byText(c, "格式化");
    expect(classesOf(primary)).toEqual(["sf-btn-accent"]);
    expectNoInline(primary, ACCENT_OWNED);
    expect(rawStyle(primary)).toEqual({ padding: "6px 14px", "border-radius": "6px", "font-size": "12px", cursor: "pointer", "font-weight": "500" });
    // 次按钮（压缩 / 验证）：不挂类，保持原来的描边内联样式
    for (const label of ["压缩", "验证"]) {
      expect(classesOf(byText(c, label))).toEqual([]);
      expect(rawStyle(byText(c, label))).toEqual({
        padding: "6px 14px", "border-radius": "6px", "font-size": "12px", background: "var(--bg-secondary)",
        color: "var(--text-primary)", cursor: "pointer", border: "1px solid var(--border)",
      });
    }
  });

  it("校验结果框：轻玻璃（--bg-secondary 底 + 0.5px 蓝紫细边 + 圆角）", async () => {
    const c = mount(<ToolsPanel />);
    await typeIn(c.querySelector("textarea") as HTMLTextAreaElement, "{ 不是 JSON");
    click(byText(c, "验证"));
    const box = [...c.querySelectorAll("div")].find((d) => d.textContent?.startsWith("✗")) as HTMLElement;
    expect(box).toBeTruthy();
    expect(classesOf(box)).toEqual([]);
    expect(rawStyle(box)).toEqual({
      "font-size": "12px", color: "var(--error)", padding: "8px", background: "var(--bg-secondary)",
      "border-radius": "6px", border: "0.5px solid var(--sf-border)",
    });
  });

  it("Base64 / 时间戳页：文本域与输入框挂 sf-input，「编码」「转换为日期」挂 sf-btn-accent", () => {
    const c = mount(<ToolsPanel />);
    openTool(c, "Base64");
    expect(classesOf(c.querySelector("textarea") as HTMLElement)).toEqual(["sf-input"]);
    const encode = byText(c, "编码");
    expect(classesOf(encode)).toEqual(["sf-btn-accent"]);
    expectNoInline(encode, ACCENT_OWNED);

    openTool(c, "时间戳");
    const input = c.querySelector("input") as HTMLElement;
    expect(classesOf(input)).toEqual(["sf-input"]);
    expect(rawStyle(input)).toEqual({ padding: "6px 8px", "font-family": "monospace", "border-radius": "6px" });
    const convert = byText(c, "转换为日期");
    expect(classesOf(convert)).toEqual(["sf-btn-accent"]);
    expect(rawStyle(convert)).toEqual({
      padding: "6px 14px", "border-radius": "6px", "font-size": "12px", cursor: "pointer", "align-self": "flex-start", "font-weight": "500",
    });
  });

  it("颜色页：HEX 输入框挂 sf-input；色值行是轻玻璃；预览块保留所选颜色、边框换蓝紫细边", () => {
    const c = mount(<ToolsPanel />);
    openTool(c, "颜色");
    const hexInput = c.querySelector('input[placeholder="#2563EB"]') as HTMLElement;
    expect(classesOf(hexInput)).toEqual(["sf-input"]);
    expect(rawStyle(hexInput)).toEqual({
      flex: "1", padding: "4px 8px", "border-radius": "6px", "font-family": "ui-monospace, monospace", "font-size": "12px",
    });
    // 预览块：背景就是所选颜色，不能被动
    const preview = [...c.querySelectorAll("div")].find((d) => rawStyle(d).height === "90px") as HTMLElement;
    expect(rawStyle(preview)).toMatchObject({ background: "#2563eb", border: "0.5px solid var(--sf-border)", "border-radius": "8px" });
    // 三行色值（RGB / HSL / RGBA）：轻玻璃
    const rows = [...c.querySelectorAll("div")].filter((d) => /^(rgb|hsl)a?\(/.test(d.textContent ?? "")) as HTMLElement[];
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(classesOf(row)).toEqual([]);
      expect(rawStyle(row)).toMatchObject({
        padding: "6px 10px", "border-radius": "6px", background: "var(--bg-secondary)", border: "0.5px solid var(--sf-border)", "font-size": "12px",
      });
    }
    // 「复制」小按钮：不再用透明的 --bg-primary 做底
    for (const copy of [...c.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "复制")) {
      expect(rawStyle(copy)).toMatchObject({ background: "var(--bg-tertiary)", border: "1px solid var(--border)" });
    }
    const exportBtn = byText(c, "导出到新标签");
    expect(classesOf(exportBtn)).toEqual(["sf-btn-accent"]);
    expectNoInline(exportBtn, ACCENT_OWNED);
  });

  it("提示文字挂 sf-text-shadow：面板不铺底色，星空透出时仍可读", () => {
    const c = mount(<ToolsPanel />);
    const hint = [...c.querySelectorAll("div")].find((d) => d.textContent === "输入 JSON，结果将打开新标签显示") as HTMLElement;
    expect(classesOf(hint)).toEqual(["sf-text-shadow"]);
    // 整个面板没有任何元素内联 background 为 --bg-primary（星夜流心下它是透明的）
    for (const el of c.querySelectorAll<HTMLElement>("*")) {
      expect(rawStyle(el).background, el.tagName).not.toBe("var(--bg-primary)");
    }
  });
});

describe("ToolsPanel · 非星夜皮肤", () => {
  it("默认皮肤：没有任何 sf- 类；页签 / 文本域 / 按钮与改造前一致，强调色上的文字用带回退的实色", () => {
    setSkin("default");
    const c = mount(<ToolsPanel />);
    expect(starryClasses(c)).toEqual([]);
    expect(c.querySelectorAll(".sf-ripple-host")).toHaveLength(0);
    const chips = toolChips(c);
    expect(rawStyle(chips[0])).toEqual({
      padding: "4px 10px", "border-radius": "6px", "font-size": "11px",
      background: "var(--accent)", color: "var(--bg-solid, #fff)", cursor: "pointer",
    });
    expect(rawStyle(chips[1])).toEqual({
      padding: "4px 10px", "border-radius": "6px", "font-size": "11px",
      background: "var(--bg-secondary)", color: "var(--text-secondary)", cursor: "pointer",
    });
    expect(rawStyle(c.querySelector("textarea") as HTMLElement)).toEqual({
      flex: "1", width: "100%", "min-height": "180px", padding: "8px", "font-size": "12px", "font-family": "monospace",
      background: "var(--bg-primary)", border: "1px solid var(--border)", "border-radius": "6px", color: "var(--text-primary)", resize: "none",
    });
    expect(rawStyle(byText(c, "格式化"))).toEqual({
      padding: "6px 14px", "border-radius": "6px", "font-size": "12px",
      background: "var(--accent)", color: "var(--bg-solid, #fff)", cursor: "pointer", "font-weight": "500",
    });
  });

  it("少女粉皮肤：与默认皮肤走同一套原样式，没有任何 sf- 类", () => {
    setSkin("pink");
    const c = mount(<ToolsPanel />);
    expect(starryClasses(c)).toEqual([]);
    expect(rawStyle(byText(c, "格式化")).color).toBe("var(--bg-solid, #fff)");
    expect(rawStyle(c.querySelector("textarea") as HTMLElement).background).toBe("var(--bg-primary)");
  });
});
