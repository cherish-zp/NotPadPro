import { describe, expect, it } from "vitest";
import {
  POINTER_FADE_SECONDS,
  POINTER_IDLE_MS,
  createPointerTracker,
  pointerLeft,
  pointerMoved,
  stepPointer,
} from "./index";

describe("starryFlow/pointer —— 指针缓动跟随与强度（纯逻辑）", () => {
  it("初始无指针：返回 undefined", () => {
    const t = createPointerTracker();
    expect(stepPointer(t, 0.016, 1000)).toBeUndefined();
  });

  it("首次出现时直接落在指针处（不从角落飞入），随后缓动跟随目标", () => {
    const t = createPointerTracker();
    let now = 1000;
    pointerMoved(t, 400, 300, now);
    const p1 = stepPointer(t, 0.016, now)!.pointer;
    expect(p1.x).toBe(400);
    expect(p1.y).toBe(300);
    expect(p1.strength).toBeGreaterThan(0);
    expect(p1.strength).toBeLessThan(1);

    // 移动到新目标：不瞬间跳到位，而是逐步逼近
    now += 16;
    pointerMoved(t, 800, 600, now);
    const p2 = stepPointer(t, 0.016, now)!.pointer;
    expect(p2.x).toBeGreaterThan(400);
    expect(p2.x).toBeLessThan(800);
    expect(p2.y).toBeGreaterThan(300);
    expect(p2.y).toBeLessThan(600);
    let p = p2;
    for (let i = 0; i < 120; i++) {
      now += 16;
      pointerMoved(t, 800, 600, now);
      p = stepPointer(t, 0.016, now)!.pointer;
    }
    expect(p.x).toBeCloseTo(800, 3);
    expect(p.y).toBeCloseTo(600, 3);
  });

  it("移动时强度升到 1；停下后约 2 秒内淡出为 undefined", () => {
    expect(POINTER_FADE_SECONDS).toBeCloseTo(2, 9);
    const t = createPointerTracker();
    let now = 0;
    pointerMoved(t, 100, 100, now);
    let p = stepPointer(t, 0.016, now)!.pointer;
    expect(p.strength).toBeGreaterThan(0);
    expect(p.strength).toBeLessThan(1);
    // 持续移动 → 强度接近 1
    for (let i = 0; i < 30; i++) {
      now += 16;
      pointerMoved(t, 100 + i, 100, now);
      p = stepPointer(t, 0.016, now)!.pointer;
    }
    expect(p.strength).toBeGreaterThan(0.95);
    // 刚停下：先保持一小段（空闲阈值内不淡出）
    const keep = now;
    now += POINTER_IDLE_MS - 10;
    p = stepPointer(t, 0.016, now)!.pointer;
    expect(p.strength).toBeGreaterThan(0.8);
    // 约 2 秒后归零 → undefined
    let alive = true;
    for (let i = 0; i < 400 && alive; i++) {
      now += 16;
      alive = stepPointer(t, 0.016, now) !== undefined;
    }
    expect(alive).toBe(false);
    const elapsed = (now - keep - POINTER_IDLE_MS) / 1000;
    expect(elapsed).toBeLessThan(POINTER_FADE_SECONDS + 0.5);
    expect(elapsed).toBeGreaterThan(POINTER_FADE_SECONDS * 0.6);
  });

  it("淡出是渐变的：停手后强度逐帧单调下降，不会突变", () => {
    const t = createPointerTracker();
    let now = 0;
    pointerMoved(t, 100, 100, now);
    for (let i = 0; i < 40; i++) {
      now += 16;
      pointerMoved(t, 100, 100, now);
      stepPointer(t, 0.016, now);
    }
    let prev = t.strength;
    const samples: number[] = [];
    for (let i = 0; i < 30; i++) {
      now += 16;
      const input = stepPointer(t, 0.016, now);
      const s = input ? input.pointer.strength : 0;
      expect(s).toBeLessThanOrEqual(prev + 1e-12);
      expect(prev - s).toBeLessThan(0.1); // 每帧下降幅度很小
      samples.push(s);
      prev = s;
    }
    const last = samples[samples.length - 1];
    expect(last).toBeGreaterThan(0.3); // 0.5 秒后仍在渐变中（约 2 秒才归零）
    expect(last).toBeLessThan(0.9);
  });

  it("离开窗口（pointerLeft）后更快淡出", () => {
    const t = createPointerTracker();
    let now = 0;
    pointerMoved(t, 100, 100, now);
    for (let i = 0; i < 30; i++) {
      now += 16;
      pointerMoved(t, 100, 100, now);
      stepPointer(t, 0.016, now);
    }
    expect(t.strength).toBeGreaterThan(0.9);
    pointerLeft(t);
    expect(t.inside).toBe(false);
    let frames = 0;
    let alive = true;
    while (alive && frames < 500) {
      now += 16;
      alive = stepPointer(t, 0.016, now) !== undefined;
      frames++;
    }
    expect(alive).toBe(false);
    expect(frames * 16).toBeLessThan(1000); // 远快于 2 秒的空闲淡出
  });

  it("淡出过程中再次移动：强度重新升起", () => {
    const t = createPointerTracker();
    let now = 0;
    pointerMoved(t, 50, 50, now);
    for (let i = 0; i < 30; i++) {
      now += 16;
      pointerMoved(t, 50, 50, now);
      stepPointer(t, 0.016, now);
    }
    pointerLeft(t);
    for (let i = 0; i < 10; i++) {
      now += 16;
      stepPointer(t, 0.016, now);
    }
    const faded = t.strength;
    expect(faded).toBeLessThan(0.9);
    expect(faded).toBeGreaterThan(0);
    pointerMoved(t, 300, 200, now);
    stepPointer(t, 0.016, now);
    expect(t.strength).toBeGreaterThan(faded);
    expect(t.inside).toBe(true);
  });

  it("循环内零分配：返回的是跟踪器内部复用的同一对象", () => {
    const t = createPointerTracker();
    let now = 0;
    pointerMoved(t, 100, 100, now);
    const a = stepPointer(t, 0.016, now);
    now += 16;
    pointerMoved(t, 110, 100, now);
    const b = stepPointer(t, 0.016, now);
    expect(a).toBe(b);
    expect(a!.pointer).toBe(b!.pointer);
  });

  it("非有限坐标被忽略（不把 NaN 带进场景）", () => {
    const t = createPointerTracker();
    pointerMoved(t, NaN, 100, 0);
    expect(stepPointer(t, 0.016, 0)).toBeUndefined();
    pointerMoved(t, 100, Infinity, 0);
    expect(stepPointer(t, 0.016, 0)).toBeUndefined();
  });

  it("dt 异常（NaN/负数/超大）不会破坏状态", () => {
    const t = createPointerTracker();
    pointerMoved(t, 100, 100, 0);
    expect(stepPointer(t, NaN, 0)).not.toBeUndefined();
    expect(Number.isFinite(t.strength)).toBe(true);
    expect(Number.isFinite(t.x)).toBe(true);
    stepPointer(t, -1, 0);
    stepPointer(t, 1e9, 0);
    expect(Number.isFinite(t.x)).toBe(true);
    expect(Number.isFinite(t.y)).toBe(true);
    expect(Number.isFinite(t.strength)).toBe(true);
    expect(t.strength).toBeGreaterThanOrEqual(0);
    expect(t.strength).toBeLessThanOrEqual(1);
  });
});
