// @vitest-environment happy-dom
// 点击光波 useRipple：只在启用时挂层；按下创建一枚波纹；右键不触发；动画结束即移除。
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useRipple } from "./Ripple";

// React 19 要求在 act 环境中显式标记
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function Probe({ enabled }: { enabled: boolean }) {
  const ripple = useRipple(enabled);
  return (
    <button data-probe onPointerDown={enabled ? ripple.onPointerDown : undefined}>
      {ripple.layer}
    </button>
  );
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function mount(enabled: boolean): HTMLButtonElement {
  act(() => {
    root = createRoot(host);
    root.render(<Probe enabled={enabled} />);
  });
  const button = host.querySelector("button") as HTMLButtonElement;
  // 固定几何：按钮 (10,20) 起，36×36
  button.getBoundingClientRect = () => ({ left: 10, top: 20, width: 36, height: 36 }) as DOMRect;
  return button;
}

function press(button: HTMLElement, btn: number, x = 28, y = 38) {
  act(() => {
    button.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: btn, clientX: x, clientY: y }));
  });
}

describe("useRipple", () => {
  it("未启用（非星夜皮肤）：不挂光波层、按下也不产生任何 DOM", () => {
    const button = mount(false);
    expect(host.querySelector(".sf-ripple-host")).toBeNull();
    press(button, 0);
    expect(host.querySelector(".sf-ripple")).toBeNull();
  });

  it("启用：挂上铺满按钮的裁切层，平时没有波纹元素", () => {
    mount(true);
    const layer = host.querySelector(".sf-ripple-host");
    expect(layer).not.toBeNull();
    expect(host.querySelectorAll(".sf-ripple")).toHaveLength(0);
  });

  it("主键按下：以按下点为圆心创建一枚波纹，直径为对角线的 2.2 倍", () => {
    const button = mount(true);
    press(button, 0);
    const waves = host.querySelectorAll(".sf-ripple");
    expect(waves).toHaveLength(1);
    // hypot(36,36)×2.2 ≈ 112.01 → 113
    expect(waves[0].getAttribute("style")).toContain("--sf-ripple-size: 113px");
    expect(waves[0].getAttribute("style")).toContain("left: 18px");
    expect(waves[0].getAttribute("style")).toContain("top: 18px");
  });

  it("右键（上下文菜单）不触发光波", () => {
    const button = mount(true);
    press(button, 2);
    expect(host.querySelector(".sf-ripple")).toBeNull();
  });

  it("波纹动画结束后自动移除，不留常驻节点", () => {
    const button = mount(true);
    press(button, 0);
    const wave = host.querySelector(".sf-ripple") as HTMLElement;
    act(() => {
      wave.dispatchEvent(new Event("animationend", { bubbles: true }));
    });
    expect(host.querySelector(".sf-ripple")).toBeNull();
    // 裁切层本身保留（零子节点），不反复创建
    expect(host.querySelector(".sf-ripple-host")?.childElementCount).toBe(0);
  });
});
