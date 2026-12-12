// @vitest-environment happy-dom
// 皮肤 / 减弱动态效果两个共享 hook：组件据此切换星夜流心动效与静态降级。
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useStarrySkin } from "./useStarrySkin";
import { useReducedMotion } from "./useReducedMotion";
import { useSettingsStore } from "@/store/settingsStore";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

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
        root.render(<Probe />);
      }),
    unmount: () =>
      act(() => {
        root.unmount();
      }),
  };
}

afterEach(() => {
  useSettingsStore.setState({ skin: "starryFlow" });
});

describe("useStarrySkin", () => {
  it("skin=starryFlow → true；切到默认/少女粉 → false，并跟随 store 变化", () => {
    useSettingsStore.setState({ skin: "starryFlow" });
    const probe = capture(useStarrySkin);
    probe.render();
    expect(probe.current).toBe(true);

    act(() => {
      useSettingsStore.setState({ skin: "default" });
    });
    expect(probe.current).toBe(false);

    act(() => {
      useSettingsStore.setState({ skin: "pink" });
    });
    expect(probe.current).toBe(false);

    act(() => {
      useSettingsStore.setState({ skin: "starryFlow" });
    });
    expect(probe.current).toBe(true);
    probe.unmount();
  });
});

describe("useReducedMotion", () => {
  function stubMedia(matches: boolean) {
    const listeners = new Set<() => void>();
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches,
        media: query,
        onchange: null,
        addEventListener: (_: string, fn: () => void) => listeners.add(fn),
        removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
        addListener: (fn: () => void) => listeners.add(fn),
        removeListener: (fn: () => void) => listeners.delete(fn),
        dispatchEvent: () => false,
      }),
    });
    return listeners;
  }

  it("系统未开启减弱动态 → false", () => {
    stubMedia(false);
    const probe = capture(useReducedMotion);
    probe.render();
    expect(probe.current).toBe(false);
    probe.unmount();
  });

  it("系统开启减弱动态 → true；运行中切换也跟随；卸载后不再监听", () => {
    const listeners = stubMedia(true);
    const probe = capture(useReducedMotion);
    probe.render();
    expect(probe.current).toBe(true);
    expect(listeners.size).toBe(1);

    // happy-dom 的 mq.matches 是固定值，用可变对象模拟系统设置切换
    let matches = true;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        get matches() {
          return matches;
        },
        media: query,
        addEventListener: (_: string, fn: () => void) => listeners.add(fn),
        removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
      }),
    });
    const second = capture(useReducedMotion);
    second.render();
    matches = false;
    act(() => {
      listeners.forEach((fn) => fn());
    });
    expect(second.current).toBe(false);

    second.unmount();
    expect(listeners.size).toBe(1); // 只剩第一个探针的监听
    probe.unmount();
    expect(listeners.size).toBe(0);
  });
});
