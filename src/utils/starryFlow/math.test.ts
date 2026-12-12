import { describe, expect, it } from "vitest";
import {
  DEG,
  TAU,
  clamp,
  clamp01,
  easeInCubic,
  easeOutCubic,
  finiteOr,
  fract,
  lerp,
  smoothstep,
  wrapRange,
} from "./index";

describe("starryFlow/math —— 动效通用数学工具", () => {
  it("常量", () => {
    expect(TAU).toBeCloseTo(Math.PI * 2, 12);
    expect(DEG).toBeCloseTo(Math.PI / 180, 12);
  });

  it("clamp / clamp01", () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-5, 0, 3)).toBe(0);
    expect(clamp(1.5, 0, 3)).toBe(1.5);
    expect(clamp01(-0.2)).toBe(0);
    expect(clamp01(1.2)).toBe(1);
    expect(clamp01(0.4)).toBe(0.4);
  });

  it("lerp", () => {
    expect(lerp(10, 20, 0)).toBe(10);
    expect(lerp(10, 20, 1)).toBe(20);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });

  it("smoothstep：两端取 0/1，中点 0.5，单调平滑", () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 0)).toBe(0);
    expect(smoothstep(0, 1, 1)).toBe(1);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    let prev = -1;
    for (let x = 0; x <= 1.0001; x += 0.05) {
      const v = smoothstep(0, 1, x);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = v;
    }
    // 反向区间（edge0 > edge1）也能正确得到递减的平滑曲线
    expect(smoothstep(1, 0, 0.25)).toBeCloseTo(1 - smoothstep(0, 1, 0.25), 12);
  });

  it("easeOutCubic / easeInCubic", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeInCubic(0)).toBe(0);
    expect(easeInCubic(1)).toBe(1);
    // easeOut 前半段就已走过一大半，easeIn 则相反
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.8);
    expect(easeInCubic(0.5)).toBeLessThan(0.2);
  });

  it("fract / wrapRange", () => {
    expect(fract(3.25)).toBeCloseTo(0.25, 12);
    expect(fract(-0.25)).toBeCloseTo(0.75, 12);
    expect(wrapRange(10.5, 0, 10)).toBeCloseTo(0.5, 12);
    expect(wrapRange(-1, 0, 10)).toBeCloseTo(9, 12);
    expect(wrapRange(5, 0, 10)).toBe(5);
    expect(wrapRange(10, 0, 10)).toBe(0);
  });

  it("finiteOr：非有限数兜底", () => {
    expect(finiteOr(NaN, 3)).toBe(3);
    expect(finiteOr(Infinity, 3)).toBe(3);
    expect(finiteOr(-Infinity, 3)).toBe(3);
    expect(finiteOr(2.5, 3)).toBe(2.5);
  });
});
