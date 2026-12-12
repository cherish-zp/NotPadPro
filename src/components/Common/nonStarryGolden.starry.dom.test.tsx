// @vitest-environment happy-dom
// 非星夜皮肤（默认 / 少女粉）零改动守卫。
//
// 星夜流心动效只允许在 skin === "starryFlow" 时生效；默认 / 少女粉皮肤的 DOM、内联样式、
// 悬停脚本必须与改造前完全一致。本文件在改造前把 18 个组件共 122 个状态（含悬停 / 展开 /
// 开关 / 各更新阶段 / mac 与 Windows 顶栏布局）的渲染结果采集成基线，之后每次运行都与基线比对：
//
//   1) DOM 序列化结果的 SHA-256 —— 结构、属性、文案、首次写入的内联值；
//   2) 内联样式「逻辑值」的 SHA-256 —— 每个元素每个属性最后一次写入的原始值。
//      必须单独记这一份：happy-dom 的 CSSOM 在属性写入 var(...) 之后再写具体值不会更新
//      （悬停脚本「移出还原」在序列化结果里读到的仍是旧值），只有原始写入记录能证明还原值没变。
//
// 唯一允许的差异是约束 2（「强调色上的文字」由 var(--bg-primary) / #fff 改写为
// var(--bg-solid, …)）：其它皮肤下 --bg-solid 未定义，计算值与原来相同，比对前还原成旧写法。
//
// 若确实要有意改动这些组件在非星夜皮肤下的 DOM：同步修改实现后执行
//   npx vitest run src/components/Common/nonStarryGolden.starry.dom.test.tsx -u
// 更新基线，并人工确认 diff 只包含预期的状态。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createHash } from "node:crypto";
import * as PropertySymbol from "happy-dom/lib/PropertySymbol.js";
import CSSPropertyList from "happy-dom/lib/css/declaration/CSSPropertyList.js";
import StatusBar from "@/components/Layout/StatusBar";
import Modal from "./Modal";
import ContextMenu from "./ContextMenu";
import Dropdown from "./Dropdown";
import QuickOpen from "@/components/Search/QuickOpen";
import GoToLine from "@/components/Search/GoToLine";
import CommandPalette from "@/components/CommandPalette/CommandPalette";
import FindReplace from "@/components/Search/FindReplace";
import GlobalSearch from "@/components/Search/GlobalSearch";
import ToolsPanel from "@/components/Tools/ToolsPanel";
import PluginPanel from "@/components/PluginManager/PluginPanel";
import HttpBlockBar from "@/components/Http/HttpBlockBar";
import HttpResultPanel from "@/components/Http/HttpResultPanel";
import HttpPanel from "@/components/Http/HttpPanel";
import UpdateBanner from "@/components/Update/UpdateBanner";
import UpdateButton from "@/components/Update/UpdateButton";
import DiffViewImpl from "@/components/Diff/DiffViewImpl";
import { useSettingsStore } from "@/store/settingsStore";
import { useTabStore } from "@/store/tabStore";
import { useEditorStore } from "@/store/editorStore";
import { useSearchStore } from "@/store/searchStore";
import { useHttpStore } from "@/store/httpStore";
import { useUpdateStore } from "@/store/updateStore";
import { usePluginStore } from "@/store/pluginStore";
import type { UpdatePhase } from "@/utils/updateLogic";
import type { SkinId, Tab } from "@/types";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const { invokeMock, dialogOpenMock, openPathAsTabMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
  dialogOpenMock: vi.fn(),
  openPathAsTabMock: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invokeMock(...args) }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: (...args: unknown[]) => dialogOpenMock(...args) }));
vi.mock("@/utils/openFile", () => ({ openPathAsTab: (...args: unknown[]) => openPathAsTabMock(...args) }));
vi.mock("@/hooks/useTauri", () => {
  const detectEncoding = async () => "UTF-8";
  const readFile = async (path: string, encoding?: string) => invokeMock("read_file", { path, encoding });
  return { useTauri: () => ({ detectEncoding, readFile }) };
});

// ───────── 内联样式原始写入记录 ─────────
// React 的 style 属性与悬停脚本（e.currentTarget.style.xxx = ...）最终都经过 setProperty；
// 记下每个元素每个属性最后一次写入的原始字符串，得到不受 happy-dom CSSOM 缺陷影响的逻辑值。
// happy-dom 的属性表里没有带厂商前缀的属性（style.WebkitBackdropFilter 会被静默丢弃），补上这一条。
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

/** 容器内所有元素（含容器自身，文档序）的内联样式逻辑快照 */
function logicOf(root: HTMLElement): string {
  return [root, ...root.querySelectorAll<HTMLElement>("*")]
    .map((el) => `${el.tagName}[${Object.entries(rawStyle(el)).map(([k, v]) => `${k}:${v}`).join(";")}]`)
    .join("\n");
}

/** 约束 2 的唯一允许差异还原成改造前的写法（其它皮肤下 --bg-solid 未定义，计算值相同） */
function unwrapBgSolid(text: string): string {
  return text
    .replace(/var\(--bg-solid,\s*var\(--bg-primary\)\)/g, "var(--bg-primary)")
    .replace(/var\(--bg-solid,\s*#fff\)/gi, "#fff");
}

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

type Snapshot = { html: string; logic: string };
type Snapshots = Record<string, Snapshot>;

/** 状态名 → 摘要（DOM 序列化 + 内联样式逻辑值，均已还原约束 2 的写法） */
function digests(all: Snapshots): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(all).sort()) {
    out[key] = sha(`${unwrapBgSolid(all[key].html)}\n${unwrapBgSolid(all[key].logic)}`);
  }
  return out;
}

