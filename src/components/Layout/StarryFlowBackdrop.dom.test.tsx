// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import StarryFlowBackdrop from "./StarryFlowBackdrop";

/** 根节点的开标签（样式断言只看根，避免被子节点干扰） */
function rootTag(html: string): string {
  return html.slice(0, html.indexOf(">") + 1);
}

describe("StarryFlowBackdrop", () => {
  it("根节点：fixed 全屏、位于内容之下、不拦截鼠标、裁切溢出", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop />);
    const root = rootTag(html);
    expect(root).toContain('data-part="cosmos-bg"');
    expect(root).toContain("position:fixed");
    expect(root).toContain("inset:0");
    expect(root).toContain("z-index:-1");
    expect(root).toContain("pointer-events:none");
    expect(root).toContain("overflow:hidden");
  });

  it("层级从底到顶：宇宙渐变 → 地平线光晕 → 星空画布（Canvas）", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop />);
    const gradient = html.indexOf('data-part="cosmos-gradient"');
    const glow = html.indexOf('data-part="horizon-glow"');
    const canvas = html.indexOf("<canvas");
    expect(gradient).toBeGreaterThan(0);
    expect(glow).toBeGreaterThan(gradient);
    expect(canvas).toBeGreaterThan(glow);
    // 宇宙渐变的四个色标（2.0：午夜深蓝 #0B1530 → 深海星空蓝）
    for (const stop of ["#0B1530", "#101D3B", "#16244C", "#1E315F"]) expect(html).toContain(stop);
  });

  it("地平线光晕：18 秒呼吸；系统减弱动态效果时停用", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop />);
    expect(html).toContain("@keyframes horizon-breath");
    expect(html).toContain("horizon-breath 18s");
    expect(html).toContain("@media (prefers-reduced-motion: reduce)");
    // 静态模式：不挂动画，固定透明度
    const still = renderToStaticMarkup(<StarryFlowBackdrop animated={false} />);
    expect(still).not.toContain("horizon-breath 18s");
    expect(still).toContain("opacity:0.75");
  });

  it("animated=false 透传给画布：整层进入静态模式", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop animated={false} />);
    expect(rootTag(html)).toContain('data-animated="false"');
    expect(html).toMatch(/<canvas[^>]*data-animated="false"/);
  });

  it("画布不创建任何逐帧 DOM：整层只有一个 canvas、两个装饰 div 与一段 style", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop />);
    expect((html.match(/<canvas/g) || []).length).toBe(1);
    expect((html.match(/<div/g) || []).length).toBe(3);
    expect((html.match(/<span/g) || []).length).toBe(0);
  });
});
