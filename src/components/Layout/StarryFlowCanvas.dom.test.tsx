// @vitest-environment happy-dom
// StarryFlowCanvas：Canvas 动效引擎的 React 封装。
// 用可控的 requestAnimationFrame 队列驱动帧循环，验证：尺寸与 DPR、帧率上限、
// 静态模式、页面隐藏暂停、自动降级、以及卸载时的彻底清理。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import StarryFlowCanvas from "./StarryFlowCanvas";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// ───────────── 可控的 rAF 队列 ─────────────
interface Frame {
  id: number;
  cb: (t: number) => void;
}
let queue: Frame[] = [];
let nextId = 1;
let clock = 1000;
const rafSpy = vi.fn((cb: (t: number) => void) => {
  const id = nextId++;
  queue.push({ id, cb });
  return id;
});
const cafSpy = vi.fn((id: number) => {
  queue = queue.filter((f) => f.id !== id);
});
/** 推进 n 帧（每帧间隔 interval 毫秒） */
function runFrames(n: number, interval = 16.7): void {
  for (let i = 0; i < n; i++) {
    clock += interval;
    const f = queue.shift();
    if (!f) return;
    act(() => f.cb(clock));
  }
}

// ───────────── Canvas 2D / ResizeObserver / 可见性 桩 ─────────────
interface Call {
  ctx: number;
  name: string;
  args: unknown[];
}
let calls: Call[];
/** 每条调用所属的上下文序号：1 号是主画布，之后是离屏柔光缓冲 */
let ctxSeq = 0;
let currentCtx = 0;
let roots: Root[] = [];
let roCallback: ResizeObserverCallback | null = null;
let disconnectSpy: ReturnType<typeof vi.fn>;
let removeListenerSpies: string[] = [];
let hidden = false;

/** 记录调用的宽容假 2D 上下文：任意方法都可调用，渐变对象带 addColorStop */
function makeCtx(): CanvasRenderingContext2D {
  const id = ++ctxSeq;
  const gradient = { addColorStop: () => {} };
  const store = new Map<string | symbol, unknown>();
  return new Proxy({} as object, {
    get(_t, prop) {
      if (store.has(prop)) return store.get(prop);
      if (typeof prop !== "string") return undefined;
      return (...args: unknown[]) => {
        calls.push({ ctx: id, name: prop, args });
        return prop === "createLinearGradient" || prop === "createRadialGradient" ? gradient : undefined;
      };
    },
    set(_t, prop, value) {
      store.set(prop, value);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}
/** 主画布（1 号上下文）上的某方法调用次数 */
const count = (name: string) => calls.filter((c) => c.ctx === 1 && c.name === name).length;
const resetCalls = () => {
  calls = [];
};

function mount(
  parentRect: { width: number; height: number },
  props: Partial<ComponentProps<typeof StarryFlowCanvas>> = {}
) {
  const host = document.createElement("div");
  // 父容器即画布的尺寸来源
  host.getBoundingClientRect = () => ({ width: parentRect.width, height: parentRect.height }) as DOMRect;
  document.body.appendChild(host);
  let root!: Root;
  act(() => {
    root = createRoot(host);
    roots.push(root);
    root.render(<StarryFlowCanvas {...props} />);
  });
  return { host, root, canvas: host.querySelector("canvas") as HTMLCanvasElement };
}

beforeEach(() => {
  queue = [];
  nextId = 1;
  clock = 1000;
  hidden = false;
  calls = [];
  ctxSeq = 0;
  roots = [];
  rafSpy.mockClear();
  cafSpy.mockClear();
  vi.stubGlobal("requestAnimationFrame", rafSpy);
  vi.stubGlobal("cancelAnimationFrame", cafSpy);
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => makeCtx()) as never);

  disconnectSpy = vi.fn();
  roCallback = null;
  class FakeResizeObserver {
    constructor(cb: ResizeObserverCallback) {
      roCallback = cb;
    }
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = disconnectSpy;
  }
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);

  // window 上的监听：记录 remove，便于断言清理
  removeListenerSpies = [];
  const origRemove = window.removeEventListener.bind(window) as (...args: unknown[]) => void;
  vi.spyOn(window, "removeEventListener").mockImplementation(((type: string, listener: unknown, options?: unknown) => {
    removeListenerSpies.push(type);
    origRemove(type, listener, options);
  }) as unknown as typeof window.removeEventListener);
});

