/**
 * 星夜流心动效引擎 —— 质量档位。
 *
 * 这里集中定义每个档位的「粒子数量 / 帧率上限 / DPR 上限」，组件与引擎共用同一份事实来源，
 * 避免出现「组件按 30fps 调度、降级判定却按 60fps」这类口径不一致。
 */

import { clamp } from "./math";
import type { QualityLevel } from "./types";

/** 基准面积：数量按 (实际面积 / 基准面积) 缩放 */
export const BASE_WIDTH = 1200;
export const BASE_HEIGHT = 800;
/** 面积缩放系数的钳制范围 */
const AREA_SCALE_MIN = 0.5;
const AREA_SCALE_MAX = 1.6;
/** 帧率门控容差：允许比目标间隔早 10% 渲染，以便落在显示器的刷新格子上 */
const FRAME_GATE_TOLERANCE = 0.9;

export const QUALITY_LEVELS = ["high", "medium", "low", "static"] as const;

/** 单个质量档位的完整规格（数量均为 1200×800 基准面积下的值） */
export interface QualitySpec {
  /** 星空：远 / 中 / 近 三层各自的数量 */
  far: number;
  mid: number;
  near: number;
  /** 星河星点数 */
  galaxy: number;
  /** 星尘数 */
  dust: number;
  /** 光带条数（不随面积缩放：光带是构图元素，不是粒子） */
  ribbons: number;
  /** 帧率上限（fps）；static 不跑循环，记为 0 */
  fpsCap: number;
  /** 设备像素比上限 */
  dprCap: number;
  /** 渲染细节档位：光带叠加遍数等（3 最丰富） */
  detail: number;
}

export const QUALITY_SPECS: Record<QualityLevel, QualitySpec> = {
  high: { far: 70, mid: 40, near: 20, galaxy: 150, dust: 50, ribbons: 5, fpsCap: 30, dprCap: 2, detail: 3 },
  // medium / low 按 70:40:20 的比例取整后微调，使三层之和恰为总数
  medium: { far: 48, mid: 28, near: 14, galaxy: 100, dust: 30, ribbons: 3, fpsCap: 24, dprCap: 1.5, detail: 2 },
  low: { far: 32, mid: 19, near: 9, galaxy: 60, dust: 16, ribbons: 3, fpsCap: 18, dprCap: 1, detail: 1 },
  // static 数量同 high：只渲染一帧，没有逐帧开销，可以给足细节
  static: { far: 70, mid: 40, near: 20, galaxy: 150, dust: 50, ribbons: 5, fpsCap: 0, dprCap: 2, detail: 3 },
};

function isQuality(value: unknown): value is QualityLevel {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(QUALITY_SPECS, value);
}

/** 是否为完全静止的档位 */
export function isStaticQuality(q: QualityLevel): boolean {
  return q === "static";
}

/** 降级链：high → medium → low → static；已是 static 返回 null */
export function lowerQuality(q: QualityLevel): QualityLevel | null {
  switch (q) {
    case "high":
      return "medium";
    case "medium":
      return "low";
    case "low":
      return "static";
    default:
      return null;
  }
}

/** 面积缩放系数 = clamp(实际面积 / 基准面积, 0.5, 1.6)；非法尺寸回落为 1 */
export function areaScale(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  const ratio = (width * height) / (BASE_WIDTH * BASE_HEIGHT);
  if (!Number.isFinite(ratio)) return 1;
  return clamp(ratio, AREA_SCALE_MIN, AREA_SCALE_MAX);
}

/** 按面积缩放后的粒子数（至少 1 个） */
export function scaleCount(base: number, width: number, height: number): number {
  if (!(base > 0)) return 1;
  return Math.max(1, Math.round(base * areaScale(width, height)));
}

/**
 * 初始档位：≥ 6 逻辑核给 high，否则 medium。
 * 拿不到核数（非浏览器 / 测试环境）时不做悲观假设，按 high 处理——
 * 真实的性能压力由 PerfMonitor 在运行期根据实际帧间隔接管。
 */
export function detectInitialQuality(env: { hardwareConcurrency?: number } = globalThisNavigator()): QualityLevel {
  const cores = env.hardwareConcurrency;
  if (typeof cores !== "number" || !Number.isFinite(cores) || cores <= 0) return "high";
  return cores >= 6 ? "high" : "medium";
}

/** 读取 navigator.hardwareConcurrency；无 navigator 时返回空对象 */
function globalThisNavigator(): { hardwareConcurrency?: number } {
  if (typeof navigator === "undefined") return {};
  return { hardwareConcurrency: navigator.hardwareConcurrency };
}

/** 实际使用的设备像素比 = min(设备 DPR, 档位上限)；非法 DPR 兜底为 1 */
export function effectiveDpr(devicePixelRatio: number | undefined, q: QualityLevel): number {
  const base =
    typeof devicePixelRatio === "number" && Number.isFinite(devicePixelRatio) && devicePixelRatio > 0
      ? devicePixelRatio
      : 1;
  return Math.min(base, QUALITY_SPECS[q].dprCap);
}

/** 目标帧间隔（ms）；static 没有帧，返回 Infinity */
export function frameIntervalCap(q: QualityLevel): number {
  const fps = QUALITY_SPECS[q].fpsCap;
  return fps > 0 ? 1000 / fps : Number.POSITIVE_INFINITY;
}

/**
 * 帧率门控：距上一渲染帧是否已到「可以画下一帧」的时候。
 * lastFrameMs < 0 表示首帧（立即渲染）；时间倒流一律视为未到。
 */
export function isFrameDue(nowMs: number, lastFrameMs: number, q: QualityLevel): boolean {
  if (!(lastFrameMs >= 0)) return true;
  if (!Number.isFinite(nowMs)) return false;
  const cap = frameIntervalCap(q);
  if (!Number.isFinite(cap)) return false;
  return nowMs - lastFrameMs >= cap * FRAME_GATE_TOLERANCE;
}
