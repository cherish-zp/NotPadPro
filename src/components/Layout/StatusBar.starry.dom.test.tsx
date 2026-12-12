// @vitest-environment happy-dom
// 底部状态栏 StatusBar 的「星夜流心」接入测试。
//
//   1) 星夜皮肤：容器挂 sf-statusbar，分隔线换成 sf-sep，关键状态（行列位置 / 编码 / 换行符）
//      挂 sf-status-key；同时去掉会盖住类样式的内联值（玻璃底 / 顶边框 / 毛玻璃 / 文字色）；
//   2) 非星夜皮肤：零改动——没有任何 sf- 类，内联样式与间隔点与改造前逐项一致。
//
// 说明：zustand 的 useStore 在 renderToStaticMarkup 下走 getServerSnapshot（= store 初始状态），
// setState({ skin }) 对静态渲染不可见；皮肤切换一律用 createRoot + act 的客户端渲染来断言。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import StatusBar from "./StatusBar";
import { useSettingsStore } from "@/store/settingsStore";
import { useTabStore } from "@/store/tabStore";
import { useEditorStore } from "@/store/editorStore";
import type { SkinId, Tab } from "@/types";

// React 19 要求在 act 环境中显式标记
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invokeMock(...args) }));

const FILE_TAB: Tab = {
  id: "t1", name: "demo.ts", filePath: "/tmp/demo.ts",
  content: "const a = 1;\nconst b = 2;\nconst c = 3;", language: "typescript", encoding: "GBK",
  lineEnding: "CRLF", indentSize: 4, indentType: "tab", dirty: false, createdAt: 1,
};
const NOTE_TAB: Tab = {
  id: "t2", name: "便签", content: "一\n二", language: "plaintext", encoding: "UTF-8",
  lineEnding: "LF", indentSize: 2, indentType: "spaces", dirty: true, createdAt: 2,
};

