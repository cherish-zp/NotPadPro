import { describe, expect, it } from "vitest";
import {
  COSMOS_GRADIENT,
  RIBBON_COLOR,
  RIBBON_COLORS,
  STAR_COLOR,
  STAR_COLORS,
  hexToRgb,
  rgba,
  ribbonColor,
  starColor,
} from "./index";

describe("starryFlow/palette —— 星夜流心调色板", () => {
  it("参考色解析正确（星河紫 / 极光青 / 冰蓝 / 蓝 / 淡紫）", () => {
    expect(hexToRgb("#a78bfa")).toEqual({ r: 167, g: 139, b: 250 });
    expect(hexToRgb("#67e8f9")).toEqual({ r: 103, g: 232, b: 249 });
    expect(hexToRgb("#93c5fd")).toEqual({ r: 147, g: 197, b: 253 });
    expect(hexToRgb("#7c9cff")).toEqual({ r: 124, g: 156, b: 255 });
    expect(hexToRgb("#c4b5fd")).toEqual({ r: 196, g: 181, b: 253 });
    expect(hexToRgb("#0a0e27")).toEqual({ r: 10, g: 14, b: 39 });
  });

  it("三位简写与非法输入也能安全处理", () => {
    expect(hexToRgb("#fff")).toEqual({ r: 255, g: 255, b: 255 });
    expect(hexToRgb("不是颜色")).toEqual({ r: 255, g: 255, b: 255 });
  });

  it("光带调色板按参考色顺序排列", () => {
    expect(RIBBON_COLORS[RIBBON_COLOR.VIOLET]).toEqual({ r: 167, g: 139, b: 250 });
    expect(RIBBON_COLORS[RIBBON_COLOR.CYAN]).toEqual({ r: 103, g: 232, b: 249 });
    expect(RIBBON_COLORS[RIBBON_COLOR.ICE]).toEqual({ r: 147, g: 197, b: 253 });
    expect(RIBBON_COLORS[RIBBON_COLOR.BLUE]).toEqual({ r: 124, g: 156, b: 255 });
    expect(RIBBON_COLORS[RIBBON_COLOR.LILAC]).toEqual({ r: 196, g: 181, b: 253 });
  });

  it("星点调色板：白 / 冰蓝 / 淡蓝 / 淡紫 / 暖白", () => {
    expect(STAR_COLORS[STAR_COLOR.WHITE]).toEqual({ r: 255, g: 255, b: 255 });
    expect(STAR_COLORS.length).toBeGreaterThanOrEqual(4);
    for (const c of STAR_COLORS) {
      expect(c.r).toBeGreaterThanOrEqual(0);
      expect(c.r).toBeLessThanOrEqual(255);
      expect(c.g).toBeGreaterThanOrEqual(0);
      expect(c.g).toBeLessThanOrEqual(255);
      expect(c.b).toBeGreaterThanOrEqual(0);
      expect(c.b).toBeLessThanOrEqual(255);
    }
  });

  it("rgba：格式与 alpha 钳制", () => {
    const c = { r: 1, g: 2, b: 3 };
    expect(rgba(c, 0.5)).toBe("rgba(1, 2, 3, 0.5)");
    expect(rgba(c, -1)).toBe("rgba(1, 2, 3, 0)");
    expect(rgba(c, 2)).toBe("rgba(1, 2, 3, 1)");
    expect(rgba(c, 0.123456)).toBe("rgba(1, 2, 3, 0.123)");
  });

  it("量化缓存：相近 alpha 复用同一字符串（循环内零分配），远离的 alpha 才区分", () => {
    const a = starColor(STAR_COLOR.WHITE, 0.5);
    const b = starColor(STAR_COLOR.WHITE, 0.504);
    expect(a).toBe(b); // 量化到同一档 → 同一引用
    expect(starColor(STAR_COLOR.WHITE, 0.5)).toBe(a); // 稳定命中缓存
    expect(starColor(STAR_COLOR.WHITE, 0.1)).not.toBe(a);
    expect(starColor(STAR_COLOR.ICE, 0.5)).not.toBe(a);
    // 量化后 alpha 误差不超过 1/档位数
    const parsed = parseFloat(a.slice(a.lastIndexOf(",") + 2));
    expect(Math.abs(parsed - 0.5)).toBeLessThan(0.02);
  });

  it("缓存颜色越界/非法 alpha 安全", () => {
    expect(starColor(999, 0.5)).toMatch(/^rgba\(\d+, \d+, \d+, 0\.5\)$/);
    expect(starColor(-1, 0.5)).toMatch(/^rgba\(/);
    expect(starColor(0, NaN)).toMatch(/, 0\)$/);
    expect(starColor(0, Infinity)).toMatch(/, 1\)$/);
    expect(ribbonColor(0, NaN)).toMatch(/, 0\)$/);
  });

  it("宇宙渐变包含指定的四个色标", () => {
    expect(COSMOS_GRADIENT).toContain("#0a0e27");
    expect(COSMOS_GRADIENT).toContain("#101638");
    expect(COSMOS_GRADIENT).toContain("#1a2350");
    expect(COSMOS_GRADIENT).toContain("#2a3a6e");
    expect(COSMOS_GRADIENT.startsWith("linear-gradient(180deg")).toBe(true);
  });
});
