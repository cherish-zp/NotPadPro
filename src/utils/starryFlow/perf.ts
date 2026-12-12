/**
 * 星夜流心动效引擎 —— 帧率监测与自动降级。
 *
 * 低性能设备自动降级机制：按「当前档位的目标帧间隔」判定慢帧——
 * 同样 70ms 的一帧，对 high（30fps 上限，目标 33ms）是慢帧，对 medium（目标 42ms）却不算，
 * 所以降级之后判定会自动放宽，不会一路误降到 static。
 *
 * 统计按窗口进行：每攒满 windowSize 帧，看慢帧占比是否达到 degradeRatio，达到才降一级；
 * 首几帧（预热期）不计入，避免首帧 JIT / 着色器编译误触发降级。
 */

import { clamp01, finiteOr } from "./math";
import { frameIntervalCap, lowerQuality, QUALITY_SPECS } from "./quality";
import type { QualityLevel } from "./types";

/** 慢帧判定系数：实际帧间隔 > 目标帧间隔 × 该系数才算慢 */
export const DEFAULT_SLOW_FACTOR = 1.75;
/** 每个统计窗口的帧数 */
export const DEFAULT_WINDOW_SIZE = 60;
/** 窗口内慢帧占比达到该值即降级 */
export const DEFAULT_DEGRADE_RATIO = 0.4;
/** 预热帧数 */
const DEFAULT_WARMUP_FRAMES = 20;

export interface PerfMonitorOptions {
  slowFactor?: number;
  windowSize?: number;
  degradeRatio?: number;
  /** 预热帧数（默认 20），测试时可设为 0 */
  warmupFrames?: number;
}

export interface PerfMonitor {
  /** 记录一帧的真实帧间隔（ms）；非法 / 非正的间隔被忽略 */
  record(frameIntervalMs: number): void;
  /** 当前档位 */
  readonly level: QualityLevel;
  /** 运行期间是否发生过降级 */
  readonly degraded: boolean;
}

/** 这一帧相对 level 档位的目标帧间隔是否算慢 */
export function isSlowFrame(
  intervalMs: number,
  level: QualityLevel,
  slowFactor: number = DEFAULT_SLOW_FACTOR
): boolean {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) return false;
  const cap = frameIntervalCap(level);
  if (!Number.isFinite(cap)) return false; // static 不跑循环，不存在慢帧
  const factor = Number.isFinite(slowFactor) && slowFactor > 0 ? slowFactor : DEFAULT_SLOW_FACTOR;
  return intervalMs > cap * factor;
}

function isQuality(value: unknown): value is QualityLevel {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(QUALITY_SPECS, value);
}

export function createPerfMonitor(initial: QualityLevel = "high", opts: PerfMonitorOptions = {}): PerfMonitor {
  const slowFactor =
    Number.isFinite(opts.slowFactor) && (opts.slowFactor as number) > 0
      ? (opts.slowFactor as number)
      : DEFAULT_SLOW_FACTOR;
  const windowSizeOpt = opts.windowSize;
  const windowSize =
    windowSizeOpt !== undefined && Number.isFinite(windowSizeOpt) && windowSizeOpt >= 2
      ? Math.round(windowSizeOpt)
      : DEFAULT_WINDOW_SIZE;
  const degradeRatio = clamp01(finiteOr(opts.degradeRatio ?? DEFAULT_DEGRADE_RATIO, DEFAULT_DEGRADE_RATIO));
  let level: QualityLevel = isQuality(initial) ? initial : "high";
  let degraded = false;
  let warmup = Math.max(0, Math.round(finiteOr(opts.warmupFrames ?? DEFAULT_WARMUP_FRAMES, DEFAULT_WARMUP_FRAMES)));
  let total = 0;
  let slow = 0;

  return {
    record(frameIntervalMs: number): void {
      if (level === "static") return;
      if (!Number.isFinite(frameIntervalMs) || frameIntervalMs <= 0) return;
      if (warmup > 0) {
        warmup--;
        return;
      }
      total++;
      if (isSlowFrame(frameIntervalMs, level, slowFactor)) slow++;
      if (total >= windowSize) {
        if (slow / total >= degradeRatio) {
          const next = lowerQuality(level);
          if (next) {
            level = next;
            degraded = true;
          }
        }
        total = 0;
        slow = 0;
      }
    },
    get level(): QualityLevel {
      return level;
    },
    get degraded(): boolean {
      return degraded;
    },
  };
}
