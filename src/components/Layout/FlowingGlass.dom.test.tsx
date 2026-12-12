// @vitest-environment happy-dom
// FlowingGlass DOM 级渲染测试：用内联 spec 验证 Swift 流光背景的 CSS 复刻正确性
//（不依赖 skinPlans.ts 数据文件，二者由参数锁定测试各自把关）
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import FlowingGlass from "./FlowingGlass";
import type { SkinBackdropSpec } from "@/utils/skin/types";

function mount(spec: SkinBackdropSpec): HTMLElement {
  const container = document.createElement("div");
  // 只断言静态 DOM 结构（动画全是内联 style 值），用同步 SSR 渲染即可
  container.innerHTML = renderToStaticMarkup(createElement(FlowingGlass, { spec }));
  document.body.appendChild(container);
  return container;
}

/** 与 aurora 同构的最小 spec（blob 覆盖各动画分支） */
const SPEC_BLOBS: SkinBackdropSpec = {
  baseColors: ["rgba(2,7,5,1)", "rgba(4,16,11,1)"],
  blobs: [
    // 全参：公转 + 呼吸 + 摇摆 + mid 色
    {
      innerColor: "rgba(56,219,112,0.62)",
      midColor: "rgba(26,153,107,0.3)",
      midLocation: 0.45,
      center: [0.58, 0.4],
      orbitRadius: [0.1, 0.07],
      orbitPeriod: 13,
      orbitPhase: 0.8,
      radius: 0.62,
      squash: 0.62,
      toScale: 1.1,
      period: 11,
      phase: 3,
      opacityRange: [0.5, 0.85],
      rotationAmplitude: 0.12,
    },
    // 反向公转、无 mid、默认 opacityRange
    {
      innerColor: "rgba(36,189,148,0.5)",
      center: [0.24, 0.24],
      orbitRadius: [0.08, 0.06],
      orbitPeriod: 16,
      orbitDirection: -1,
      radius: 0.5,
    },
    // 静驻：无公转
    { innerColor: "rgba(92,235,140,0.3)", center: [0.84, 0.66], radius: 0.34 },
  ],
};

