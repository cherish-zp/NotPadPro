// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import StarryFlowBackdrop from "./StarryFlowBackdrop";

/** 剥离 <style> 内容后再统计 data-part 出现次数（避免 CSS 选择器文本被误匹配） */
function countParts(html: string, part: string): number {
  const withoutStyle = html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
  return (withoutStyle.match(new RegExp(`data-part="${part}"`, "g")) || []).length;
}

describe("StarryFlowBackdrop", () => {
  it("渲染 80 颗星星", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop />);
    expect(countParts(html, "star")).toBe(80);
  });

  it("animated=true 时渲染 8 条流星", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop animated={true} />);
    expect(countParts(html, "meteor")).toBe(8);
  });

  it("animated=false 时不渲染流星（静态降级）", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop animated={false} />);
    expect(countParts(html, "meteor")).toBe(0);
  });

  it("包含宇宙渐变底色", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop />);
    expect(html).toContain("#0a0e27");
  });

  it("包含地平线光晕", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop />);
    expect(html).toContain("horizon-breath");
  });

  it("星星三档大小（1px / 1.5px / 2.5px）", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop animated={false} />);
    expect(html).toContain('width:1px');
    expect(html).toContain('width:1.5px');
    expect(html).toContain('width:2.5px');
  });
});
