/**
 * 星夜流心动效引擎 —— 通用数学工具。
 *
 * 全部是无副作用的纯函数；所有会接收「外部输入」的入口（clamp01 / finiteOr）
 * 都对 NaN/Infinity 做了兜底：Canvas 的数值参数一旦出现 NaN，整条绘制指令会被静默丢弃，
 * 表现为星星「凭空消失」且极难排查，所以宁可在这里多挡一层。
 */

/** 圆周角（rad） */
export const TAU = Math.PI * 2;
/** 1° 对应的弧度 */
export const DEG = Math.PI / 180;

/** 钳制到 [min, max] */
export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** 钳制到 [0, 1]；非有限数与负无穷一律视为 0，正无穷视为 1 */
export function clamp01(v: number): number {
  if (!(v > 0)) return 0;
  return v > 1 ? 1 : v;
}

/** 线性插值 */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * 平滑插值（Hermite）：两端导数为 0，比线性过渡更「有质感」。
 * edge0 > edge1 时得到的是镜像的递减曲线（用于淡出段）。
 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (span === 0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / span);
  return t * t * (3 - 2 * t);
}

/** 先快后慢（用于「出现/放大」） */
export function easeOutCubic(t: number): number {
  const k = clamp01(t);
  return 1 - (1 - k) * (1 - k) * (1 - k);
}

/** 先慢后快（用于「消失/收缩」） */
export function easeInCubic(t: number): number {
  const k = clamp01(t);
  return k * k * k;
}

/** 取小数部分，结果落在 [0, 1) */
export function fract(v: number): number {
  return v - Math.floor(v);
}

/** 把 v 周期性回绕到 [min, max)（环形边界） */
export function wrapRange(v: number, min: number, max: number): number {
  const span = max - min;
  if (!(span > 0)) return min;
  let r = (v - min) % span;
  if (r < 0) r += span;
  return r + min;
}

/** 非有限数用 fallback 替换 */
export function finiteOr(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}