// ───────── 夹具 ─────────
const noop = () => {};
const TABS: Tab[] = [
  {
    id: "t1", name: "便签一.md", filePath: "/tmp/notes/便签一.md",
    content: "hello world\nhello again\nbye", language: "markdown", encoding: "UTF-8",
    lineEnding: "CRLF", indentSize: 2, indentType: "spaces", dirty: true, createdAt: 1,
  },
  {
    id: "t2", name: "demo.ts", content: "const a = 1;\nhello world\n",
    language: "typescript", encoding: "GBK", lineEnding: "LF", indentSize: 4,
    indentType: "tab", dirty: false, createdAt: 2,
  },
];
const RESPONSE = {
  status: 200, statusText: "OK",
  headers: [["content-type", "application/json"], ["x-trace", "abc"]] as [string, string][],
  body: '{"ok":true,"items":[1,2]}',
  finalUrl: "http://localhost:8445/api/users", elapsedMs: 123, sizeBytes: 2048,
};
const PLUGINS = {
  installed: [
    { id: "p1", name: "插件甲", description: "描述甲", author: "作者", version: "1.0.0", enabled: true, installed: true, icon: "🔧" },
    { id: "p2", name: "插件乙", description: "描述乙", author: "作者", version: "0.1.0", enabled: false, installed: true },
  ],
  available: [
    { id: "p3", name: "插件丙", description: "描述丙", author: "作者", version: "2.0.0", enabled: false, installed: false },
  ],
};
const DIR_SUB = { name: "sub", path: "/tmp/http-test/sub", is_dir: true, size: 0, modified: "", extension: "" };
const FILE_A = { name: "a.http", path: "/tmp/http-test/a.http", is_dir: false, size: 10, modified: "", extension: "http" };
const HTTP_CONTENT = "### 获取用户\nGET http://a/api/users\n\n### 新增用户\nPOST http://b/api/users\n";
const PHASES: UpdatePhase[] = ["idle", "checking", "available", "downloading", "ready", "error", "up-to-date"];

function seed(skin: SkinId) {
  useSettingsStore.setState({ skin, httpRootDir: "", fontSize: 14, wordWrap: false, showLineEndings: true });
  useTabStore.setState({ tabs: TABS.map((t) => ({ ...t })), activeTabId: "t1" });
  useEditorStore.setState({
    cursorPositions: { t1: { line: 2, column: 5 } }, quickOpenOpen: false, goToLineOpen: false,
    commandPaletteOpen: false, markdownPreviewVisible: true, editorView: null,
  });
  useSearchStore.setState({ isOpen: false, mode: "find", query: "", replaceQuery: "", caseSensitive: false, useRegex: false });
  useHttpStore.setState({
    envsByDir: {}, envOptionsByDir: {}, activeEnvDir: "", activeEnvName: "", lastResponse: null,
    lastResponseBlockName: "", lastRequestUrl: null, lastRequestMethod: "", sending: false, lastError: null,
  });
  useUpdateStore.setState({ phase: "idle", version: null, notes: null, progress: 0, downloaded: 0, total: 0, error: null, ignoredVersion: null });
  usePluginStore.setState({ installed: [], available: [] });
  invokeMock.mockReset();
  invokeMock.mockImplementation(async (cmd: string) => (cmd === "get_file_size" ? 1234 : []));
}

type Mounted = { host: HTMLElement; root: Root };
async function withM(el: ReactElement, body: (m: Mounted) => Promise<void> | void): Promise<void> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(el);
  });
  try {
    await body({ host, root });
  } finally {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  }
}
const tick = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
/** 连续让出几个宏任务：组件内部「动态 import → invoke → setState」的异步链在首次运行时要多轮才落定 */
const settle = async (rounds = 4) => { for (let i = 0; i < rounds; i++) await tick(); };
/** React 的 onMouseEnter 由原生 mouseover 合成（relatedTarget 为空 = 从窗口外移入） */
const over = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: null })); });
const out = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: null })); });
const click = (el: Element) => act(async () => { (el as HTMLElement).click(); });
const btnByText = (root: Element, text: string) => [...root.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text) as HTMLElement;
const btnByTitle = (root: Element, title: string) => [...root.querySelectorAll("button")].find((b) => b.getAttribute("title") === title) as HTMLElement;
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => { seed("default"); });
afterEach(() => { vi.restoreAllMocks(); });