afterEach(() => {
  // 卸载本轮挂载的所有实例：否则旧实例的循环会继续往共享的 rAF 队列里排队
  act(() => {
    roots.forEach((r) => r.unmount());
  });
  roots = [];
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("StarryFlowCanvas · 尺寸与设备像素比", () => {
  it("挂载后按容器尺寸 × 档位 DPR 上限设置画布像素尺寸，并按 DPR 缩放上下文", () => {
    vi.stubGlobal("devicePixelRatio", 2);
    const { canvas } = mount({ width: 1200, height: 800 });
    expect(canvas.width).toBe(2400);
    expect(canvas.height).toBe(1600);
    expect(calls.find((c) => c.ctx === 1 && c.name === "setTransform")?.args).toEqual([2, 0, 0, 2, 0, 0]);
  });

  it("medium 档位 DPR 上限 1.5", () => {
    vi.stubGlobal("devicePixelRatio", 2);
    const { canvas } = mount({ width: 1200, height: 800 }, { quality: "medium" });
    expect(canvas.width).toBe(1800);
    expect(canvas.height).toBe(1200);
  });

  it("容器尺寸变化：画布跟随并重新缩放上下文", () => {
    vi.stubGlobal("devicePixelRatio", 2);
    const { canvas, host } = mount({ width: 1200, height: 800 }, { animated: false });
    expect(roCallback).not.toBeNull();
    host.getBoundingClientRect = () => ({ width: 900, height: 600 }) as DOMRect;
    act(() => {
      roCallback!(
        [{ target: host, contentRect: { width: 900, height: 600 } } as unknown as ResizeObserverEntry],
        {} as ResizeObserver
      );
    });
    expect(canvas.width).toBe(1800);
    expect(canvas.height).toBe(1200);
    // 静态模式下尺寸变化要重绘一帧
    expect(count("clearRect")).toBe(2);
  });
});

describe("StarryFlowCanvas · 帧循环", () => {
  it("animated=false：不请求动画帧，但渲染一帧", () => {
    const { canvas } = mount({ width: 800, height: 600 }, { animated: false });
    expect(canvas).not.toBeNull();
    expect(rafSpy).not.toHaveBeenCalled();
    expect(count("clearRect")).toBe(1);
  });

  it("animated=true：启动循环，按档位帧率上限渲染（60Hz 的 rAF 隔帧生效）", () => {
    vi.stubGlobal("devicePixelRatio", 1);
    mount({ width: 1200, height: 800 });
    expect(rafSpy).toHaveBeenCalledTimes(1);
    resetCalls();
    runFrames(120, 16.7); // 2 秒
    // 30fps 上限 → 2 秒约 60 帧（首帧立即渲染）
    const renders = count("clearRect");
    expect(renders).toBeGreaterThan(52);
    expect(renders).toBeLessThan(68);
  });

  it("外部指定 quality 时不自动降级（onQualityChange 永不触发）", () => {
    vi.stubGlobal("devicePixelRatio", 1);
    const onQualityChange = vi.fn();
    mount({ width: 1200, height: 800 }, { quality: "high", onQualityChange });
    runFrames(400, 300);
    expect(onQualityChange).not.toHaveBeenCalled();
  });

  it("连续慢帧自动逐级降级，并通过 onQualityChange 通知父级", () => {
    vi.stubGlobal("devicePixelRatio", 1);
    const onQualityChange = vi.fn();
    mount({ width: 1200, height: 800 }, { onQualityChange });
    // 每帧 300ms（远超 high 档 33ms 的目标）：预热 20 帧 + 一个 60 帧窗口后降到 medium
    runFrames(85, 300);
    expect(onQualityChange).toHaveBeenCalledWith("medium");
    // 继续慢帧：再过一个窗口降到 low，再一个窗口到 static 并停止循环
    runFrames(200, 300);
    expect(onQualityChange).toHaveBeenLastCalledWith("static");
    expect(queue).toHaveLength(0);
  });

  it("降到 static 后停循环并保留最后一帧（不再有新的绘制）", () => {
    vi.stubGlobal("devicePixelRatio", 1);
    mount({ width: 1200, height: 800 });
    runFrames(400, 300);
    resetCalls();
    runFrames(50, 16.7);
    expect(count("clearRect")).toBe(0);
  });
});

describe("StarryFlowCanvas · 暂停与清理", () => {
  it("窗口失焦（blur）暂停循环，聚焦（focus）恢复——失焦降低动画开销", () => {
    vi.stubGlobal("devicePixelRatio", 1);
    mount({ width: 800, height: 600 });
    runFrames(3);
    expect(queue.length).toBe(1);
    act(() => {
      window.dispatchEvent(new Event("blur"));
    });
    expect(queue).toHaveLength(0);
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(queue.length).toBe(1);
    // 卸载后 blur 不再触碰循环
    act(() => {
      window.dispatchEvent(new Event("blur"));
    });
    expect(queue).toHaveLength(0);
  });

  it("document.hidden 时暂停循环，恢复可见后继续", () => {
    vi.stubGlobal("devicePixelRatio", 1);
    mount({ width: 800, height: 600 });
    runFrames(3);
    expect(queue.length).toBe(1);
    hidden = true;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(queue).toHaveLength(0);
    expect(cafSpy).toHaveBeenCalled();
    hidden = false;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(queue.length).toBe(1);
  });

  it("卸载：取消待执行帧、移除 window 监听、断开 ResizeObserver", () => {
    vi.stubGlobal("devicePixelRatio", 1);
    const { root } = mount({ width: 800, height: 600 });
    runFrames(3);
    expect(queue.length).toBe(1);
    act(() => root.unmount());
    expect(cafSpy).toHaveBeenCalled();
    expect(queue).toHaveLength(0);
    expect(removeListenerSpies).toContain("pointermove");
    expect(removeListenerSpies).toContain("blur");
    expect(disconnectSpy).toHaveBeenCalled();
  });

  it("卸载后再触发 visibilitychange 不会重新启动循环", () => {
    vi.stubGlobal("devicePixelRatio", 1);
    const { root } = mount({ width: 800, height: 600 });
    act(() => root.unmount());
    queue = [];
    rafSpy.mockClear();
    hidden = true;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    hidden = false;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(rafSpy).not.toHaveBeenCalled();
  });

  it("指针在窗口内移动会驱动局部光晕（监听 window 的 pointermove）", () => {
    vi.stubGlobal("devicePixelRatio", 1);
    const addSpy = vi.spyOn(window, "addEventListener");
    mount({ width: 800, height: 600 });
    const types = addSpy.mock.calls.map((c) => c[0]);
    expect(types).toContain("pointermove");
  });
});