describe("FlowingGlass 渲染层（Swift FlowingGlassView 的 CSS 复刻）", () => {
  it("底渐变层：左下→右上 45deg、两色", () => {
    const c = mount(SPEC_BLOBS);
    const base = c.querySelector('[data-part="base"]') as HTMLElement;
    expect(base.style.background).toBe(
      "linear-gradient(45deg, rgba(2,7,5,1), rgba(4,16,11,1))"
    );
  });

  it("blob：y 向上坐标翻转为 CSS top（y=0.4 → top 60%）", () => {
    const c = mount(SPEC_BLOBS);
    const anchors = c.querySelectorAll('[data-part="blob-anchor"]');
    expect(anchors.length).toBe(3);
    const first = anchors[0] as HTMLElement;
    expect(first.style.left).toBe("58%");
    expect(first.style.top).toBe("60%");
  });

  it("blob 尺寸：width=2R（vmax）、height×squash；渐变含 mid 色位置", () => {
    const c = mount(SPEC_BLOBS);
    const vis = c.querySelector('[data-part="blob-visual"]') as HTMLElement;
    expect(vis.style.width).toBe("calc(124vmax)");
    expect(vis.style.height).toBe("calc(76.88vmax)");
    expect(vis.style.background).toContain("rgba(56,219,112,0.62) 0%");
    expect(vis.style.background).toContain("rgba(26,153,107,0.3) 45%");
    expect(vis.style.background).toContain("transparent 100%");
  });

  it("blob 动画：呼吸 2×period + 负相位 delay + alternate；摇摆并列", () => {
    const c = mount(SPEC_BLOBS);
    const vis = c.querySelector('[data-part="blob-visual"]') as HTMLElement;
    expect(vis.style.animation).toContain("skin-breathe 22s ease-in-out -3s infinite alternate");
    expect(vis.style.animation).toContain("skin-sway 22s ease-in-out infinite alternate");
    // 呼吸/透明度参数经 CSS 变量传入
    expect(vis.style.getPropertyValue("--fs")).toBe("1");
    expect(vis.style.getPropertyValue("--ts")).toBe("1.1");
    expect(vis.style.getPropertyValue("--o0")).toBe("0.5");
    expect(vis.style.getPropertyValue("--o1")).toBe("0.85");
    expect(vis.style.getPropertyValue("--amp")).toBe("0.12rad");
  });

  it("公转：@property 数值动画 + 三角函数位移；方向与相位正确", () => {
    const c = mount(SPEC_BLOBS);
    const orbits = c.querySelectorAll('[data-part="blob-orbit"]');
    expect(orbits.length).toBe(2); // blob1/2 有公转，blob3 静驻
    const first = orbits[0] as HTMLElement;
    expect(first.style.animation).toBe("skin-orbit-num 13s linear -1.6552s infinite");
    // 相位 delay = -(0.8 / 2π) × 13 ≈ -1.6552s；角度公式含方向与相位
    expect(first.style.transform).toContain("cos(var(--sk-a))");
    expect(first.style.getPropertyValue("--orx")).toBe("10vw");
    expect(first.style.getPropertyValue("--ory")).toBe("7vh");
    expect(first.style.getPropertyValue("--dir")).toBe("1");
    const second = orbits[1] as HTMLElement;
    expect(second.style.animation).toBe("skin-orbit-num 16s linear infinite");
    expect(second.style.getPropertyValue("--dir")).toBe("-1");
  });

  it("环：conic 起始角换算（90°−start）、径向遮罩 stops、morph keyframes 注入", () => {
    const spec: SkinBackdropSpec = {
      baseColors: ["#080716", "#0B0F22"],
      blobs: [],
      rings: [
        {
          conicColors: ["#a", "#b", "#c", "#a"],
          startAngleDegrees: 32,
          innerRadius: 0.16,
          outerRadius: 0.56,
          alpha: 0.96,
          maskStops: [0.15, 0.35, 0.52, 0.71],
          rotationDegrees: [-22, 12, 46],
          scaleX: [1.06, 0.95, 1.08],
          scaleY: [0.88, 1.03, 0.86],
          translations: [
            [0, 0],
            [-0.02, 0.03],
            [0.01, -0.02],
          ],
          period: 16,
        },
      ],
    };
    const c = mount(spec);
    const ring = c.querySelector('[data-part="ring"]') as HTMLElement;
    expect(ring).toBeTruthy();
    expect(ring.style.background).toContain("conic-gradient(from 58deg");
    expect(ring.style.background).toContain("#a 0%");
    expect(ring.style.background).toContain("#b 33.333%");
    expect(ring.style.maskImage).toContain("transparent 15%");
    expect(ring.style.maskImage).toContain("#000 35%");
    expect(ring.style.maskImage).toContain("transparent 71%");
    expect(ring.style.opacity).toBe("0.96");
    expect(ring.style.animation).toContain("skin-ring-0 32s ease-in-out infinite alternate");
    const styleTag = c.querySelector("style");
    expect(styleTag?.textContent).toContain("@keyframes skin-ring-0");
    expect(styleTag?.textContent).toContain("rotate(-22deg)");
    expect(styleTag?.textContent).toContain("rotate(46deg)");
    expect(styleTag?.textContent).toContain("scaleY(0.88)");
  });

  it("流星：动态 keyframes 注入、角度/飞行窗口/长度正确", () => {
    const spec: SkinBackdropSpec = {
      baseColors: ["#05060a", "#0b0d17"],
      blobs: [],
      decoration: {
        type: "meteors",
        meteors: [
          { startX: 0.82, startY: 0.86, length: 0.12, angleDegrees: -22, cycle: 8.7, delay: 4.2 },
        ],
      },
    };
    const c = mount(spec);
    const meteor = c.querySelector('[data-part="meteor"]') as HTMLElement;
    expect(meteor.style.width).toBe("calc(12vw)");
    expect(meteor.style.left).toBe("82%");
    expect(meteor.style.top).toBe("14%"); // 1 − 0.86
    expect(meteor.style.animation).toContain("skin-meteor-0 8.7s linear -4.2s infinite");
    const styleTag = c.querySelector("style");
    expect(styleTag?.textContent).toContain("@keyframes skin-meteor-0");
    // 默认飞行窗口 0.42…0.7 → 峰值 = 0.42 + 0.35×0.28 = 0.518
    expect(styleTag?.textContent).toContain("51.8%");
    expect(styleTag?.textContent).toContain("rotate(-22deg)");
  });

  it("星尘：黄金比例确定性布点、闪烁+漂移双动画、辉光", () => {
    const spec: SkinBackdropSpec = {
      baseColors: ["#080716", "rgba(56,33,97,1)"],
      blobs: [],
      decoration: {
        type: "stars",
        field: {
          count: 20,
          color: "rgba(245,242,255,0.9)",
          glowColor: "rgba(168,148,255,0.35)",
          durationRange: [8, 11.5],
          drift: [0.02, 0.03],
        },
      },
    };
    const c = mount(spec);
    const stars = c.querySelectorAll('[data-part="star"]');
    expect(stars.length).toBe(20);
    const first = stars[0] as HTMLElement;
    // i=0：x = frac(0×0.618…+0.13×0)=0；y = frac(0+0.29×0)=0 → top = 100%
    expect(first.style.left).toBe("0%");
    expect(first.style.top).toBe("100%");
    expect(first.style.width).toBe("3px");
    expect(first.style.boxShadow).toContain("rgba(168,148,255,0.35)");
    expect(first.style.animation).toContain("skin-twinkle 8s ease-in-out infinite alternate");
    expect(first.style.animation).toContain("skin-drift 11.2s ease-in-out infinite alternate");
    expect(first.style.getPropertyValue("--dx")).toBe("2vw");
    expect(first.style.getPropertyValue("--dy")).toBe("3vh");
  });

  it("网格装饰：线色 + 间距（vmin，最小 12px）", () => {
    const spec: SkinBackdropSpec = {
      baseColors: ["#080716", "rgba(23,16,51,1)"],
      blobs: [],
      decoration: { type: "grid", lineColor: "rgba(140,107,255,0.3)", spacing: 0.07 },
    };
    const c = mount(spec);
    const grid = c.querySelector('[data-part="deco-grid"]') as HTMLElement;
    expect(grid.style.backgroundImage).toContain("rgba(140,107,255,0.3) 1px");
    expect(grid.style.backgroundSize).toContain("max(7vmin, 12px)");
  });

  it("field 遮罩容器：inner/fade → mask stops（vmax 单位）", () => {
    const spec: SkinBackdropSpec = {
      baseColors: ["#080716", "#0B0F22"],
      blobs: [{ innerColor: "rgba(139,119,225,0.42)", center: [0.3, 0.14], radius: 0.6, inField: true }],
      fieldMask: { inner: 0.4, fade: 0.32 },
    };
    const c = mount(spec);
    const field = c.querySelector('[data-part="field"]') as HTMLElement;
    expect(field.style.maskImage).toContain("#000 52.8vmax");
    expect(field.style.maskImage).toContain("transparent 72vmax");
    // inField blob 归入 field 容器
    expect(field.querySelectorAll('[data-part="blob-anchor"]').length).toBe(1);
  });

  it("暗角：自上而下 5 段透明度、官方 stop 位置", () => {
    const spec: SkinBackdropSpec = {
      baseColors: ["#080716", "#0B0F22"],
      blobs: [],
      vignette: [0.55, 0.42, 0.15, 0.0, 0.6],
    };
    const c = mount(spec);
    const vig = c.querySelector('[data-part="vignette"]') as HTMLElement;
    expect(vig.style.background).toContain("rgba(8, 7, 22, 0.55) 0%");
    expect(vig.style.background).toContain("rgba(8, 7, 22, 0.42) 24%");
    expect(vig.style.background).toContain("rgba(8, 7, 22, 0.15) 48%");
    expect(vig.style.background).toContain("rgba(8, 7, 22, 0) 64%");
    expect(vig.style.background).toContain("rgba(8, 7, 22, 0.6) 100%");
  });

  it("调色板轮换：flow 团双层交叉淡化（当前层显示、上层隐藏 + transition）", () => {
    const spec: SkinBackdropSpec = {
      baseColors: ["#080716", "#0B0F22"],
      blobs: [
        {
          innerColor: "rgba(139,119,225,0.42)",
          center: [0.3, 0.14],
          orbitRadius: [0.3, 0.14],
          orbitPeriod: 28,
          radius: 0.6,
          squash: 1.75,
          inField: true,
          blendScreen: true,
          isFlow: true,
        },
      ],
      rotatingPalettes: [
        { colors: ["rgba(139,119,225,0.42)", "rgba(96,151,228,0.4)", "rgba(236,150,255,0.2)"] },
        { colors: ["rgba(242,153,51,0.5)", "rgba(230,89,64,0.45)", "rgba(250,204,102,0.3)"] },
      ],
    };
    const c = mount(spec);
    const groups = c.querySelectorAll('[data-part="palette-group"]');
    expect(groups.length).toBe(2);
    const g0 = groups[0] as HTMLElement;
    const g1 = groups[1] as HTMLElement;
    // 组 0 = 当前调色板（可见），组 1 = 上一套（隐藏待交叉淡入）
    expect(g0.style.opacity).toBe("1");
    expect(g1.style.opacity).toBe("0");
    expect(g0.style.transition).toContain("1.2s");
    // flow 团用 screen 混合 + palette 第 1 色
    const vis = g0.querySelector('[data-part="blob-visual"]') as HTMLElement;
    expect(vis.style.mixBlendMode).toBe("screen");
    expect(vis.style.background).toContain("rgba(139,119,225,0.42)");
  });

  it("screen 混合与装饰层级顺序：base < field < plain blobs < decoration < vignette", () => {
    const c = mount(SPEC_BLOBS);
    const parts = Array.from(c.querySelectorAll("[data-part]")).map(
      (el) => el.getAttribute("data-part")
    );
    expect(parts.indexOf("base")).toBeLessThan(parts.indexOf("blob-anchor"));
    const spec: SkinBackdropSpec = {
      ...SPEC_BLOBS,
      vignette: [0.5, 0.4, 0.2, 0, 0.5],
      decoration: { type: "grid", lineColor: "rgba(1,2,3,0.3)", spacing: 0.07 },
    };
    const c2 = document.createElement("div");
    document.body.appendChild(c2);
    c2.innerHTML = renderToStaticMarkup(createElement(FlowingGlass, { spec }));
    const parts2 = Array.from(c2.querySelectorAll("[data-part]")).map(
      (el) => el.getAttribute("data-part")
    );
    expect(parts2.indexOf("deco-grid")).toBeLessThan(parts2.indexOf("vignette"));
  });
});