/** 在指定皮肤下采集全部状态 */
async function collect(skin: SkinId): Promise<Snapshots> {
  // beforeEach 只播种了默认皮肤；采集少女粉时先显式切过去，保证每个状态都在指定皮肤下渲染
  seed(skin);
  const G: Snapshots = {};
  /** root 默认取宿主；portal 渲染的组件传它挂到 body 的节点 */
  const snap = (name: string, m: Mounted | HTMLElement, outer = false) => {
    const root = m instanceof HTMLElement ? m : m.host;
    G[name] = { html: outer ? root.outerHTML : root.innerHTML, logic: logicOf(root) };
  };

  // 预热被 mock 的 Tauri 模块：否则首次采集时它还在加载，异步链的落定时机与第二次不同
  await import("@tauri-apps/api/core");

  // ───────── StatusBar ─────────
  await withM(<StatusBar />, async (m) => { snap("StatusBar", m); await settle(); snap("StatusBar.size", m); });
  seed(skin); useTabStore.setState({ tabs: [], activeTabId: null });
  await withM(<StatusBar />, async (m) => { snap("StatusBar.noTab", m); });

  // ───────── Modal ─────────
  await withM(<Modal isOpen onClose={noop} title="标题" showClose><p>内容</p></Modal>, async (m) => {
    snap("Modal", m);
    const close = m.host.querySelector("button") as HTMLElement;
    await over(close); snap("Modal.closeHover", m);
    await out(close); snap("Modal.closeOut", m);
  });
  await withM(<Modal isOpen onClose={noop} width="300px"><p>内容</p></Modal>, async (m) => { snap("Modal.bare", m); });
  await withM(<Modal isOpen={false} onClose={noop}><p>内容</p></Modal>, async (m) => { snap("Modal.closed", m); });

  // ───────── Dropdown ─────────
  const opts = [{ value: "a", label: "甲" }, { value: "b", label: "乙" }, { value: "c", label: "丙" }];
  await withM(<Dropdown value="b" width={100} title="提示" label="标签" onChange={noop} options={opts} />, async (m) => {
    snap("Dropdown", m);
    await click(m.host.querySelector("button") as HTMLElement); snap("Dropdown.open", m);
    const rows = [...m.host.querySelectorAll("button")].slice(1);
    await over(rows[2]); snap("Dropdown.open.rowHover", m);
    await out(rows[2]); snap("Dropdown.open.rowOut", m);
    await over(rows[1]); await out(rows[1]); snap("Dropdown.open.selectedOut", m);
    await click(rows[0]); snap("Dropdown.afterPick", m);
  });

  // ───────── ContextMenu（portal）─────────
  await withM(<ContextMenu x={10} y={10} onClose={noop} items={[
    { label: "打开", shortcut: "⌘O", action: noop },
    { label: "禁用项", disabled: true, action: noop },
    { label: "", divider: true, action: noop },
    { label: "删除", danger: true, action: noop },
  ]} />, async () => {
    const menu = document.body.lastElementChild as HTMLElement;
    snap("ContextMenu", menu, true);
    const items = [...menu.querySelectorAll("button")];
    await over(items[0]); snap("ContextMenu.hover", menu, true);
    await out(items[0]); snap("ContextMenu.out", menu, true);
    await over(items[1]); snap("ContextMenu.hoverDisabled", menu, true);
    await out(items[1]);
    await over(items[2]); snap("ContextMenu.hoverDanger", menu, true);
  });

  // ───────── QuickOpen ─────────
  useEditorStore.setState({ quickOpenOpen: true });
  await withM(<QuickOpen />, async (m) => {
    snap("QuickOpen", m);
    await type(m.host.querySelector("input") as HTMLInputElement, "demo");
    await tick();
    snap("QuickOpen.typed", m);
    await type(m.host.querySelector("input") as HTMLInputElement, "zzz");
    snap("QuickOpen.noMatch", m);
  });

  // ───────── GoToLine ─────────
  useEditorStore.setState({ quickOpenOpen: false, goToLineOpen: true });
  await withM(<GoToLine />, async (m) => {
    snap("GoToLine", m);
    await type(m.host.querySelector("input") as HTMLInputElement, "42");
    snap("GoToLine.typed", m);
  });
  useEditorStore.setState({ goToLineOpen: false });

  // ───────── CommandPalette ─────────
  useEditorStore.setState({ commandPaletteOpen: true });
  await withM(<CommandPalette />, async (m) => {
    snap("CommandPalette", m);
    await over([...m.host.querySelectorAll("button")][3]); snap("CommandPalette.hover", m);
    await type(m.host.querySelector("input") as HTMLInputElement, "查找");
    snap("CommandPalette.typed", m);
    await type(m.host.querySelector("input") as HTMLInputElement, "zzz");
    snap("CommandPalette.noMatch", m);
  });
  useEditorStore.setState({ commandPaletteOpen: false });

  // ───────── FindReplace ─────────
  useSearchStore.setState({ isOpen: true, mode: "find", query: "hello", caseSensitive: true, useRegex: false });
  await withM(<FindReplace />, async (m) => {
    await tick(260);
    snap("FindReplace.find", m);
    await click(btnByTitle(m.host, "区分大小写"));
    await click(btnByTitle(m.host, "正则表达式"));
    snap("FindReplace.find.toggled", m);
    const caseBtn = btnByTitle(m.host, "区分大小写");
    await over(caseBtn); snap("FindReplace.find.hover", m);
    await out(caseBtn);
  });
  useSearchStore.setState({ mode: "replace", replaceQuery: "hi", caseSensitive: false, useRegex: true });
  await withM(<FindReplace />, async (m) => { await tick(260); snap("FindReplace.replace", m); });
  useSearchStore.setState({ isOpen: false });
  await withM(<FindReplace />, async (m) => { snap("FindReplace.closed", m); });

  // ───────── GlobalSearch ─────────
  await withM(<GlobalSearch />, async (m) => {
    snap("GlobalSearch", m);
    await type(m.host.querySelector("input") as HTMLInputElement, "关键词");
    await click(btnByTitle(m.host, "区分大小写"));
    snap("GlobalSearch.typed", m);
  });

  // ───────── ToolsPanel ─────────
  const nowSpy = vi.spyOn(Date, "now").mockReturnValue(1700000000000);
  await withM(<ToolsPanel />, async (m) => {
    snap("ToolsPanel.json", m);
    for (const [label, key] of [["Base64", "base64"], ["时间戳", "timestamp"], ["颜色", "color"], ["正则", "regex"], ["JSON 格式化", "json2"]] as const) {
      await click(btnByText(m.host, label));
      snap(`ToolsPanel.${key}`, m);
    }
  });
  nowSpy.mockRestore();

  // ───────── PluginPanel ─────────
  usePluginStore.setState(PLUGINS);
  await withM(<PluginPanel />, async (m) => { snap("PluginPanel", m); });

  // ───────── HttpBlockBar ─────────
  await withM(<HttpBlockBar content={HTTP_CONTENT} />, async (m) => { snap("HttpBlockBar", m); });
  await withM(<HttpBlockBar content="nothing" />, async (m) => { snap("HttpBlockBar.empty", m); });

  // ───────── HttpResultPanel ─────────
  await withM(<HttpResultPanel />, async (m) => { snap("HttpResultPanel.idle", m); });
  useHttpStore.setState({ sending: true, lastRequestUrl: "http://localhost/x", lastRequestMethod: "POST" });
  await withM(<HttpResultPanel />, async (m) => { snap("HttpResultPanel.sending", m); });
  useHttpStore.setState({ sending: false, lastError: "boom", lastRequestUrl: null });
  await withM(<HttpResultPanel />, async (m) => { snap("HttpResultPanel.error", m); });
  useHttpStore.setState({ lastResponse: RESPONSE, lastResponseBlockName: "块名", lastRequestUrl: "http://localhost/x", lastRequestMethod: "GET" });
  await withM(<HttpResultPanel />, async (m) => {
    snap("HttpResultPanel.response", m);
    await over(btnByText(m.host, "Raw")); snap("HttpResultPanel.hoverTab", m);
    await click(btnByText(m.host, "Raw")); snap("HttpResultPanel.raw", m);
    await click(btnByText(m.host, "Headers (2)")); snap("HttpResultPanel.headers", m);
  });

  // ───────── HttpPanel ─────────
  await withM(<HttpPanel />, async (m) => { snap("HttpPanel.noRoot", m); });
  seed(skin);
  useSettingsStore.setState({ httpRootDir: "/tmp/http-test" });
  useHttpStore.setState({
    envsByDir: { "/tmp/http-test": { dev: { baseUrl: "http://dev" }, prod: { baseUrl: "http://prod" } }, "/tmp/http-test/sub": { sub: { baseUrl: "http://sub" } } },
    activeEnvDir: "/tmp/http-test", activeEnvName: "dev",
  });
  invokeMock.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
    if (cmd === "list_directory" && args?.path === "/tmp/http-test") return [DIR_SUB, FILE_A];
    return [];
  });
  await withM(<HttpPanel />, async (m) => {
    await settle();
    snap("HttpPanel.root", m);
    await over(m.host.querySelector('[data-path="/tmp/http-test/a.http"]') as HTMLElement); snap("HttpPanel.rowHover", m);
    await out(m.host.querySelector('[data-path="/tmp/http-test/a.http"]') as HTMLElement);
    const newRootBtn = btnByTitle(m.host, "新建根级文件夹");
    await over(newRootBtn); snap("HttpPanel.hoverNewRoot", m);
    await out(newRootBtn);
    await click(btnByTitle(m.host, "重命名")); snap("HttpPanel.renaming", m);
    await click(m.host.querySelector('[data-path="/tmp/http-test/sub"]') as HTMLElement);
    await settle();
    snap("HttpPanel.dirOpen", m);
    await click(btnByText(m.host, "prod"));
    snap("HttpPanel.envPicked", m);
  });

  // ───────── UpdateBanner ─────────
  useUpdateStore.setState({ phase: "available", version: "9.9.9", notes: "说明\n第二行" });
  await withM(<UpdateBanner />, async (m) => {
    snap("UpdateBanner.available", m);
    const primary = btnByText(m.host, "立即更新");
    await over(primary); snap("UpdateBanner.primaryHover", m);
    await out(primary); snap("UpdateBanner.primaryOut", m);
    await click(btnByText(m.host, "查看更新说明 ▼")); snap("UpdateBanner.notesOpen", m);
  });
  useUpdateStore.setState({ phase: "downloading", progress: 42 });
  await withM(<UpdateBanner />, async (m) => { snap("UpdateBanner.downloading", m); });
  useUpdateStore.setState({ phase: "ready" });
  await withM(<UpdateBanner />, async (m) => {
    snap("UpdateBanner.ready", m);
    await over(btnByText(m.host, "重启并更新")); snap("UpdateBanner.readyHover", m);
  });
  useUpdateStore.setState({ phase: "error", error: "x" });
  await withM(<UpdateBanner />, async (m) => {
    snap("UpdateBanner.error", m);
    const closeX = btnByTitle(m.host, "关闭");
    await over(closeX); snap("UpdateBanner.errorCloseHover", m);
    await out(closeX); snap("UpdateBanner.errorCloseOut", m);
  });
  useUpdateStore.setState({ phase: "idle" });
  await withM(<UpdateBanner />, async (m) => { snap("UpdateBanner.idle", m); });

  // ───────── UpdateButton ─────────
  for (const phase of PHASES) {
    seed(skin);
    useUpdateStore.setState({ phase, progress: 7 });
    await withM(<UpdateButton />, async (m) => {
      snap(`UpdateButton.${phase}`, m);
      const b = m.host.querySelector("button") as HTMLElement;
      await over(b); snap(`UpdateButton.${phase}.hover`, m);
      await out(b); snap(`UpdateButton.${phase}.out`, m);
    });
  }

  // ───────── DiffViewImpl ─────────
  await withM(<DiffViewImpl />, async (m) => { snap("DiffViewImpl", m); });
  seed(skin); useTabStore.setState({ tabs: [], activeTabId: null });
  await withM(<DiffViewImpl />, async (m) => { snap("DiffViewImpl.noTabs", m); });

  // ───────── TitleBar ─────────
  // IS_MAC / IS_TAURI 在模块求值时定死：只能动态导入，resetModules 后重导入才能换环境；
  // 重导入会得到全新的 store 实例，播种也要用这批新实例。
  const happyUA = navigator.userAgent;
  const setEnv = (mode: "default" | "mac" | "win") => {
    if (mode === "default") delete (navigator as { userAgent?: string }).userAgent;
    else {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value: mode === "mac"
          ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"
          : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
      });
    }
    if (mode === "win") (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    else delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  };
  async function loadTitleBar(mode: "default" | "mac" | "win", withMd: boolean) {
    setEnv(mode);
    vi.resetModules();
    const [mod, settings, tabs, editor] = await Promise.all([
      import("@/components/Layout/TitleBar"),
      import("@/store/settingsStore"),
      import("@/store/tabStore"),
      import("@/store/editorStore"),
    ]);
    settings.useSettingsStore.setState({ skin, fontSize: 14, wordWrap: false, showLineEndings: true });
    tabs.useTabStore.setState({ tabs: TABS.map((t) => ({ ...t })), activeTabId: "t1" });
    editor.useEditorStore.setState({ markdownPreviewVisible: withMd });
    return { TitleBar: mod.default, tabs, editor };
  }

  {
    const { TitleBar } = await loadTitleBar("default", true);
    await withM(<TitleBar />, async (m) => {
      snap("TitleBar", m);
      const newBtn = btnByTitle(m.host, "新建便签 (⌘N)");
      await over(newBtn); snap("TitleBar.hoverNew", m);
      await out(newBtn); snap("TitleBar.unhoverNew", m);
      const mdBtn = btnByTitle(m.host, "返回编辑模式");
      await over(mdBtn); snap("TitleBar.hoverMd", m);
      await out(mdBtn);
      const settingsBtn = btnByTitle(m.host, "编辑设置");
      await over(settingsBtn); await click(settingsBtn);
      snap("TitleBar.menu", m);
      await out(settingsBtn); snap("TitleBar.menu.settingsOut", m);
      await click(btnByText(m.host, "14px")); snap("TitleBar.menu.fontOpen", m);
      await over(btnByText(m.host, "15px")); snap("TitleBar.menu.fontOptHover", m);
      await out(btnByText(m.host, "15px")); snap("TitleBar.menu.fontOptOut", m);
      await click(btnByText(m.host, "16px")); snap("TitleBar.menu.fontPicked", m);
      await click(btnByTitle(m.host, "缩小字体 (⌘-)")); snap("TitleBar.menu.fontMinus", m);
      await click(btnByTitle(m.host, "放大字体 (⌘+)"));
      await click(btnByTitle(m.host, "已关闭自动换行（点击开启）")); snap("TitleBar.menu.wrapOn", m);
      await click(btnByTitle(m.host, "已显示换行符：行尾 CRLF = Windows 换行，LF = Mac/Linux 换行（点击关闭）")); snap("TitleBar.menu.leOff", m);
      await click(btnByText(m.host, "UTF-8")); snap("TitleBar.menu.encOpen", m);
      await click(btnByText(m.host, "GBK")); snap("TitleBar.menu.encPicked", m);
      await over(btnByTitle(m.host, "保存 (⌘S)")); snap("TitleBar.menu.hoverSave", m);
      await click(settingsBtn); snap("TitleBar.menuClosed", m);
    });
  }
  {
    const { TitleBar, tabs } = await loadTitleBar("default", true);
    tabs.useTabStore.setState({ tabs: [], activeTabId: null });
    await withM(<TitleBar />, async (m) => { snap("TitleBar.noTab", m); });
  }
  {
    const { TitleBar } = await loadTitleBar("default", false);
    await withM(<TitleBar />, async (m) => {
      snap("TitleBar.mdHidden", m);
      const mdBtn = btnByTitle(m.host, "切换到预览模式");
      await click(mdBtn); snap("TitleBar.mdOn", m);
      await over(mdBtn); snap("TitleBar.mdOnHover", m);
    });
  }
  for (const mode of ["mac", "win"] as const) {
    const { TitleBar } = await loadTitleBar(mode, false);
    await withM(<TitleBar />, async (m) => {
      snap(`TitleBar.${mode}`, m);
      await click(btnByTitle(m.host, "编辑设置"));
      snap(`TitleBar.${mode}.menu`, m);
      await click(btnByTitle(m.host, "编辑设置"));
      if (mode === "win") {
        // Windows 自绘窗口控制：悬停配色（关闭 = #e81123 红底白字）在任何皮肤下都不许动
        await over(btnByTitle(m.host, "关闭")); snap("TitleBar.win.closeHover", m);
        await out(btnByTitle(m.host, "关闭")); snap("TitleBar.win.closeOut", m);
        await over(btnByTitle(m.host, "最小化")); snap("TitleBar.win.minHover", m);
        await out(btnByTitle(m.host, "最小化"));
        await over(btnByTitle(m.host, "最大化 / 还原")); snap("TitleBar.win.maxHover", m);
        await out(btnByTitle(m.host, "最大化 / 还原"));
        snap("TitleBar.win.controlsOut", m);
      }
    });
  }
  setEnv("default");
  expect(navigator.userAgent).toBe(happyUA);
  vi.resetModules();
  return G;
}

