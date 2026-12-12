import { describe, expect, it } from "vitest";
import {
  DEFAULT_DEGRADE_RATIO,
  DEFAULT_SLOW_FACTOR,
  DEFAULT_WINDOW_SIZE,
  createPerfMonitor,
  frameIntervalCap,
  isSlowFrame,
} from "./index";

/** 连续喂 n 帧固定间隔 */
function feed(mon: ReturnType<typeof createPerfMonitor>, intervalMs: number, n: number): void {
  for (let i = 0; i < n; i++) mon.record(intervalMs);
}

describe("starryFlow/perf —— 帧率监测与自动降级", () => {
  it("默认参数", () => {
    expect(DEFAULT_SLOW_FACTOR).toBeGreaterThan(1);
    expect(DEFAULT_SLOW_FACTOR).toBeLessThan(3);
    expect(DEFAULT_WINDOW_SIZE).toBeGreaterThanOrEqual(10);
    expect(DEFAULT_DEGRADE_RATIO).toBeGreaterThan(0);
    expect(DEFAULT_DEGRADE_RATIO).toBeLessThanOrEqual(1);
  });

  it("isSlowFrame：相对当前等级的目标帧间隔判定", () => {
    // high = 30fps 上限 → 33.33ms；×1.75 ≈ 58.3ms 才算慢
    expect(isSlowFrame(16.7, "high")).toBe(false);
    expect(isSlowFrame(33.4, "high")).toBe(false);
    expect(isSlowFrame(50, "high")).toBe(false);
    expect(isSlowFrame(70, "high")).toBe(true);
    expect(isSlowFrame(1000, "high")).toBe(true);
    // medium = 24fps → 41.67ms；low = 18fps → 55.56ms：等级越低，判定越宽松
    expect(isSlowFrame(60, "medium")).toBe(false);
    expect(isSlowFrame(80, "medium")).toBe(true);
    expect(isSlowFrame(90, "low")).toBe(false);
    expect(isSlowFrame(120, "low")).toBe(true);
    // static 不跑循环，不存在「慢帧」
    expect(isSlowFrame(5000, "static")).toBe(false);
    // 非法间隔不算慢帧（避免 NaN 污染统计）
    expect(isSlowFrame(NaN, "high")).toBe(false);
    expect(isSlowFrame(0, "high")).toBe(false);
    expect(isSlowFrame(-3, "high")).toBe(false);
    // 自定义 slowFactor
    expect(isSlowFrame(40, "high", 1.1)).toBe(true);
    expect(isSlowFrame(40, "high", 2)).toBe(false);
  });

  it("初始等级与默认值", () => {
    expect(createPerfMonitor().level).toBe("high");
    expect(createPerfMonitor("low").level).toBe("low");
    expect(createPerfMonitor("static").level).toBe("static");
    expect(createPerfMonitor().degraded).toBe(false);
  });

  it("全是快帧：不降级", () => {
    const mon = createPerfMonitor("high");
    feed(mon, 33.4, 500); // 远超多个统计窗口
    expect(mon.level).toBe("high");
    expect(mon.degraded).toBe(false);
  });

  it("连续慢帧：逐级降级 high → medium → low → static", () => {
    const mon = createPerfMonitor("high", { windowSize: 10, warmupFrames: 0 });
    feed(mon, 200, 10);
    expect(mon.level).toBe("medium");
    expect(mon.degraded).toBe(true);
    feed(mon, 200, 10);
    expect(mon.level).toBe("low");
    feed(mon, 200, 10);
    expect(mon.level).toBe("static");
  });

  it("默认参数下也能一路降到 static（含预热帧）", () => {
    const mon = createPerfMonitor("high");
    const frames = DEFAULT_WINDOW_SIZE * 3 + 30;
    feed(mon, 500, frames);
    expect(mon.level).toBe("static");
  });

  it("慢帧占比不足阈值：只重置窗口，不降级", () => {
    const mon = createPerfMonitor("high", { windowSize: 10, warmupFrames: 0, degradeRatio: 0.5 });
    for (let w = 0; w < 6; w++) {
      feed(mon, 500, 4); // 40% 慢帧
      feed(mon, 33, 6);
    }
    expect(mon.level).toBe("high");
    expect(mon.degraded).toBe(false);
    // 刚好达到阈值（50%）则降级
    feed(mon, 500, 5);
    feed(mon, 33, 5);
    expect(mon.level).toBe("medium");
  });

  it("降级后按新等级的目标帧间隔重新判定（更宽松）", () => {
    const mon = createPerfMonitor("high", { windowSize: 6, warmupFrames: 0 });
    feed(mon, 70, 6); // 70ms 对 high 是慢帧 → medium
    expect(mon.level).toBe("medium");
    feed(mon, 70, 6); // 同样 70ms 对 medium（阈值 ≈72.9ms）不算慢 → 维持 medium
    expect(mon.level).toBe("medium");
  });

  it("static 之后不再变化", () => {
    const mon = createPerfMonitor("static");
    feed(mon, 2000, 300);
    expect(mon.level).toBe("static");
    expect(mon.degraded).toBe(false);
    // 降级到 static 之后继续记录也不会再变、不抛错
    const mon2 = createPerfMonitor("low", { windowSize: 4, warmupFrames: 0 });
    feed(mon2, 500, 4);
    expect(mon2.level).toBe("static");
    feed(mon2, 500, 100);
    expect(mon2.level).toBe("static");
    expect(mon2.degraded).toBe(true);
  });

  it("预热期内的慢帧不计入统计（避免首帧 JIT/着色器编译误触发降级）", () => {
    const mon = createPerfMonitor("high", { windowSize: 4, warmupFrames: 3 });
    feed(mon, 1000, 3); // 预热 3 帧：忽略
    feed(mon, 33, 4); // 窗口内全是快帧
    expect(mon.level).toBe("high");
    expect(mon.degraded).toBe(false);
    const mon2 = createPerfMonitor("high", { windowSize: 4, warmupFrames: 0 });
    feed(mon2, 1000, 3);
    feed(mon2, 33, 1); // 3/4 慢帧 → 降级
    expect(mon2.level).toBe("medium");
  });

  it("非法/零间隔被忽略，不会污染窗口", () => {
    const mon = createPerfMonitor("high", { windowSize: 4, warmupFrames: 0 });
    mon.record(NaN);
    mon.record(0);
    mon.record(-10);
    mon.record(Infinity);
    feed(mon, 33, 4);
    expect(mon.level).toBe("high");
  });

  it("帧间隔上限随等级变化", () => {
    expect(frameIntervalCap("high")).toBeCloseTo(1000 / 30, 9);
    expect(frameIntervalCap("medium")).toBeCloseTo(1000 / 24, 9);
    expect(frameIntervalCap("low")).toBeCloseTo(1000 / 18, 9);
  });
});
