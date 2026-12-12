// @vitest-environment happy-dom
// 编辑器接入「星夜流心」视觉契约的纯逻辑层测试：
// 「有效深色」判定与订阅、光标 / 基础主题的 CodeMirror 扩展构造、宿主底色表达式。
// 需要 DOM（classList / MutationObserver），用 happy-dom；CodeMirror 只用到 EditorState
// 与不依赖布局测量的部分，happy-dom 足够。
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Compartment, EditorSelection, EditorState } from "@codemirror/state";
import { EditorView, drawSelection, getDrawSelectionConfig } from "@codemirror/view";
import {
  EDITOR_SURFACE_BACKGROUND,
  ON_ACCENT_TEXT_COLOR,
  isDarkRoot,
  darkClassObserverInit,
  observeDarkClass,
  readEffectiveDark,
  selectionDrawExtension,
  themeExtension,
  useEffectiveDark,
} from "./editorTheme";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/** MutationObserver 的回调在微任务里派发：等一个宏任务让回调落地 */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function makeRoot(className = ""): HTMLElement {
  const el = document.createElement("div");
  el.className = className;
  document.body.appendChild(el);
  return el;
}

function createView(extensions: NonNullable<Parameters<typeof EditorState.create>[0]>["extensions"]): EditorView {
  const el = document.createElement("div");
  document.body.appendChild(el);
  return new EditorView({ parent: el, state: EditorState.create({ extensions }) });
}

/** 与 starryHooks.dom.test.tsx 同款探针：把 hook 的返回值抓到 box.current */
function capture<T>(hook: () => T): { current: T; render: () => void; unmount: () => void } {
  const box = { current: undefined as unknown as T };
  const host = document.createElement("div");
  let root: Root;
  function Probe() {
    box.current = hook();
    return null;
  }
  return {
    get current() {
      return box.current;
    },
    render: () =>
      act(() => {
        root = createRoot(host);
        root.render(createElement(Probe));
      }),
    unmount: () =>
      act(() => {
        root.unmount();
      }),
  };
}

async function setHtmlDark(on: boolean): Promise<void> {
  await act(async () => {
    document.documentElement.classList.toggle("dark", on);
    await flush();
  });
}

afterEach(() => {
  // 先还原全局桩再碰 DOM：有用例会把 document / MutationObserver 置空，
  // 顺序反了 afterEach 自己会抛错、桩还原不了，连带拖垮后面所有用例
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("dark");
  document.body.innerHTML = "";
});

describe("有效深色判定（isDarkRoot / readEffectiveDark）", () => {
  it("html 带 .dark → 深色；不带 → 浅色", () => {
    expect(isDarkRoot(makeRoot("dark"))).toBe(true);
    expect(isDarkRoot(makeRoot("skin-starry-flow dark has-bg-image"))).toBe(true);
    expect(isDarkRoot(makeRoot(""))).toBe(false);
    expect(isDarkRoot(makeRoot("skin-starry-flow has-bg-image"))).toBe(false);
  });

  it("只认完整的 class 令牌，不会被含 dark 的子串误导", () => {
    expect(isDarkRoot(makeRoot("darker"))).toBe(false);
    expect(isDarkRoot(makeRoot("dark-mode not-dark"))).toBe(false);
    expect(isDarkRoot(makeRoot("DARK"))).toBe(false);
  });

  it("根元素缺失（无 DOM 环境）→ false，不抛错", () => {
    expect(() => isDarkRoot(null)).not.toThrow();
    expect(isDarkRoot(null)).toBe(false);
    expect(isDarkRoot(undefined)).toBe(false);
  });

  it("readEffectiveDark 读的是 document.documentElement", () => {
    document.documentElement.classList.remove("dark");
    expect(readEffectiveDark()).toBe(false);
    document.documentElement.classList.add("dark");
    expect(readEffectiveDark()).toBe(true);
  });

  it("没有 document（SSR / node）→ false，不抛错", () => {
    document.documentElement.classList.add("dark");
    vi.stubGlobal("document", undefined);
    expect(() => readEffectiveDark()).not.toThrow();
    expect(readEffectiveDark()).toBe(false);
  });
});

