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
  it("参考色解析正确（星河紫 / 星河青 / 冰蓝 / 极光蓝 / 蓝紫 / 午夜深蓝）", () => {
    expect(hexToRgb("#a78bfa")).toEqual({ r: 167, g: 139, b: 250 });
    expect(hexToRgb("#7cd9ff")).toEqual({ r: 124, g: 217, b: 255 });
    expect(hexToRgb("#b7e4ff")).toEqual({ r: 183, g: 228, b: 255 });
    expect(hexToRgb("#6bbfff")).toEqual({ r: 107, g: 191, b: 255 });
    expect(hexToRgb("#96a9f5")).toEqual({ r: 150, g: 169, b: 245 });
    expect(hexToRgb("#0B1530")).toEqual({ r: 11, g: 21, b: 48 });
  });

  it("三位简写与非法输入也能安全处理", () => {
    expect(hexToRgb("#fff")).toEqual({ r: 255, g: 255, b: 255 });
    expect(hexToRgb("不是颜色")).toEqual({ r: 255, g: 255, b: 255 });
  });

  it("光带调色板按参考色顺序排列", () => {
    expect(RIBBON_COLORS[RIBBON_COLOR.VIOLET]).toEqual({ r: 167, g: 139, b: 250 });
    expect(RIBBON_COLORS[RIBBON_COLOR.CYAN]).toEqual({ r: 124, g: 217, b: 255 });
    expect(RIBBON_COLORS[RIBBON_COLOR.ICE]).toEqual({ r: 183, g: 228, b: 255 });
    expect(RIBBON_COLORS[RIBBON_COLOR.BLUE]).toEqual({ r: 107, g: 191, b: 255 });
    expect(RIBBON_COLORS[RIBBON_COLOR.LILAC]).toEqual({ r: 150, g: 169, b: 245 });
  });

  it("星点调色板：银白 / 冰蓝 / 淡蓝 / 浅蓝 / 银蓝（2.0 全冷色）", () => {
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
    expect(COSMOS_GRADIENT).toContain("#0B1530");
    expect(COSMOS_GRADIENT).toContain("#101D3B");
    expect(COSMOS_GRADIENT).toContain("#16244C");
    expect(COSMOS_GRADIENT).toContain("#1E315F");
    expect(COSMOS_GRADIENT.startsWith("linear-gradient(180deg")).toBe(true);
  });
});
