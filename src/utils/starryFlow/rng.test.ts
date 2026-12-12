import { describe, expect, it } from "vitest";
import { advanceState, createRng, mixSeed, stateToUnit } from "./index";

describe("starryFlow/rng —— mulberry32 确定性随机", () => {
  it("同 seed 产生的序列完全一致", () => {
    const a = createRng(12345);
    const b = createRng(12345);
    const sa = Array.from({ length: 200 }, () => a.next());
    const sb = Array.from({ length: 200 }, () => b.next());
    expect(sa).toEqual(sb);
  });

  it("所有值都落在 [0, 1) 且分布足够分散", () => {
    const rng = createRng(2024);
    const N = 10000;
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    for (let i = 0; i < N; i++) {
      const v = rng.next();
      expect(Number.isFinite(v)).toBe(true);
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
    }
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThan(1);
    // 均值应接近 0.5（均匀分布），容差放宽到 ±0.03
    expect(sum / N).toBeGreaterThan(0.47);
    expect(sum / N).toBeLessThan(0.53);
    // 覆盖到区间的两端（避免序列塌缩到一小段）
    expect(min).toBeLessThan(0.02);
    expect(max).toBeGreaterThan(0.98);
  });

  it("不同 seed 序列不同", () => {
    const a = createRng(1);
    const b = createRng(2);
    const sa = Array.from({ length: 50 }, () => a.next());
    const sb = Array.from({ length: 50 }, () => b.next());
    expect(sa).not.toEqual(sb);
  });

  it("非有限/负数 seed 也不会产生 NaN（健壮性）", () => {
    for (const seed of [NaN, Infinity, -Infinity, -1, 0, 1e20, 0.5]) {
      const rng = createRng(seed);
      for (let i = 0; i < 20; i++) {
        const v = rng.next();
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(1);
      }
    }
  });

  it("range：值域 [min, max)", () => {
    const rng = createRng(77);
    for (let i = 0; i < 2000; i++) {
      const v = rng.range(3, 9);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThan(9);
    }
  });

  it("int：闭区间整数，两端都能取到", () => {
    const rng = createRng(88);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const v = rng.int(0, 4);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(4);
      seen.add(v);
    }
    expect(seen.size).toBe(5);
  });

  it("chance：概率 0 恒假、概率 1 恒真", () => {
    const rng = createRng(99);
    for (let i = 0; i < 200; i++) {
      expect(rng.chance(0)).toBe(false);
      expect(rng.chance(1)).toBe(true);
    }
  });

  it("gaussian：近似标准正态（均值≈0，标准差≈1）", () => {
    const rng = createRng(31415);
    const N = 6000;
    let sum = 0;
    let sumSq = 0;
    for (let i = 0; i < N; i++) {
      const v = rng.gaussian();
      expect(Number.isFinite(v)).toBe(true);
      sum += v;
      sumSq += v * v;
    }
    const mean = sum / N;
    const std = Math.sqrt(sumSq / N - mean * mean);
    expect(Math.abs(mean)).toBeLessThan(0.08);
    expect(std).toBeGreaterThan(0.92);
    expect(std).toBeLessThan(1.08);
  });

  it("无分配单步接口与闭包版逐值一致（scene 上的纯数字 rng 依赖这一点）", () => {
    const seed = 987654321;
    const rng = createRng(seed);
    let state = seed >>> 0;
    for (let i = 0; i < 64; i++) {
      state = advanceState(state);
      expect(rng.next()).toBe(stateToUnit(state));
      expect(rng.state).toBe(state);
    }
  });

  it("mixSeed：确定性、不同盐值不同、结果为 uint32", () => {
    expect(mixSeed(42, 1)).toBe(mixSeed(42, 1));
    const salts = new Set<number>();
    for (let salt = 0; salt < 16; salt++) {
      const mixed = mixSeed(42, salt);
      expect(Number.isInteger(mixed)).toBe(true);
      expect(mixed).toBeGreaterThanOrEqual(0);
      expect(mixed).toBeLessThanOrEqual(0xffffffff);
      salts.add(mixed);
    }
    expect(salts.size).toBe(16);
    // 不同盐值派生出的随机流互不相同（各子系统独立取随机数）
    const a = Array.from({ length: 8 }, () => createRng(mixSeed(42, 1)).next());
    const b = Array.from({ length: 8 }, () => createRng(mixSeed(42, 2)).next());
    expect(a).not.toEqual(b);
  });
});