/** 容器的布局内联样式（两种皮肤下都不变） */
const ROOT_LAYOUT = {
  display: "flex",
  "align-items": "center",
  "justify-content": "space-between",
  height: "24px",
  padding: "0 14px",
  "font-size": "11px",
  "flex-shrink": "0",
  "font-variant-numeric": "tabular-nums",
  "z-index": "10",
  position: "relative",
};
/** 容器在非星夜皮肤下的内联玻璃底 */
const ROOT_GLASS = {
  background: "var(--glass-bg)",
  "-webkit-backdrop-filter": "var(--glass-blur)",
  "backdrop-filter": "var(--glass-blur)",
  "border-top": "0.5px solid var(--border)",
  color: "var(--text-secondary)",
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

/** 连续让出几个宏任务：「动态 import → invoke → setState」的异步链要几轮才落定 */
async function settle(rounds = 4) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

const classesOf = (el: Element) => Array.from(el.classList);
function starryClasses(c: HTMLElement): string[] {
  return Array.from(c.querySelectorAll("*")).flatMap(classesOf).filter((cls) => cls.startsWith("sf-"));
}
/** 根节点（状态栏本体） */
const barOf = (c: HTMLElement) => c.firstElementChild as HTMLElement;
/** 状态栏里的文字项（不含分隔线 / 间隔点） */
const labels = (c: HTMLElement) =>
  [...barOf(c).querySelectorAll("span")]
    .filter((s) => !s.classList.contains("sf-sep") && (s.textContent ?? "").trim() !== "·" && (s.textContent ?? "").trim() !== "")
    .map((s) => (s.textContent ?? "").trim());
/** 状态栏里每一项的 [类名, 内联样式, 文字]（皮肤来回切换后的一致性断言用；属性顺序不计） */
const outline = (c: HTMLElement) =>
  [...barOf(c).querySelectorAll("span")].map((s) => [s.className, s.getAttribute("style"), s.textContent?.trim()]);

beforeEach(async () => {
  invokeMock.mockReset();
  invokeMock.mockImplementation(async (cmd: string) => (cmd === "get_file_size" ? 1234 : null));
  useSettingsStore.setState({ skin: "starryFlow" });
  useTabStore.setState({ tabs: [{ ...FILE_TAB }, { ...NOTE_TAB }], activeTabId: "t1" });
  useEditorStore.setState({ cursorPositions: { t1: { line: 2, column: 7 } } });
  await import("@tauri-apps/api/core");
});

afterEach(unmount);

describe("StatusBar · 星夜流心", () => {
  it("容器挂 sf-statusbar：去掉内联玻璃底 / 顶边框 / 毛玻璃 / 文字色，布局与层级原样保留", async () => {
    const c = mount(<StatusBar />);
    await settle();
    const bar = barOf(c);
    expect(classesOf(bar)).toEqual(["sf-statusbar"]);
    expect(bar.getAttribute("style")).toBe(
      "display: flex; align-items: center; justify-content: space-between; height: 24px; padding: 0px 14px; font-size: 11px; flex-shrink: 0; font-variant-numeric: tabular-nums; z-index: 10; position: relative;"
    );
    expect(bar.style.background).toBe("");
    expect(bar.style.borderTop).toBe("");
    expect(bar.style.backdropFilter).toBe("");
    expect(bar.style.color).toBe("");
  });

  it("状态项之间的分隔线换成 sf-sep（1px×12px 渐变细线），不再渲染间隔点", async () => {
    const c = mount(<StatusBar />);
    await settle();
    const seps = [...barOf(c).querySelectorAll(".sf-sep")];
    // 左组：行 · 列 · 行数（2 条）；右组：大小 · 编码 · 换行符 · 缩进（3 条）
    expect(seps).toHaveLength(5);
    for (const s of seps) {
      expect(classesOf(s)).toEqual(["sf-sep"]);
      // 尺寸与渐变全由类提供，不写内联值
      expect(s.getAttribute("style")).toBeNull();
      expect(s.childElementCount).toBe(0);
    }
    expect(c.textContent).not.toContain("·");
  });

  it("关键状态挂 sf-status-key：行列位置 / 编码 / 换行符；行数 / 大小 / 缩进保持次级文字", async () => {
    const c = mount(<StatusBar />);
    await settle();
    const spans = [...barOf(c).querySelectorAll("span")];
    const keyed = spans.filter((s) => s.classList.contains("sf-status-key"));
    expect(keyed.map((s) => (s.textContent ?? "").trim())).toEqual(["行 2", "列 7", "GBK", "CRLF"]);
    for (const s of keyed) {
      expect(classesOf(s)).toEqual(["sf-status-key"]);
      // 青蓝微光与颜色过渡由类提供：不再内联 opacity 压暗
      expect(s.getAttribute("style")).toBeNull();
    }
    // 悬停说明保留
    expect(keyed[3].getAttribute("title")).toContain("换行符：CRLF");

    const plain = spans.filter((s) => classesOf(s).length === 0);
    expect(plain.map((s) => [s.textContent?.trim(), s.getAttribute("style")])).toEqual([
      ["3 行", "opacity: 0.7;"],
      ["1.2 KB", "opacity: 0.6;"],
      ["Tab", "opacity: 0.6;"],
    ]);
    // 文字项的顺序与内容不变
    expect(labels(c)).toEqual(["行 2", "列 7", "3 行", "1.2 KB", "GBK", "CRLF", "Tab"]);
  });

  it("光标移动、切换便签时内容随 store 更新，类不丢", async () => {
    const c = mount(<StatusBar />);
    await settle();
    act(() => {
      useEditorStore.getState().updateCursor("t1", { line: 3, column: 11 });
    });
    expect(labels(c)).toEqual(["行 3", "列 11", "3 行", "1.2 KB", "GBK", "CRLF", "Tab"]);

    // 切到没有文件路径、也没记录过光标的便签：行列与大小项消失
    act(() => {
      useTabStore.getState().setActiveTab("t2");
    });
    await settle();
    expect(labels(c)).toEqual(["2 行", "UTF-8", "LF", "2 空格"]);
    // 分隔线共 3 条：左组行数前 1 条（改造前这里就是「· N 行」，没有行列时仍保留）、右组 2 条
    expect(barOf(c).querySelectorAll(".sf-sep")).toHaveLength(3);
    expect([...barOf(c).querySelectorAll(".sf-status-key")].map((s) => s.textContent?.trim())).toEqual(["UTF-8", "LF"]);
    expect(classesOf(barOf(c))).toEqual(["sf-statusbar"]);
  });

  it("没有打开任何便签：只剩容器，没有分隔线与关键状态", async () => {
    act(() => {
      useTabStore.setState({ tabs: [], activeTabId: null });
    });
    const c = mount(<StatusBar />);
    await settle();
    expect(classesOf(barOf(c))).toEqual(["sf-statusbar"]);
    expect(barOf(c).childElementCount).toBe(2);
    expect(barOf(c).textContent).toBe("");
    expect(c.querySelectorAll(".sf-sep, .sf-status-key")).toHaveLength(0);
  });

  it("运行中切换皮肤：星夜 → 默认 → 星夜，类与内联值互不残留", async () => {
    const c = mount(<StatusBar />);
    await settle();
    const starryOutline = outline(c);
    act(() => {
      useSettingsStore.setState({ skin: "default" });
    });
    expect(classesOf(barOf(c))).toEqual([]);
    expect(starryClasses(c)).toEqual([]);
    const defaultOutline = outline(c);
    // 默认皮肤：分隔改 1px 竖线（透明度 0.3 / 0.2 照旧），关键状态回到次级文字的透明度
    const vline = (o: number) =>
      `width: 1px; height: 10px; background: var(--border-strong); opacity: ${o}; flex-shrink: 0;`;
    expect(defaultOutline.map(([cls, style]) => [cls, style])).toEqual([
      ["", "opacity: 0.7;"], ["", vline(0.3)], ["", "opacity: 0.7;"], ["", vline(0.2)], ["", "opacity: 0.7;"],
      ["", "opacity: 0.6;"], ["", vline(0.2)], ["", "opacity: 0.6;"], ["", vline(0.2)], ["", "opacity: 0.8;"], ["", vline(0.2)], ["", "opacity: 0.6;"],
    ]);
    expect(labels(c)).toEqual(["行 2", "列 7", "3 行", "1.2 KB", "GBK", "CRLF", "Tab"]);

    act(() => {
      useSettingsStore.setState({ skin: "starryFlow" });
    });
    expect(classesOf(barOf(c))).toEqual(["sf-statusbar"]);
    // 回到星夜：与初始完全一致（分隔线与关键状态的类回来了，透明度内联值被清掉）
    expect(outline(c)).toEqual(starryOutline);
    expect(defaultOutline).not.toEqual(starryOutline);
  });

  it("颜色平滑过渡由契约提供：sf-statusbar / sf-status-key 带 --sf-dur-base + --sf-ease 的 color 过渡", () => {
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../skins/starryFlow.css"), "utf8");
    const blockOf = (selector: string) => {
      const idx = css.indexOf(`${selector} {`);
      expect(idx, selector).toBeGreaterThan(-1);
      const end = css.indexOf("}", idx);
      return css.slice(idx, end);
    };
    expect(blockOf(".skin-starry-flow .sf-statusbar")).toMatch(/transition:\s*color var\(--sf-dur-base\) var\(--sf-ease\)/);
    expect(blockOf(".skin-starry-flow .sf-status-key")).toMatch(/transition:\s*color var\(--sf-dur-base\) var\(--sf-ease\),\s*text-shadow var\(--sf-dur-base\) var\(--sf-ease\)/);
    expect(blockOf(".skin-starry-flow .sf-sep")).toMatch(/width:\s*1px/);
    expect(blockOf(".skin-starry-flow .sf-sep")).toMatch(/height:\s*12px/);
  });
});

describe("StatusBar · 非星夜皮肤", () => {
  it("默认皮肤：没有任何 sf- 类；容器保留内联玻璃底 + 毛玻璃 + 顶边框 + 文字色", async () => {
    useSettingsStore.setState({ skin: "default" });
    const c = mount(<StatusBar />);
    await settle();
    const bar = barOf(c);
    expect(starryClasses(c)).toEqual([]);
    expect(classesOf(bar)).toEqual([]);
    const style = bar.getAttribute("style") ?? "";
    expect(style).toContain("background: var(--glass-bg)");
    expect(style).toContain("backdrop-filter: var(--glass-blur)");
    expect(style).toContain("border-top");
    expect(style).toContain("color: var(--text-secondary)");
  });

  it("默认皮肤：分隔为 1px 竖线，各项透明度照旧（精修）", async () => {
    useSettingsStore.setState({ skin: "default" });
    const c = mount(<StatusBar />);
    await settle();
    const spans = [...barOf(c).querySelectorAll("span")];
    // 7 个文字项 + 5 条 1px 竖线分隔（「行 / 列」之间的竖线透明度是 0.3，其余 0.2）
    expect(spans.map((s) => s.textContent?.trim())).toEqual(
      ["行 2", "", "列 7", "", "3 行", "1.2 KB", "", "GBK", "", "CRLF", "", "Tab"]
    );
    const vline = (o: number) =>
      `width: 1px; height: 10px; background: var(--border-strong); opacity: ${o}; flex-shrink: 0;`;
    expect(spans.map((s) => s.getAttribute("style"))).toEqual([
      "opacity: 0.7;", vline(0.3), "opacity: 0.7;", vline(0.2), "opacity: 0.7;",
      "opacity: 0.6;", vline(0.2), "opacity: 0.6;", vline(0.2), "opacity: 0.8;", vline(0.2), "opacity: 0.6;",
    ]);
    expect(labels(c)).toEqual(["行 2", "列 7", "3 行", "1.2 KB", "GBK", "CRLF", "Tab"]);
  });

  it("少女粉皮肤：与默认皮肤走同一套原样式，没有任何 sf- 类", async () => {
    useSettingsStore.setState({ skin: "pink" });
    const c = mount(<StatusBar />);
    await settle();
    expect(starryClasses(c)).toEqual([]);
    expect(c.querySelectorAll("span")).toHaveLength(12);
    expect(barOf(c).getAttribute("style")).toContain("background: var(--glass-bg)");
  });
});
