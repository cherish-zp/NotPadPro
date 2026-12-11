// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import StarryFlowBackdrop from "./StarryFlowBackdrop";

describe("StarryFlowBackdrop", () => {
  it("渲染 80 颗星星", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop />);
    const starCount = (html.match(/data-part="star"/g) || []).length;
    expect(starCount).toBe(80);
  });

  it("animated=true 时渲染 8 条流星", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop animated={true} />);
    const meteorCount = (html.match(/data-part="meteor"/g) || []).length;
    expect(meteorCount).toBe(8);
  });

  it("animated=false 时不渲染流星（静态降级）", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop animated={false} />);
    const meteorCount = (html.match(/data-part="meteor"/g) || []).length;
    expect(meteorCount).toBe(0);
  });

  it("包含宇宙渐变底色", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop />);
    expect(html).toContain("#0a0e27");
  });

  it("包含地平线光晕", () => {
    const html = renderToStaticMarkup(<StarryFlowBackdrop />);
    expect(html).toContain("horizon-breath");
  });
});
