// @vitest-environment happy-dom
// 便签 / 文件行 TabItem 的「星夜流心」接入测试。
//
// 两类断言并重：
//   1) 星夜皮肤：行挂 sf-item，选中再加 sf-selected / sf-flow-line / sf-flow-border；
//      不写会盖掉类样式的内联值；左侧 2px 边框保持透明占位（动效不改变布局）；
//      强调色圆点呼吸（sf-dot）、关闭按钮交给 .sf-close；
//   2) 非星夜皮肤（默认 / 少女粉）：零改动——没有任何 sf- 类，内联样式与悬停脚本与改造前逐项一致。
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as PropertySymbol from "happy-dom/lib/PropertySymbol.js";
import TabItem from "./TabItem";
import { useSettingsStore } from "@/store/settingsStore";
import type { Tab } from "@/types";

// React 19 要求在 act 环境中显式标记
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * happy-dom 解析含 var() 的简写属性时会丢信息（border-left: 2px solid var(--accent) 会被拆成
 * 三个值全是 var(--accent) 的 longhand；悬停脚本二次赋值后读到的还是旧值），直接读 CSSOM
 * 核对不了「组件到底写了什么」。这里改为记录每一次写入内联 style 的原始字符串：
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

/** 行容器里与皮肤 / 选中态无关的布局内联值 */
const ROW_LAYOUT = {
  display: "flex",
  "align-items": "center",
  gap: "0",
  padding: "5px 6px 5px 0",
  cursor: "pointer",
  position: "relative",
  "min-height": "30px",
  "margin-bottom": "2px", // 行间 2px 间距（精修）
  "border-radius": "6px", // 圆角行（精修）
};

/** 星夜下允许与默认皮肤不同的行内联属性：底色 / 左边框颜色 / 过渡交给类，另加圆角与裁切 */
const ROW_SKIN_PROPS = ["background", "border-left", "transition", "border-radius", "overflow"];

let host: HTMLDivElement;
let root: Root | null = null;
let tabSeq = 0;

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
    id: `tab-${++tabSeq}`,
    name: "需求梳理",
    content: "",
    language: "plaintext",
    encoding: "UTF-8",
    lineEnding: "LF",
    indentSize: 2,
    indentType: "spaces",
    dirty: false,
    createdAt: 0,
    ...overrides,
  };
}

interface MountOptions {
  isActive?: boolean;
  /** 拖拽排序时相对本行的落点指示线 */
  dropIndicator?: "above" | "below";
}

/** 挂载一行便签，返回行容器 */
function mountRow(tab: Tab, { isActive = false, dropIndicator }: MountOptions = {}): HTMLElement {
  if (root) act(() => root!.unmount());
  host?.remove();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      <TabItem
        tab={tab}
        isActive={isActive}
        onSelect={noop}
        onClose={noop}
        onRename={noop}
        onContextMenu={noop}
        dropIndicator={dropIndicator ?? null}
      />
    );
  });
  return host.firstElementChild as HTMLElement;
}

/** 状态圆点：名称区的第一个 span（文档顺序上先于文件名 / 路径） */
const dotOf = (row: HTMLElement) => row.querySelector("span") as HTMLElement;
const closeOf = (row: HTMLElement) => row.querySelector("button") as HTMLElement;
const spanWithTitle = (row: HTMLElement, title: string) =>
  Array.from(row.querySelectorAll("span")).find((s) => s.getAttribute("title") === title) as HTMLElement;

/** React 的 onMouseEnter 由原生 mouseover 合成（relatedTarget 为空 = 从窗口外移入），需冒泡到根容器 */
function enter(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: null }));
  });
}

/** React 的 onMouseLeave 由原生 mouseout 合成（relatedTarget = 移去的元素） */
function leave(el: Element, to: Element | null = null) {
  act(() => {
    el.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: to }));
  });
}

beforeEach(() => {
  // store 是模块级单例：store 默认皮肤就是星夜流心，这里显式归位，测试内再按需切换
  useSettingsStore.setState({ skin: "starryFlow" });
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
});

