import { describe, expect, it } from "vitest";
import {
  BASE_HEIGHT,
  BASE_WIDTH,
  QUALITY_LEVELS,
  QUALITY_SPECS,
  areaScale,
  detectInitialQuality,
  effectiveDpr,
  frameIntervalCap,
  isFrameDue,
  isStaticQuality,
  lowerQuality,
  scaleCount,
  type QualityLevel,
} from "./index";

describe("starryFlow/quality —— 质量档位与数量/帧率/DPR 规则", () => {
  it("四个质量等级齐全", () => {
    expect([...QUALITY_LEVELS]).toEqual(["high", "medium", "low", "static"]);
    expect(BASE_WIDTH).toBe(1200);
    expect(BASE_HEIGHT).toBe(800);
  });

  it("各等级基准数量（1200×800）", () => {
    expect(QUALITY_SPECS.high).toMatchObject({ far: 70, mid: 40, near: 20, galaxy: 150, dust: 50, ribbons: 5 });
    expect(QUALITY_SPECS.medium).toMatchObject({ far: 48, mid: 28, near: 14, galaxy: 100, dust: 30, ribbons: 3 });
    expect(QUALITY_SPECS.low).toMatchObject({ far: 32, mid: 19, near: 9, galaxy: 60, dust: 16, ribbons: 3 });
    expect(QUALITY_SPECS.static).toMatchObject({ far: 70, mid: 40, near: 20, galaxy: 150, dust: 50, ribbons: 5 });
  });

  it("帧率上限与 DPR 上限", () => {
    expect(QUALITY_SPECS.high.fpsCap).toBe(30);
    expect(QUALITY_SPECS.medium.fpsCap).toBe(24);
    expect(QUALITY_SPECS.low.fpsCap).toBe(18);
    expect(QUALITY_SPECS.high.dprCap).toBe(2);
    expect(QUALITY_SPECS.medium.dprCap).toBe(1.5);
    expect(QUALITY_SPECS.low.dprCap).toBe(1);
  });

  it("areaScale：按面积比缩放并钳制在 [0.5, 1.6]", () => {
    expect(areaScale(1200, 800)).toBeCloseTo(1, 12);
    expect(areaScale(600, 400)).toBe(0.5); // 面积比 0.25 → 钳到下限
    expect(areaScale(2400, 1600)).toBe(1.6); // 面积比 4 → 钳到上限
    expect(areaScale(1800, 800)).toBeCloseTo(1.5, 12);
    // 非法尺寸不产生 NaN
    expect(Number.isFinite(areaScale(0, 0))).toBe(true);
    expect(Number.isFinite(areaScale(NaN, 10))).toBe(true);
  });

  it("scaleCount：至少 1 个，随面积单调增加", () => {
    expect(scaleCount(130, 1200, 800)).toBe(130);
    expect(scaleCount(130, 600, 400)).toBe(65);
    expect(scaleCount(130, 2400, 1600)).toBe(208);
    expect(scaleCount(1, 300, 200)).toBe(1);
    expect(scaleCount(0, 1200, 800)).toBe(1);
  });

  it("isStaticQuality / lowerQuality 降级链", () => {
    expect(isStaticQuality("static")).toBe(true);
    expect(isStaticQuality("high")).toBe(false);
    expect(isStaticQuality("medium")).toBe(false);
    expect(isStaticQuality("low")).toBe(false);
    expect(lowerQuality("high")).toBe("medium");
    expect(lowerQuality("medium")).toBe("low");
    expect(lowerQuality("low")).toBe("static");
    expect(lowerQuality("static")).toBeNull();
  });

  it("detectInitialQuality：≥6 核 high，否则 medium；非浏览器/无信息视为 high", () => {
    expect(detectInitialQuality({ hardwareConcurrency: 6 })).toBe("high");
    expect(detectInitialQuality({ hardwareConcurrency: 12 })).toBe("high");
    expect(detectInitialQuality({ hardwareConcurrency: 4 })).toBe("medium");
    expect(detectInitialQuality({ hardwareConcurrency: 2 })).toBe("medium");
    expect(detectInitialQuality({ hardwareConcurrency: undefined })).toBe("high");
    expect(detectInitialQuality({ hardwareConcurrency: 0 })).toBe("high");
    expect(detectInitialQuality({ hardwareConcurrency: NaN })).toBe("high");
    expect(["high", "medium"]).toContain(detectInitialQuality());
  });

  it("effectiveDpr：取设备 DPR 与等级上限的较小值", () => {
    expect(effectiveDpr(1, "high")).toBe(1);
    expect(effectiveDpr(2, "high")).toBe(2);
    expect(effectiveDpr(3, "high")).toBe(2);
    expect(effectiveDpr(3, "medium")).toBe(1.5);
    expect(effectiveDpr(3, "low")).toBe(1);
    expect(effectiveDpr(1.25, "medium")).toBe(1.25);
    // 非法 DPR 兜底为 1，绝不产生 0/NaN（否则画布尺寸会归零）
    expect(effectiveDpr(0, "high")).toBe(1);
    expect(effectiveDpr(NaN, "low")).toBe(1);
    expect(effectiveDpr(undefined, "low")).toBe(1);
  });

  it("isFrameDue：帧率上限门控（未到间隔则跳帧）", () => {
    const q: QualityLevel = "high"; // 30fps → 33.33ms
    expect(isFrameDue(1000, -1, q)).toBe(true); // 首帧立即渲染
    expect(isFrameDue(1000 + 16.7, 1000, q)).toBe(false);
    expect(isFrameDue(1000 + 33.4, 1000, q)).toBe(true);
    // 允许 10% 的显示刷新格子容差，但不会明显超过上限
    expect(isFrameDue(1000 + 30.2, 1000, q)).toBe(true);
    expect(isFrameDue(1000 + 29.5, 1000, q)).toBe(false);
    // 时间倒流/异常时间戳不渲染，避免出现负 dt
    expect(isFrameDue(900, 1000, q)).toBe(false);
    const cap = frameIntervalCap("high");
    expect(cap).toBeCloseTo(1000 / 30, 9);
  });
});