describe("订阅 html.dark 的变化（observeDarkClass）", () => {
  it("observer 配置：目标是根元素，只监听 class 属性", () => {
    const root = makeRoot();
    expect(darkClassObserverInit(root)).toEqual({
      target: root,
      options: { attributes: true, attributeFilter: ["class"] },
    });
  });

  it("observeDarkClass 用上面的目标与选项去订阅", () => {
    const root = makeRoot();
    const spy = vi.spyOn(MutationObserver.prototype, "observe");
    const stop = observeDarkClass(root, () => {});
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(root, { attributes: true, attributeFilter: ["class"] });
    stop();
  });

  it("class 变化后按根元素的最新状态回调（挂上 / 摘掉 .dark）", async () => {
    const root = makeRoot();
    const onChange = vi.fn();
    const stop = observeDarkClass(root, onChange);

    root.classList.add("dark");
    await flush();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(true);

    // skin 等无关 class 的变化也会触发回调，但结论仍是「读 classList」而非猜变更记录
    root.classList.add("skin-starry-flow");
    await flush();
    expect(onChange).toHaveBeenLastCalledWith(true);

    root.classList.remove("dark");
    await flush();
    expect(onChange).toHaveBeenLastCalledWith(false);
    stop();
  });

  it("同一批变化只报最终状态：连续挂上又摘掉，结论是浅色", async () => {
    const root = makeRoot();
    const onChange = vi.fn();
    const stop = observeDarkClass(root, onChange);

    root.classList.add("dark");
    root.classList.remove("dark");
    root.classList.add("dark");
    await flush();
    expect(onChange).toHaveBeenCalled();
    expect(onChange).toHaveBeenLastCalledWith(true);
    stop();
  });

  it("只关心 class：改其它属性不回调", async () => {
    const root = makeRoot();
    const onChange = vi.fn();
    const stop = observeDarkClass(root, onChange);

    root.setAttribute("data-theme", "dark");
    root.setAttribute("style", "color: red");
    root.setAttribute("aria-hidden", "true");
    await flush();
    expect(onChange).not.toHaveBeenCalled();
    stop();
  });

  it("退订后 disconnect，之后 class 变化不再回调", async () => {
    const root = makeRoot();
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    const onChange = vi.fn();
    const stop = observeDarkClass(root, onChange);
    expect(disconnect).not.toHaveBeenCalled();

    stop();
    expect(disconnect).toHaveBeenCalledTimes(1);

    root.classList.add("dark");
    await flush();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("退订函数可以重复调用", () => {
    const root = makeRoot();
    const stop = observeDarkClass(root, () => {});
    expect(() => {
      stop();
      stop();
    }).not.toThrow();
  });

  it("根元素缺失：不订阅、不抛错", async () => {
    const onChange = vi.fn();
    let stop: () => void = () => {
      throw new Error("不应执行到这里");
    };
    expect(() => {
      stop = observeDarkClass(null, onChange);
    }).not.toThrow();
    expect(() => stop()).not.toThrow();
  });

  it("环境没有 MutationObserver：安全降级为不订阅（读一次），不抛错", async () => {
    vi.stubGlobal("MutationObserver", undefined);
    const root = makeRoot();
    const onChange = vi.fn();
    let stop: () => void = () => {};
    expect(() => {
      stop = observeDarkClass(root, onChange);
    }).not.toThrow();

    // 没有订阅：class 变化不会有回调
    root.classList.add("dark");
    await flush();
    expect(onChange).not.toHaveBeenCalled();
    expect(() => stop()).not.toThrow();
  });

  it("observer 构造或订阅过程抛错：吞掉并降级，不影响编辑器", async () => {
    class BrokenObserver {
      observe() {
        throw new Error("observe failed");
      }
      disconnect() {}
    }
    vi.stubGlobal("MutationObserver", BrokenObserver);
    const root = makeRoot();
    const onChange = vi.fn();
    let stop: () => void = () => {
      throw new Error("不应执行到这里");
    };
    expect(() => {
      stop = observeDarkClass(root, onChange);
    }).not.toThrow();
    root.classList.add("dark");
    await flush();
    expect(onChange).not.toHaveBeenCalled();
    expect(() => stop()).not.toThrow();
  });
});

describe("useEffectiveDark（组件侧的「有效深色」）", () => {
  it("初值读一次 html.dark；之后跟随 class 变化", async () => {
    document.documentElement.classList.remove("dark");
    const probe = capture(useEffectiveDark);
    probe.render();
    expect(probe.current).toBe(false);

    await setHtmlDark(true);
    expect(probe.current).toBe(true);

    await setHtmlDark(false);
    expect(probe.current).toBe(false);
    probe.unmount();
  });

  it("挂载时 html 已带 .dark：首帧就是深色，不需要等订阅", async () => {
    document.documentElement.classList.add("dark");
    const probe = capture(useEffectiveDark);
    probe.render();
    expect(probe.current).toBe(true);
    probe.unmount();
  });

  it("卸载时断开订阅", async () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    const probe = capture(useEffectiveDark);
    probe.render();
    expect(disconnect).not.toHaveBeenCalled();
    probe.unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("环境没有 MutationObserver：创建时读一次、不订阅、不抛错", async () => {
    vi.stubGlobal("MutationObserver", undefined);
    document.documentElement.classList.add("dark");
    const probe = capture(useEffectiveDark);
    expect(() => probe.render()).not.toThrow();
    expect(probe.current).toBe(true);

    document.documentElement.classList.remove("dark");
    await act(async () => {
      await flush();
    });
    expect(probe.current).toBe(true); // 没有订阅，不会跟随
    expect(() => probe.unmount()).not.toThrow();
  });
});

describe("光标与选区绘制（selectionDrawExtension）", () => {
  it("不传任何配置时 CodeMirror 默认 1200ms 闪烁（其它皮肤保持这个默认）", () => {
    const state = EditorState.create({ extensions: drawSelection() });
    expect(getDrawSelectionConfig(state).cursorBlinkRate).toBe(1200);
  });

  it("星夜流心 → cursorBlinkRate: 0（常亮，呼吸交给 starryFlow.css）", () => {
    const state = EditorState.create({ extensions: selectionDrawExtension(true) });
    expect(getDrawSelectionConfig(state).cursorBlinkRate).toBe(0);
  });

  it("其它皮肤 → 与默认 drawSelection() 完全一致", () => {
    const state = EditorState.create({ extensions: selectionDrawExtension(false) });
    expect(getDrawSelectionConfig(state)).toEqual(
      getDrawSelectionConfig(EditorState.create({ extensions: drawSelection() }))
    );
  });

  it("星夜下除了闪烁率，其余选区绘制选项不变（范围光标等）", () => {
    const starry = getDrawSelectionConfig(EditorState.create({ extensions: selectionDrawExtension(true) }));
    const normal = getDrawSelectionConfig(EditorState.create({ extensions: selectionDrawExtension(false) }));
    expect({ ...starry, cursorBlinkRate: 1200 }).toEqual(normal);
  });

  it("真实编辑器：光标层 animation-duration 星夜 0ms、其它皮肤 1200ms", () => {
    const starry = createView(selectionDrawExtension(true));
    const normal = createView(selectionDrawExtension(false));
    const duration = (view: EditorView) =>
      (view.scrollDOM.querySelector(".cm-cursorLayer") as HTMLElement).style.animationDuration;
    expect(duration(starry)).toBe("0ms");
    expect(duration(normal)).toBe("1200ms");
    starry.destroy();
    normal.destroy();
  });

  it("两种模式都绘制选区层 / 光标层并接管原生选区（选择、复制、粘贴的链路不变）", () => {
    const layers = (view: EditorView) =>
      [".cm-selectionLayer", ".cm-cursorLayer"].map((sel) => !!view.scrollDOM.querySelector(sel));
    const starry = createView(selectionDrawExtension(true));
    const normal = createView(selectionDrawExtension(false));
    expect(layers(starry)).toEqual([true, true]);
    expect(layers(normal)).toEqual([true, true]);
    // 选区层 / 光标层都是 .cm-layer：两种模式的层数一致（插件集合没有因换闪烁率而增减）
    const layerCount = (view: EditorView) => view.scrollDOM.querySelectorAll(".cm-layer").length;
    expect(layerCount(starry)).toBeGreaterThanOrEqual(2);
    expect(layerCount(starry)).toBe(layerCount(normal));
    starry.destroy();
    normal.destroy();
  });

  it("放进 Compartment：运行中切换皮肤只换闪烁率，选区与文档原样保留", () => {
    const compartment = new Compartment();
    const view = createView([
      compartment.of(selectionDrawExtension(false)),
      EditorState.allowMultipleSelections.of(true),
    ]);
    view.dispatch({
      changes: { from: 0, insert: "第一行\n第二行\n第三行" },
      selection: EditorSelection.create([
        EditorSelection.range(0, 3),
        EditorSelection.range(4, 7),
      ]),
    });
    const before = view.state.selection;
    const layerCount = view.scrollDOM.querySelectorAll(".cm-layer").length;

    view.dispatch({ effects: compartment.reconfigure(selectionDrawExtension(true)) });
    expect(getDrawSelectionConfig(view.state).cursorBlinkRate).toBe(0);
    expect(view.state.doc.toString()).toBe("第一行\n第二行\n第三行");
    expect(view.state.selection.ranges.map((r) => [r.from, r.to])).toEqual([
      [0, 3],
      [4, 7],
    ]);
    expect(view.state.selection).toBe(before); // 同一引用：选区根本没被碰
    expect(view.state.facet(EditorState.allowMultipleSelections)).toBe(true);
    expect(view.scrollDOM.querySelectorAll(".cm-layer").length).toBe(layerCount);

    view.dispatch({ effects: compartment.reconfigure(selectionDrawExtension(false)) });
    expect(getDrawSelectionConfig(view.state).cursorBlinkRate).toBe(1200);
    expect(view.state.selection).toBe(before);
    view.destroy();
  });
});

describe("CodeMirror 基础主题跟随有效深色（themeExtension）", () => {
  it("不声明时 CodeMirror 固定走 light 分支（改造前的状态）", () => {
    expect(EditorState.create().facet(EditorView.darkTheme)).toBe(false);
  });

  it("有效深色 → darkTheme facet 为 true；否则 false", () => {
    const marker = EditorState.allowMultipleSelections.of(true);
    expect(EditorState.create({ extensions: themeExtension(marker, true) }).facet(EditorView.darkTheme)).toBe(true);
    expect(EditorState.create({ extensions: themeExtension(marker, false) }).facet(EditorView.darkTheme)).toBe(false);
  });

  it("项目主题与明暗放在一起，主题本身原样保留", () => {
    const marker = EditorState.allowMultipleSelections.of(true);
    for (const dark of [true, false]) {
      const state = EditorState.create({ extensions: themeExtension(marker, dark) });
      expect(state.facet(EditorState.allowMultipleSelections)).toBe(true);
    }
  });

  it("放进 Compartment：reconfigure 只翻转明暗，其它扩展不动", () => {
    const compartment = new Compartment();
    const marker = EditorState.allowMultipleSelections.of(true);
    // contentAttributes 是公开的 facet：作为「隔间外的扩展」验证它不受 reconfigure 影响
    const attrs = EditorView.contentAttributes.of({ "data-probe": "1" });
    let state = EditorState.create({
      extensions: [compartment.of(themeExtension(marker, false)), attrs],
    });
    expect(state.facet(EditorView.darkTheme)).toBe(false);

    state = state.update({ effects: compartment.reconfigure(themeExtension(marker, true)) }).state;
    expect(state.facet(EditorView.darkTheme)).toBe(true);
    expect(state.facet(EditorState.allowMultipleSelections)).toBe(true);
    expect(state.facet(EditorView.contentAttributes).map((a) => (a as Record<string, string>)["data-probe"])).toEqual(["1"]);

    state = state.update({ effects: compartment.reconfigure(themeExtension(marker, false)) }).state;
    expect(state.facet(EditorView.darkTheme)).toBe(false);
    expect(state.facet(EditorView.contentAttributes).map((a) => (a as Record<string, string>)["data-probe"])).toEqual(["1"]);
  });

  it("真实编辑器：切换后 .cm-editor 上的基础主题类在 light / dark 之间翻转", () => {
    const compartment = new Compartment();
    const view = createView(compartment.of(themeExtension([], false)));
    const lightClass = view.themeClasses.split(" ")[1];
    expect(view.dom.className).toContain(lightClass);

    view.dispatch({ effects: compartment.reconfigure(themeExtension([], true)) });
    const darkClass = view.themeClasses.split(" ")[1];
    expect(darkClass).not.toBe(lightClass);
    expect(view.dom.className).toContain(darkClass);
    expect(view.dom.className).not.toContain(lightClass + " ");
    view.destroy();
  });
});

describe("编辑器样式表达式（单一事实来源）", () => {
  it("编辑区宿主底色：星夜流心用薄纱 --sf-veil，其它皮肤回落不透明 --bg-primary", () => {
    expect(EDITOR_SURFACE_BACKGROUND).toBe("var(--sf-veil, var(--bg-primary))");
  });

  it("强调色上的文字：星夜流心用不透明 --bg-solid，其它皮肤回落 --bg-primary", () => {
    expect(ON_ACCENT_TEXT_COLOR).toBe("var(--bg-solid, var(--bg-primary))");
  });
});
