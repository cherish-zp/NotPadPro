/**
 * 编辑器接入「星夜流心」视觉契约的纯逻辑层。
 *
 * - 「有效深色」：以 <html> 上的 .dark 为准（App 与 settingsStore 已保证它与 主题/皮肤 同步，
 *   星夜流心强制深色）。CodeMirror 的基础主题此前固定走 light 分支——未被项目覆盖的
 *   `.cm-specialChar` / `.cm-panels` / `.cm-button` / `.cm-textfield` 等都是浅色硬编码。
 * - 订阅用 MutationObserver 监听根元素的 class；环境没有 MutationObserver 或订阅失败时
 *   安全降级为「创建时读一次、不订阅」，绝不影响编辑器本身。
 * - 光标：星夜流心下常亮不闪烁（呼吸交给 starryFlow.css），其它皮肤保持 CodeMirror 默认 1200ms。
 */

import { useEffect, useState } from "react";
import type { Extension } from "@codemirror/state";
import { EditorView, drawSelection } from "@codemirror/view";

/**
 * 编辑区宿主 / Markdown 预览的底色：星夜流心用薄纱 --sf-veil（文字区压暗保证可读、
 * 右侧留白逐渐透开），其它皮肤回落到不透明的 --bg-primary。
 * --sf-veil 的值本身是 linear-gradient(...)，只能作 background 用。
 */
export const EDITOR_SURFACE_BACKGROUND = "var(--sf-veil, var(--bg-primary))";

/** 「强调色底上的文字」：星夜流心下 --bg-primary 是透明的，必须换成不透明的 --bg-solid */
export const ON_ACCENT_TEXT_COLOR = "var(--bg-solid, var(--bg-primary))";

/** 根元素是否声明了深色：只认完整的 class 令牌（contains），不会被 darker / not-dark 之类误导 */
export function isDarkRoot(root: HTMLElement | null | undefined): boolean {
  if (!root || typeof root.classList === "undefined" || root.classList === null) return false;
  try {
    return root.classList.contains("dark");
  } catch {
    return false;
  }
}

/** 读取当前的有效深色；没有 document（SSR / node）时为 false */
export function readEffectiveDark(): boolean {
  if (typeof document === "undefined" || !document.documentElement) return false;
  return isDarkRoot(document.documentElement);
}

/** 订阅目标与选项：根元素的 class 属性 */
export function darkClassObserverInit(root: HTMLElement): { target: HTMLElement; options: MutationObserverInit } {
  return { target: root, options: { attributes: true, attributeFilter: ["class"] } };
}

/**
 * 订阅根元素 class 变化，变化后按「根元素的最新状态」回调（结论来自读 classList，而不是猜变更记录，
 * 所以同一批变化只会报出最终状态）。返回退订函数，可重复调用。
 */
export function observeDarkClass(
  root: HTMLElement | null | undefined,
  onChange: (dark: boolean) => void
): () => void {
  if (!root || typeof MutationObserver === "undefined") return () => {};
  let observer: MutationObserver | null = null;
  try {
    const { target, options } = darkClassObserverInit(root);
    observer = new MutationObserver((records) => {
      // 部分环境不遵守 attributeFilter：这里再按属性名筛一遍，只对 class 变化作答
      if (records.length > 0 && !records.some((r) => r.attributeName === "class")) return;
      onChange(isDarkRoot(target));
    });
    observer.observe(target, options);
  } catch {
    return () => {};
  }
  const owned = observer;
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    try {
      owned.disconnect();
    } catch {
      /* 断开失败不影响任何功能 */
    }
  };
}

/** 组件侧的「有效深色」：初值读一次 html.dark，之后跟随 class 变化 */
export function useEffectiveDark(): boolean {
  const [dark, setDark] = useState(readEffectiveDark);
  useEffect(() => {
    setDark(readEffectiveDark());
    return observeDarkClass(typeof document !== "undefined" ? document.documentElement : null, setDark);
  }, []);
  return dark;
}

/**
 * 选区 / 光标绘制。星夜流心 → cursorBlinkRate: 0（常亮，呼吸由样式表负责）；
 * 其它皮肤 → 与默认 drawSelection() 完全一致。选区层 / 光标层 / 隐藏原生选区的链路两种模式相同。
 */
export function selectionDrawExtension(starry: boolean): Extension {
  return starry ? drawSelection({ cursorBlinkRate: 0 }) : drawSelection();
}

/** 项目主题 + CodeMirror 基础主题的明暗分支 */
export function themeExtension(projectTheme: Extension, dark: boolean): Extension {
  return [projectTheme, EditorView.darkTheme.of(dark)];
}