describe("非星夜皮肤零改动守卫（默认 / 少女粉）", () => {
  it("18 个组件 122 个状态的 DOM 与内联样式逻辑值，与星夜流心改造前的基线一致；少女粉与默认完全相同", async () => {
    const base = await collect("default");
    const pink = await collect("pink");
    expect(Object.keys(base)).toHaveLength(122);
    // 少女粉与默认皮肤走的是同一套原样式，DOM 必须完全相同
    expect(digests(pink)).toEqual(digests(base));
    // 与改造前基线逐字节一致（更新方式见文件头）
    expect(digests(base)).toMatchInlineSnapshot(`
      {
        "CommandPalette": "b1abddd2110cbf8a5a095d1281fa025570adb687722114cab448efe6dd7cdd68",
        "CommandPalette.hover": "e50f954fe761a75bbb8d8f84b30ca20cf3fd66fb7c0614b21da8995d0a9bc2dd",
        "CommandPalette.noMatch": "e41f9ffc6b8c071cbfbb694eaafb6c6e2f8a9d14af71db83994106cb8f33b94a",
        "CommandPalette.typed": "6f586fbcc8bec81de90bdcc94879d6999384934d3f423dde9a6f814b37f7a0f7",
        "ContextMenu": "f9d2ec57f55da2ab087b8e4ecee07bca8323e60820558c9177c9cfa400e9561a",
        "ContextMenu.hover": "bb01234e1606f33bc00c7431436da36392f7c2e07fd31e39924e51ee9493ce9d",
        "ContextMenu.hoverDanger": "02e5fe80fb1394f2a072ecaf41fbd224ea634a96727eb977d2aec98da60e5efa",
        "ContextMenu.hoverDisabled": "f142ea46bf998d82814bb5eafaec2d7f1503aeb9f9e4308a25729cd69932fcc7",
        "ContextMenu.out": "f142ea46bf998d82814bb5eafaec2d7f1503aeb9f9e4308a25729cd69932fcc7",
        "DiffViewImpl": "da45782a36677a7616a53b2709af5646236a1669159fef27fffb48c123b30301",
        "DiffViewImpl.noTabs": "88cfbf4102b1f5bf40f14852da63b98c57777e2941b3184c130c20e79915550b",
        "Dropdown": "46964c107f89248890465172cbfe274958203343209892509a05ac31c3289822",
        "Dropdown.afterPick": "46964c107f89248890465172cbfe274958203343209892509a05ac31c3289822",
        "Dropdown.open": "98369494ec6e63b8eb7bc0873be8806470b987a12f9cf465d799f706b1866abf",
        "Dropdown.open.rowHover": "7deb2c3a2ff95ff3f73f47974db72e519bc87ea1ee4f3f29ea86135a37d1c4c2",
        "Dropdown.open.rowOut": "d510d63fc8856bfe0caa51d2bdf7305fbe5f3b4d6f84421d8a395d4e7a110764",
        "Dropdown.open.selectedOut": "d510d63fc8856bfe0caa51d2bdf7305fbe5f3b4d6f84421d8a395d4e7a110764",
        "FindReplace.closed": "bcdf16014579482adf93a35c87afa1a7e2589b7854f895498243768812c8f39a",
        "FindReplace.find": "63d1c5ac3f66cb851b418f6d2e8ef63f1c8410ab3ec4f7ce62159bb0e5209bdc",
        "FindReplace.find.hover": "eef761f0cb364af0900d1c7da8ffd424056fc3531e635689e5e221bb6b29c389",
        "FindReplace.find.toggled": "eef761f0cb364af0900d1c7da8ffd424056fc3531e635689e5e221bb6b29c389",
        "FindReplace.replace": "a2505a405228430455cfe6bffdd2d56bcc97654cbb43db4b4157d87118b32e55",
        "GlobalSearch": "67777068576186088b70653e172d75ddaf51c40aa63cf0848f3d5f6521c61579",
        "GlobalSearch.typed": "9013ef2f23388ba16b0489f1333076a5ea70244d21f3f704c75e7dee5ee81839",
        "GoToLine": "70ed366acc4196ad056223ff54baf0b30ccf5655e3bdc4ca811ad7fd151bad71",
        "GoToLine.typed": "c2ffbdb03bf8497caedb282857aee52aeaab2dbb0f88f56544c9a6d342093b70",
        "HttpBlockBar": "4807795501480a1733c23342b78224f1f93f54ef46245b5855a1e6a37d048ef5",
        "HttpBlockBar.empty": "bcdf16014579482adf93a35c87afa1a7e2589b7854f895498243768812c8f39a",
        "HttpPanel.dirOpen": "2bd2600bc03c65c6cf8951cab1eb6a321434348bdf51a18fa740428e42185b25",
        "HttpPanel.envPicked": "909ece471247d89b93ccfa32ae09a0411e75732fd9f805b1b2d2440023eaa66c",
        "HttpPanel.hoverNewRoot": "545d6ef50e15333623c64f97ff1229b3f3e0723381999df9cf0983c05a2843c7",
        "HttpPanel.noRoot": "844060617a172a92de450f053902b40a77abf17f84b062f2f25d4ce749945ff4",
        "HttpPanel.renaming": "12a620726edf33ebef4d3ab9e6f678d2a7815582976ad81eab8f66be0e0e498b",
        "HttpPanel.root": "291a3e08698d3b27e5461dd9da6ff85ee11f495b3d23698165d989c0e639df56",
        "HttpPanel.rowHover": "eb7a6d8f1be42346f8ffef015010f4b0c59582d77f6c157f25ff786542c74f7e",
        "HttpResultPanel.error": "c24bf7b5626e72f050c504abc75f08018d3b05b5e7c5fe72e2478663c0d6980c",
        "HttpResultPanel.headers": "e7db510bd269a745cc2cf72140c018a92603a7caddbb9170e80af9983db98fcf",
        "HttpResultPanel.hoverTab": "0bbcf6b6cfaa700264e61c450cbc87288902e206d3957c9dc09a1c8c63cdc0d3",
        "HttpResultPanel.idle": "11b1bb3caa17c56077b61916320f7a4c392a1b8380bba1cd60d9614fbc9c9280",
        "HttpResultPanel.raw": "34309718b3e95150694b73731004f687f43286f9def954dcc33356a493e7ad5d",
        "HttpResultPanel.response": "0bbcf6b6cfaa700264e61c450cbc87288902e206d3957c9dc09a1c8c63cdc0d3",
        "HttpResultPanel.sending": "395dbeabaaafceb451c38a3f1be962dff7760c57449fffd4bbf1e96d51c17041",
        "Modal": "282808c03465d175678484948e170784e91132f81d2167e52bbb8329ef283711",
        "Modal.bare": "b8bb8a9aceee66f2433620bc79346d9dc96ee8330f16246fe76902fc488679b4",
        "Modal.closeHover": "da8bcc35f7348488fb5df2f3999ee1539ac9ab1f3e1ed9010af558507ef7f243",
        "Modal.closeOut": "75c9896307b1109ed7f8ff42ffcf2e93d9526eda3f3c5935cb8c95d59a5eda37",
        "Modal.closed": "bcdf16014579482adf93a35c87afa1a7e2589b7854f895498243768812c8f39a",
        "PluginPanel": "6d52fc6cbfcd88893cdc87c39be2b252ba862d517cc069c9621d9cf618a76d2b",
        "QuickOpen": "cf67f4d8f8964e1fb4c4b2cc73576673a35879793a6448582db6211e69f78dd9",
        "QuickOpen.noMatch": "c43451319e44b066ef0cee1122b628c0325379a6a3372d32dffae5e398db7537",
        "QuickOpen.typed": "fa8c63d1625d5e3e99fba29d59e5111ad959829752e00357ecb637ec14bd29c8",
        "StatusBar": "d0e9024d35c3d52860fbf0264801867ff752881993baed4f22b6ab7ac9b48446",
        "StatusBar.noTab": "c48bab7865ad73e507215891e8104e8389630e317c68a8f30da01e00e06e0de1",
        "StatusBar.size": "d0e9024d35c3d52860fbf0264801867ff752881993baed4f22b6ab7ac9b48446",
        "TitleBar": "ad1d32b83d4ab94329792829811059b9a8071a212162e82a9994ff863b632620",
        "TitleBar.hoverMd": "08ea36d6c72e6362ba1b322dfabb7b4a0504cddadfa8351a3f2f00c293f1f073",
        "TitleBar.hoverNew": "10f80d4a4e27ec5e5d7d0d3987f17209c869314a0058cd4426eeced60a41eab2",
        "TitleBar.mac": "ad91aa105ecea0a85b7c199b35e3d12a17f6b8b26bdff48ac682f574c24cb7c7",
        "TitleBar.mac.menu": "57abdba84d567df5c0453fe4e4a0e7b3a8f8b7c353e6579c103682246fbfe2ff",
        "TitleBar.mdHidden": "5be0490d3a59da1b73c3e7dc57750e1d24e04d37b597446fb35c573b47c0f60e",
        "TitleBar.mdOn": "ad1d32b83d4ab94329792829811059b9a8071a212162e82a9994ff863b632620",
        "TitleBar.mdOnHover": "ad1d32b83d4ab94329792829811059b9a8071a212162e82a9994ff863b632620",
        "TitleBar.menu": "5dbb46ba553332f2868e993bd2d0fd8a1ede88f37560fe7aac09664cabfa4a13",
        "TitleBar.menu.encOpen": "b07ca43a2254d80334994ad3f772c00f19f8e72639aaf3da856c622a105bba44",
        "TitleBar.menu.encPicked": "8409de43cd65f5b3e18c7c288703ecd3d5024ffc01e0a50648dd58e9793aee64",
        "TitleBar.menu.fontMinus": "3856e845683dc3876c7bd014c967acce67a6d6ff93d0a5e58ffbc93451a24f20",
        "TitleBar.menu.fontOpen": "dd9a126c1d7a1e3be9b96ccc43a4a1158ea1a965b562a2eb7d15bf1534fe02b5",
        "TitleBar.menu.fontOptHover": "259a0cc6fee0895fec70d0d37f638300ed200455c2c3b381c02ae15c68ea25a1",
        "TitleBar.menu.fontOptOut": "e5ea1be15cbefac89c37a00b2cb1984223f7e56cb91d3f0b413839d4f963774d",
        "TitleBar.menu.fontPicked": "47d1135b4586bc77a7c0e30f666f06972c9b01df5eea69fad4dc164f940bdbf3",
        "TitleBar.menu.hoverSave": "a659ec1d3937cfd524fe7c4b25bea295e5be3a01b481597c3862f4e3b2c88ba5",
        "TitleBar.menu.leOff": "021f96a92ffe2e5a46e91e50f833517aac2c6f23d85225253fe946fd283f8d88",
        "TitleBar.menu.settingsOut": "77e64ce688e0e6248c90982d6cab5455fa217e8d4ba874909c56ee9661e272db",
        "TitleBar.menu.wrapOn": "9d485db0afa78d561451db1b0d4df4549ebf26b4083241e3db4d79370ee2eb3e",
        "TitleBar.menuClosed": "5dbc34229203f0416f204f53e1e699a374843033cd92a25eeff06318d6095083",
        "TitleBar.noTab": "4fe21cdca3100b34872eaea5de2e662827754307f2d62a9f8fe19dfac30a8db8",
        "TitleBar.unhoverNew": "08ea36d6c72e6362ba1b322dfabb7b4a0504cddadfa8351a3f2f00c293f1f073",
        "TitleBar.win": "f2419be78fd650007bfbdc9f1fecb2c375883a96c0994d161584b1dc17a0c8cc",
        "TitleBar.win.closeHover": "c1efd04ec3bc881cc73ea8251aa326f594fb0f6748b9ad8aee0841f448545c53",
        "TitleBar.win.closeOut": "1a85f6539d9f4506548a32358a8f4789bf40dac829b351c536deea53a64b9654",
        "TitleBar.win.controlsOut": "b00fb526dcf947d80b7f7aa3175feee559b2826ae545168c86014aa12e531181",
        "TitleBar.win.maxHover": "de190e1dcf8c9cae01c0057b5b0b495c4a8560871ce39b82899fcef6fbb4f19f",
        "TitleBar.win.menu": "25e0a378fb88e1c99c1d043953c2b9db821692adbbdd497af51c6c26740f6e42",
        "TitleBar.win.minHover": "8a8df2a2c9d6c096677f794381f77541cb5ed1920e137fee6b62b75994c03e57",
        "ToolsPanel.base64": "72243423edec550086180a86f1fc7102d060a087f5ccc737a6085cc910cf82df",
        "ToolsPanel.color": "55dfb6e628f2f7ca00c1a2ba44131fb3a580d8f2b2943f2750ef05ebbe2e5719",
        "ToolsPanel.json": "3ba1b4aa423eafe6bc3441ab7dc6486518651ee3836d13fbd571e00f38be9825",
        "ToolsPanel.json2": "3ba1b4aa423eafe6bc3441ab7dc6486518651ee3836d13fbd571e00f38be9825",
        "ToolsPanel.regex": "05c60467f963b1c93b1b74d9aea5f3a48becb63de009faafb9083a136c86faf4",
        "ToolsPanel.timestamp": "b1a6cdfe8a8bc8d46e79474cd9539bbdd8fee6066f83e3d9cfb9a1cfd2ee946c",
        "UpdateBanner.available": "0ec6a702871cc9b6516ad1b006f6e227eebfc7d71d41df8a5f8c1fba93a2534c",
        "UpdateBanner.downloading": "0fdcbe51bac6484713c6bce07328a1fcca9458c34877ff4795e00f2b35eeecaa",
        "UpdateBanner.error": "52678901f0e2e55272da8e8cef939736203f1be86cf3f13e5ab9d0de2f7ca11a",
        "UpdateBanner.errorCloseHover": "a54ab62138883157986d6891b689bb42e089a3b9df94f21e646170c9a93b0144",
        "UpdateBanner.errorCloseOut": "52678901f0e2e55272da8e8cef939736203f1be86cf3f13e5ab9d0de2f7ca11a",
        "UpdateBanner.idle": "bcdf16014579482adf93a35c87afa1a7e2589b7854f895498243768812c8f39a",
        "UpdateBanner.notesOpen": "37a3765818df84055addd8d1005e2917be7b59a6ba4438391e63422388138557",
        "UpdateBanner.primaryHover": "28b17e30a650e714940cb26de2a7a6af999d643de245eef5d9f8b5738ba3eabc",
        "UpdateBanner.primaryOut": "0ec6a702871cc9b6516ad1b006f6e227eebfc7d71d41df8a5f8c1fba93a2534c",
        "UpdateBanner.ready": "55e5f0b24602c65f96494eb147bc64e4fa0bbad3e1984f488dce7628f7d99a7a",
        "UpdateBanner.readyHover": "36538791e963ff4751b84bca9639af9ed4f23d83f1565f88499d6fd2eae90747",
        "UpdateButton.available": "e49fd288a8ffe1628f1c9709b5a719281da26e79354375f7d91c748a7302da75",
        "UpdateButton.available.hover": "4d6010a4fda690c354207c84ab758a71ddd643d5d3fb6e9315081248e7173a07",
        "UpdateButton.available.out": "e49fd288a8ffe1628f1c9709b5a719281da26e79354375f7d91c748a7302da75",
        "UpdateButton.checking": "07bb1e5a5cde9bf7ea4c3c48c15f97367422febd64309eeb0553b3a3624ef242",
        "UpdateButton.checking.hover": "07bb1e5a5cde9bf7ea4c3c48c15f97367422febd64309eeb0553b3a3624ef242",
        "UpdateButton.checking.out": "07bb1e5a5cde9bf7ea4c3c48c15f97367422febd64309eeb0553b3a3624ef242",
        "UpdateButton.downloading": "ce8d8496d68d206946fdbd85f3b4bd64d59931619fc98c01470f0e5ee1806d8e",
        "UpdateButton.downloading.hover": "ce8d8496d68d206946fdbd85f3b4bd64d59931619fc98c01470f0e5ee1806d8e",
        "UpdateButton.downloading.out": "ce8d8496d68d206946fdbd85f3b4bd64d59931619fc98c01470f0e5ee1806d8e",
        "UpdateButton.error": "b990b51e82c4bc0102c97997e7ed5549b5084513e065811623c027746c1cfbb0",
        "UpdateButton.error.hover": "b7ecea9a95936a793b86c6a8c09ac780a707cb9e9b81a2a92643d5398583d098",
        "UpdateButton.error.out": "b990b51e82c4bc0102c97997e7ed5549b5084513e065811623c027746c1cfbb0",
        "UpdateButton.idle": "d134e8d972599360595d9638b2d953743008026f8828da1b5248e41c0086a016",
        "UpdateButton.idle.hover": "cf8f40cea8b4a1dee987c4d495ef278cc730a98dacbd6c6bb0c4870057c26135",
        "UpdateButton.idle.out": "d134e8d972599360595d9638b2d953743008026f8828da1b5248e41c0086a016",
        "UpdateButton.ready": "08425e8210bfa7df50b3b121f4c77b0c35142b1b5175f000c0d8fae636e0de85",
        "UpdateButton.ready.hover": "08425e8210bfa7df50b3b121f4c77b0c35142b1b5175f000c0d8fae636e0de85",
        "UpdateButton.ready.out": "08425e8210bfa7df50b3b121f4c77b0c35142b1b5175f000c0d8fae636e0de85",
        "UpdateButton.up-to-date": "d134e8d972599360595d9638b2d953743008026f8828da1b5248e41c0086a016",
        "UpdateButton.up-to-date.hover": "cf8f40cea8b4a1dee987c4d495ef278cc730a98dacbd6c6bb0c4870057c26135",
        "UpdateButton.up-to-date.out": "d134e8d972599360595d9638b2d953743008026f8828da1b5248e41c0086a016",
      }
    `);
  });
});