describe("TabItem · 星夜流心", () => {
  it("选中行：挂 sf-item sf-selected sf-flow-line sf-flow-border + aria-selected=true；不写内联 background，左边框保持 2px 透明占位", () => {
    setSkin("starryFlow");
    const row = mountRow(makeTab(), { isActive: true });
    expect(classesOf(row)).toEqual(["sf-item", "sf-selected", "sf-flow-line", "sf-flow-border"]);
    expect(row.getAttribute("aria-selected")).toBe("true");
    // 选中 / 悬停底色全部交给类
    expect(propNames(row)).not.toContain("background");
    // 左边框不再上色，但 2px 占位保留（不因动效改变布局）
    expect(rawStyle(row)["border-left"]).toBe("2px solid transparent");
  });

  it("行是圆角裁切的定位上下文（流光边框 / 指示线的宿主要求）；过渡交给类，不内联 transition", () => {
    setSkin("starryFlow");
    for (const isActive of [true, false]) {
      const row = mountRow(makeTab(), { isActive });
      expect(rawStyle(row)).toEqual({
        ...ROW_LAYOUT,
        "border-left": "2px solid transparent",
        "border-radius": "6px",
        overflow: "hidden",
      });
    }
  });

  it("未选中行只有 sf-item，aria-selected=false；悬停 / 移出不写内联底色（.sf-item:hover 负责）", () => {
    setSkin("starryFlow");
    const row = mountRow(makeTab());
    expect(classesOf(row)).toEqual(["sf-item"]);
    expect(row.getAttribute("aria-selected")).toBe("false");
    const before = rawStyle(row);
    enter(row);
    expect(rawStyle(row)).toEqual(before);
    leave(row);
    expect(rawStyle(row)).toEqual(before);
  });

  it("强调色圆点挂 sf-dot（当前行且无自定义色）；未选中行的灰点与自定义色圆点都不挂，圆点内联样式不变", () => {
    setSkin("starryFlow");

    const active = mountRow(makeTab(), { isActive: true });
    expect(dotOf(active).className).toBe("sf-dot");
    expect(rawStyle(dotOf(active))).toEqual({
      width: "8px",
      height: "8px",
      "border-radius": "50%",
      background: "var(--accent)",
      "flex-shrink": "0",
      opacity: "0.4",
    });

    const idle = mountRow(makeTab());
    expect(dotOf(idle).getAttribute("class")).toBeNull();
    expect(rawStyle(dotOf(idle))).toMatchObject({ background: "var(--text-secondary)" });

    const colored = mountRow(makeTab({ color: "#f38ba8" }), { isActive: true });
    expect(dotOf(colored).getAttribute("class")).toBeNull();
    expect(rawStyle(dotOf(colored))).toMatchObject({ background: "#f38ba8", opacity: "1" });
  });

  it("关闭按钮：挂 sf-close、补 title / aria-label，不写内联 color / background，悬停脚本不生效", () => {
    setSkin("starryFlow");
    const row = mountRow(makeTab(), { isActive: true });
    const close = closeOf(row);
    expect(classesOf(close)).toEqual(["sf-close"]);
    expect(close.getAttribute("title")).toBe("关闭");
    expect(close.getAttribute("aria-label")).toBe("关闭");
    expect(rawStyle(close)).toEqual({
      display: "flex",
      "align-items": "center",
      "justify-content": "center",
      width: "20px",
      height: "20px",
      "border-radius": "4px",
      cursor: "pointer",
      "flex-shrink": "0",
      opacity: "1",
    });
    // 悬停 / 移出：类接管反馈，不再往内联样式里写 color / background
    enter(close);
    expect(propNames(close)).not.toContain("color");
    expect(propNames(close)).not.toContain("background");
    leave(close, row);
    expect(propNames(close)).not.toContain("color");
    expect(propNames(close)).not.toContain("background");
  });

  it("文件名 / 路径文字色走令牌（--text-primary / --text-secondary），行内没有硬编码色", () => {
    setSkin("starryFlow");
    const tab = makeTab({ filePath: "/Users/me/notes/需求梳理.md" });
    const row = mountRow(tab, { isActive: true });
    expect(rawStyle(spanWithTitle(row, tab.name))).toMatchObject({ color: "var(--text-primary)", "font-weight": "600" });
    expect(rawStyle(spanWithTitle(row, tab.filePath!))).toMatchObject({ color: "var(--text-secondary)" });

    const values = [row, ...row.querySelectorAll<HTMLElement>("*")].flatMap((el) => Object.values(rawStyle(el)));
    expect(values.filter((v) => /#[0-9a-f]{3,8}\b|rgba?\(/i.test(v))).toEqual([]);
  });

  it("拖拽落点指示线在星夜下仍完整可见：行被裁切，指示线贴行内缘（0px）而不是伸出 1px", () => {
    setSkin("starryFlow");
    for (const [pos, edge] of [["above", "top"], ["below", "bottom"]] as const) {
      const row = mountRow(makeTab(), { dropIndicator: pos });
      const line = row.firstElementChild as HTMLElement;
      expect(rawStyle(line)).toEqual({
        position: "absolute",
        left: "6px",
        right: "4px",
        height: "2px",
        "border-radius": "1px",
        background: "var(--accent)",
        "box-shadow": "0 0 4px var(--accent)",
        "pointer-events": "none",
        "z-index": "2",
        [edge]: "0",
      });
    }
  });

  it("动效不改变行的布局：几何类内联值与默认皮肤逐项一致", () => {
    for (const isActive of [true, false]) {
      setSkin("default");
      const plain = rawStyle(mountRow(makeTab(), { isActive }));
      setSkin("starryFlow");
      const starry = rawStyle(mountRow(makeTab(), { isActive }));
      const omit = (s: Record<string, string>) =>
        Object.fromEntries(Object.entries(s).filter(([k]) => !ROW_SKIN_PROPS.includes(k)));
      expect(omit(starry)).toEqual(omit(plain));
      // 左边框宽度 / 样式不变，只是不再上色
      expect(starry["border-left"]).toMatch(/^2px solid /);
      expect(plain["border-left"]).toMatch(/^2px solid /);
    }
  });
});

describe.each(["default", "pink"] as const)("TabItem · 非星夜皮肤（%s）零改动", (skin) => {
  it("没有任何 sf- 类，也不带星夜下才补的无障碍属性（aria-selected / 关闭按钮的 title 与 aria-label）", () => {
    setSkin(skin);
    const row = mountRow(makeTab({ filePath: "/Users/me/notes/需求梳理.md" }), { isActive: true });
    expect([row, ...row.querySelectorAll("*")].flatMap(classesOf).filter((c) => c.startsWith("sf-"))).toEqual([]);
    expect(row.hasAttribute("aria-selected")).toBe(false);
    const close = closeOf(row);
    expect(close.hasAttribute("title")).toBe(false);
    expect(close.hasAttribute("aria-label")).toBe(false);
  });

  it("选中行内联：background var(--row-selected)、左边框 2px solid var(--accent)；圆角 6 + 行距 2px（双皮肤精修）", () => {
    setSkin(skin);
    const row = mountRow(makeTab(), { isActive: true });
    expect(row.getAttribute("class")).toBeNull();
    expect(rawStyle(row)).toEqual({
      ...ROW_LAYOUT,
      background: "var(--row-selected, var(--bg-secondary))",
      "border-left": "2px solid var(--accent)",
      transition: "background 0.15s",
    });
  });

  it("未选中行：background transparent、左边框 2px solid transparent；悬停 → var(--bg-hover)（圆角灰底），移出还原", () => {
    setSkin(skin);
    const row = mountRow(makeTab());
    expect(rawStyle(row)).toEqual({
      ...ROW_LAYOUT,
      background: "transparent",
      "border-left": "2px solid transparent",
      transition: "background 0.15s",
    });
    enter(row);
    expect(rawStyle(row)).toMatchObject({ background: "var(--bg-hover)", "border-left": "2px solid transparent" });
    leave(row);
    expect(rawStyle(row)).toMatchObject({ background: "transparent" });
  });

  it("tab.color：左边框与圆点都用自定义色（选中才给左边框上色）", () => {
    setSkin(skin);
    const active = mountRow(makeTab({ color: "#f38ba8" }), { isActive: true });
    expect(rawStyle(active)["border-left"]).toBe("2px solid #f38ba8");
    expect(rawStyle(dotOf(active))).toMatchObject({ background: "#f38ba8" });
    const idle = mountRow(makeTab({ color: "#f38ba8" }));
    expect(rawStyle(idle)["border-left"]).toBe("2px solid transparent");
    expect(rawStyle(dotOf(idle))).toMatchObject({ background: "#f38ba8" });
  });

  it("关闭按钮：无 sf-close，保留内联 color / transparent 底，悬停脚本改底色与文字色、移出还原", () => {
    setSkin(skin);
    const row = mountRow(makeTab(), { isActive: true });
    const close = closeOf(row);
    expect(close.getAttribute("class")).toBeNull();
    expect(rawStyle(close)).toEqual({
      display: "flex",
      "align-items": "center",
      "justify-content": "center",
      width: "20px",
      height: "20px",
      "border-radius": "4px",
      color: "var(--text-secondary)",
      cursor: "pointer",
      "flex-shrink": "0",
      background: "transparent",
      opacity: "1",
    });

    enter(close);
    expect(rawStyle(close)).toMatchObject({ background: "var(--bg-hover)", color: "var(--text-primary)" });
    // 从关闭按钮移回行内：只触发关闭按钮的 mouseleave
    leave(close, row);
    expect(rawStyle(close)).toMatchObject({ background: "transparent", color: "var(--text-secondary)" });
  });

  it("拖拽落点指示线保持原来的 -1px（伸出行外缘）", () => {
    setSkin(skin);
    const above = mountRow(makeTab(), { dropIndicator: "above" });
    expect(rawStyle(above.firstElementChild as HTMLElement)).toMatchObject({ top: "-1px" });
    const below = mountRow(makeTab(), { dropIndicator: "below" });
    expect(rawStyle(below.firstElementChild as HTMLElement)).toMatchObject({ bottom: "-1px" });
  });
});

describe("TabItem · 与样式表的契约", () => {
  it("星夜下挂的每个 sf- 类都在 starryFlow.css 里有定义，且限定在 .skin-starry-flow 作用域内", () => {
    setSkin("starryFlow");
    const emitted = new Set<string>();
    for (const isActive of [true, false]) {
      const row = mountRow(makeTab(), { isActive });
      for (const el of [row, ...row.querySelectorAll("*")]) {
        for (const cls of classesOf(el)) if (cls.startsWith("sf-")) emitted.add(cls);
      }
    }
    expect([...emitted].sort()).toEqual(
      expect.arrayContaining(["sf-item", "sf-selected", "sf-flow-line", "sf-flow-border", "sf-dot", "sf-close"])
    );
    // happy-dom 环境下的全局 URL 不是 Node 的 URL，读文件要显式用 node:url 的
    const skinCss = readFileSync(new NodeURL("../../skins/starryFlow.css", import.meta.url), "utf8");
    for (const cls of emitted) {
      expect(skinCss, `${cls} 未在样式表中定义`).toMatch(new RegExp(`\\.skin-starry-flow \\.${cls}(?![\\w-])`));
    }
  });
});

describe("TabItem · 换肤往返不留残留", () => {
  it("默认 → 星夜 → 默认：类随皮肤增删，切回默认后内联样式与改造前一致", () => {
    setSkin("default");
    const row = mountRow(makeTab(), { isActive: true });
    const defaultRow = rawStyle(row);
    const defaultClose = rawStyle(closeOf(row));
    const defaultDot = rawStyle(dotOf(row));
    expect(classesOf(row)).toEqual([]);

    setSkin("starryFlow");
    expect(classesOf(row)).toEqual(["sf-item", "sf-selected", "sf-flow-line", "sf-flow-border"]);
    expect(propNames(row)).not.toContain("background");

    setSkin("default");
    expect(classesOf(row)).toEqual([]);
    expect(rawStyle(row)).toEqual(defaultRow);
    expect(rawStyle(closeOf(row))).toEqual(defaultClose);
    expect(rawStyle(dotOf(row))).toEqual(defaultDot);
  });

  it("默认皮肤下悬停过（脚本已往 DOM 写入内联值）再切到星夜：行与关闭按钮上残留的内联底色 / 文字色被清掉", () => {
    setSkin("default");
    const row = mountRow(makeTab(), { isActive: true });
    const close = closeOf(row);
    // 悬停后移出：关闭按钮的脚本在 DOM 上留下 background:transparent / color:var(--text-secondary)
    enter(close);
    leave(close, row);
    expect(rawStyle(close)).toMatchObject({ background: "transparent", color: "var(--text-secondary)" });
    // 停在关闭按钮上直接换肤：DOM 上是 background:var(--bg-hover)
    enter(close);
    expect(rawStyle(close)).toMatchObject({ background: "var(--bg-hover)" });

    setSkin("starryFlow");
    expect(propNames(row)).not.toContain("background");
    expect(propNames(close)).not.toContain("background");
    expect(propNames(close)).not.toContain("color");
  });
});

describe("TabItem · 非星夜金样（与改造前逐字节一致）", () => {
  /**
   * 非星夜皮肤下的两份记录合并后的 SHA-256：
   *   1) DOM 序列化结果 —— 结构、属性、文案；
   *   2) 内联样式「逻辑值」—— 每个元素每个属性最后一次写入的原始值。必须单独记这一份：
   *      happy-dom 的序列化会弄丢含 var() 的简写（border-left: 2px solid var(--accent) 被拆得只剩颜色）。
   * 若确实要有意改动 TabItem 在非星夜皮肤下的 DOM：同步修改实现后执行
   *   npx vitest run src/components/TabBar/TabItem.starry.dom.test.tsx -u
   * 更新基线，并人工确认 diff 只包含预期的状态。
   */
  function digest(row: HTMLElement): string {
    const logic = [row, ...row.querySelectorAll<HTMLElement>("*")]
      .map((el) => `${el.tagName}[${Object.entries(rawStyle(el)).map(([k, v]) => `${k}:${v}`).join(";")}]`)
      .join("\n");
    return createHash("sha256").update(`${row.outerHTML}\n${logic}`).digest("hex");
  }

  /** 采集非星夜皮肤下便签 / 文件行的全部状态 */
  function collectGolden(): Record<string, string> {
    const out: Record<string, string> = {};
    out.active = digest(mountRow(makeTab(), { isActive: true }));
    out.idle = digest(mountRow(makeTab()));

    // 未选中行：悬停 / 移出（底色随 hovered 状态变化）
    const idle = mountRow(makeTab());
    enter(idle); out.idleHover = digest(idle);
    leave(idle); out.idleLeave = digest(idle);

    // 关联磁盘文件的行：关闭按钮常显
    const file = makeTab({ filePath: "/Users/me/notes/需求梳理.md" });
    out.fileActive = digest(mountRow(file, { isActive: true }));
    out.fileIdle = digest(mountRow(file));

    // 自定义色 / 置顶 + 未保存
    out.coloredActive = digest(mountRow(makeTab({ color: "#f38ba8" }), { isActive: true }));
    out.coloredIdle = digest(mountRow(makeTab({ color: "#f38ba8" })));
    out.pinnedDirty = digest(mountRow(makeTab({ pinned: true, dirty: true }), { isActive: true }));

    // 关闭按钮悬停 / 移出
    const active = mountRow(file, { isActive: true });
    const close = closeOf(active);
    enter(close); out.closeHover = digest(active);
    leave(close, active); out.closeLeave = digest(active);

    // 拖拽落点指示线
    out.dropAbove = digest(mountRow(makeTab(), { dropIndicator: "above" }));
    out.dropBelow = digest(mountRow(makeTab(), { dropIndicator: "below" }));

    // 双击重命名
    const editing = mountRow(makeTab());
    act(() => {
      editing.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    out.editing = digest(editing);
    return out;
  }

  it("默认 / 少女粉下各状态的 DOM 与内联样式逻辑值，与精修后基线一致（冷蓝选中 / 2px 强调条 / 圆角行距），且两套皮肤完全相同", () => {
    setSkin("default");
    const base = collectGolden();
    setSkin("pink");
    expect(collectGolden()).toEqual(base);
    expect(base).toMatchInlineSnapshot(`
      {
        "active": "994b184c8a2d2f888d556a0e0715d8da85a7d43164b131c19ec05dc50573ddcf",
        "closeHover": "9267647ee4ae1a992cbca1763c482c597ac3e74f5c9aec89f46fe5639088c9d1",
        "closeLeave": "a7afb9d6b3e0321d1f3fa4e0a17f08b8c73f20f721a304819db486f72532be98",
        "coloredActive": "4ee7a2bb9497c20c623dded18497496b0dac60d9870b1dfb56949c054ac7d839",
        "coloredIdle": "af21dba856fe10d56fc8d8ec68f524c84188953fe0aa4b02a5f0cfa88e7bff79",
        "dropAbove": "0a86ea03c4819bc0f1701d6edadeca8b0a251f62cf163a0a73c453bbbb889f1f",
        "dropBelow": "42dd398b567b0d9d89180027d812731b12115f6716f169b55750451038283289",
        "editing": "284989b2b0b1cdac7a21d9a121dd394d1e492a75daf4e52410ba9289935cf92c",
        "fileActive": "59cf8482c29ede0c5a4b4ec0c95058075c3ca2c9206ecd68403e621afa69e0bb",
        "fileIdle": "c21ebdb0a1d8dd1f68110ca2cca9e3b20b6f6a0b0336edc9dcc9c9b07e47a5c3",
        "idle": "ff0d449b0f4702a549612ee4110620b38c2dd9ad59341ecdb7de2680150f19b4",
        "idleHover": "fd5dd3fa9b51d28c31bc64bfa3a636ee83b908429f7ff875932322de42b63b99",
        "idleLeave": "e0f441fbb6cffd6bb025d62ef60debb76f585c4c324b5936d6efb7765647d772",
        "pinnedDirty": "84fdb08afcd7e4224bc4d47c06ca901194545d1ce44fb59423758a3bc3a2599d",
      }
    `);
  });
});