describe("FlowingGlass 公转修复 + 星夜流心星云着色层", () => {
  it("公转角度变量 --sk-a 必须有定义：由公转进度 --sk-t 按方向换算（原先读取的是从未定义的变量，光斑不会公转）", () => {
    const c = mount(SPEC_BLOBS);
    const orbits = c.querySelectorAll('[data-part="blob-orbit"]');
    const first = orbits[0] as HTMLElement;
    const angle = first.style.getPropertyValue("--sk-a");
    expect(angle).toContain("var(--sk-t)");
    expect(angle).toContain("var(--dir");
    expect(angle).toContain("6.2831853"); // 2π：进度 0→1 对应转满一圈
    // 纵向位移要翻转：规格的 y 向上，CSS 的 y 向下
    expect(first.style.transform).toMatch(/sin\(var\(--sk-a\)\) \* -7vh/);
  });

  it("transparentBase：不渲染不透明底渐变与暗角，根节点透明——铺在星空之下只贡献星云颜色", () => {
    const spec: SkinBackdropSpec = {
      ...SPEC_BLOBS,
      vignette: [0.5, 0.4, 0.2, 0, 0.5],
    };
    const c = document.createElement("div");
    document.body.appendChild(c);
    c.innerHTML = renderToStaticMarkup(createElement(FlowingGlass, { spec, transparentBase: true }));
    expect(c.querySelector('[data-part="base"]')).toBeNull();
    expect(c.querySelector('[data-part="vignette"]')).toBeNull();
    const root = c.querySelector(".skin-flow") as HTMLElement;
    expect(root.style.background).toBe("transparent");
    // 光斑（着色本体）仍在
    expect(c.querySelectorAll('[data-part="blob-visual"]').length).toBe(3);
  });

  it("默认（非星夜流心）：底渐变照常渲染，行为不变", () => {
    const c = mount(SPEC_BLOBS);
    const base = c.querySelector('[data-part="base"]') as HTMLElement;
    expect(base).not.toBeNull();
    expect((c.querySelector(".skin-flow") as HTMLElement).style.background).toBe("var(--bg-primary)");
  });
});
