/**
 * 星夜流心动效引擎 —— 运动学（派生量计算）。
 *
 * 场景里的粒子只保存「固有参数 + 积分量」（位置、速度、相位、已存活时间）；
 * 每一帧真正用来绘制的量（透明度、缩放、像素坐标、亮度波增益）由这里算出。
 * scene.ts（构建时算初值，保证场景一创建就能直接渲染）与 simulate.ts（每步推进后）
 * 共用同一份实现，二者因此不需要互相引用。
 */

import { TAU, clamp01, easeOutCubic, fract, smoothstep } from "./math";
import type {
  Dust,
  Flash,
  GalaxyBand,
  GalaxyStar,
  Meteor,
  Ribbon,
  RibbonPoint,
  Star,
} from "./types";

// ───────────────────────────── 常量 ─────────────────────────────

/** 星河整体亮度的呼吸周期（秒） */
export const GALAXY_BREATH_PERIOD = 24;
/** 流星：前 12% 淡入（形成），末段 25% 淡出 */
export const METEOR_FADE_IN = 0.12;
export const METEOR_FADE_OUT_START = 0.75;
/** 星光闪耀的峰值时刻（占寿命比例） */
export const FLASH_PEAK = 0.3;
/** 指针对星尘的影响半径（px）与最大推开距离（px） */
export const DUST_PUSH_RADIUS = 140;
export const DUST_PUSH_DISTANCE = 16;
/** 星尘位移弹簧的角频率（临界阻尼）：约 0.4 秒到位，离开后回弹 */
const DUST_SPRING_OMEGA = 12;
/** 星河亮度波沿轴传播的速率（px/s，基准面积） */
const GALAXY_WAVE_SPEED = 120;

// ───────────────────────────── 包络与节律（纯函数） ─────────────────────────────

/** 星河整体亮度：约 24 秒周期性起伏，范围 [0.64, 1] */
export function galaxyBrightness(t: number): number {
  return clamp01(0.82 + 0.18 * Math.sin((TAU * t) / GALAXY_BREATH_PERIOD));
}

/**
 * 流星的生命周期包络（p = 已存活时间 / 寿命）：
 * 前 12% 淡入「形成」→ 中段全亮「下落」→ 末段 25% 淡出；p ∉ (0, 1) 时为 0。
 */
export function meteorEnvelope(p: number): number {
  if (!(p > 0) || p >= 1) return 0;
  return smoothstep(0, METEOR_FADE_IN, p) * (1 - smoothstep(METEOR_FADE_OUT_START, 1, p));
}

/** 星光闪耀的包络：约 30% 处到峰值，随后渐灭；p ∉ (0, 1) 时为 0 */
export function flashEnvelope(p: number): number {
  if (!(p > 0) || p >= 1) return 0;
  const rise = p >= FLASH_PEAK ? 1 : easeOutCubic(p / FLASH_PEAK);
  return rise * (1 - smoothstep(FLASH_PEAK, 1, p));
}

/** 亮头当前在光带上的位置（0–1 循环）；每 wavePeriod 秒走完一趟，方向由 waveDir 决定 */
export function ribbonWavePos(r: Ribbon, t: number): number {
  return fract(r.wavePhase + (r.waveDir ?? 1) * (t / r.wavePeriod));
}

/**
 * 某一刻光带的归一化控制点：位置 = 基准 + 幅度 × sin(角频率 × t + 相位)。
 * 角频率恒为 2π·k / 光带周期，所以整条光带严格以 period 为周期循环。
 * out 传入等长数组时可复用对象（渲染循环内零分配）。
 */
export function ribbonNodesAt(
  r: Ribbon,
  t: number,
  out?: RibbonPoint[],
  layer: "main" | "filament" = "main"
): RibbonPoint[] {
  const nodes = layer === "filament" ? r.filament : r.nodes;
  const result = out ?? nodes.map(() => ({ u: 0, v: 0 }));
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    result[i].u = n.u + n.ampU * Math.sin(n.freqU * t + n.phaseU);
    result[i].v = n.v + n.ampV * Math.sin(n.freqV * t + n.phaseV);
  }
  return result;
}

/** 把某一层控制点换算成像素坐标，写进扁平数组 [x0, y0, x1, y1, …]（原地覆写，不分配） */
export function ribbonPixelPoints(
  r: Ribbon,
  layer: "main" | "filament",
  t: number,
  scratch: RibbonPoint[],
  out: number[]
): void {
  ribbonNodesAt(r, t, scratch, layer);
  const cos = Math.cos(r.angle);
  const sin = Math.sin(r.angle);
  const ux = cos * r.proj;
  const uy = sin * r.proj;
  const nx = -sin * r.cross;
  const ny = cos * r.cross;
  for (let i = 0; i < scratch.length; i++) {
    const p = scratch[i];
    out[i * 2] = r.cx + p.u * ux + p.v * nx;
    out[i * 2 + 1] = r.cy + p.u * uy + p.v * ny;
  }
}

// ───────────────────────────── 粒子派生量 ─────────────────────────────

/** 星空：闪烁（2–6s）× 呼吸（6–14s）→ 透明度与轻微缩放 */
export function deriveStar(s: Star, t: number): void {
  const twinkle = 0.5 + 0.5 * Math.sin(s.twinkleFreq * t + s.twinklePhase);
  const breath = 0.5 + 0.5 * Math.sin(s.breathFreq * t + s.breathPhase);
  s.alpha = clamp01(s.brightness * (0.55 + 0.45 * twinkle) * (0.8 + 0.2 * breath));
  s.scale = 1 + 0.18 * (twinkle - 0.5) + 0.08 * (breath - 0.5);
}

/** 星河星点：像素坐标 + （整体呼吸 × 闪烁 × 亮度波增益）→ 透明度与缩放 */
export function deriveGalaxy(g: GalaxyStar, band: GalaxyBand, t: number): void {
  g.x = band.cx + g.s * band.dirX + g.n * band.normalX;
  g.y = band.cy + g.s * band.dirY + g.n * band.normalY;
  // 亮度波：沿轴从左下扫到右上，boost = 1 表示正处在波前
  g.boost = 0.5 + 0.5 * Math.cos(TAU * (g.s / band.waveLength - t / band.wavePeriod + band.wavePhase));
  const twinkle = 0.5 + 0.5 * Math.sin(g.twinkleFreq * t + g.twinklePhase);
  g.alpha = clamp01(g.brightness * galaxyBrightness(t) * (0.55 + 0.45 * twinkle) * (0.7 + 0.5 * g.boost));
  g.scale = 0.9 + 0.25 * g.boost + 0.08 * (twinkle - 0.5);
}

/** 星尘的透明度（位置相关量见 simulate.ts 的 stepDust） */
export function deriveDustAlpha(d: Dust, t: number): void {
  const twinkle = 0.5 + 0.5 * Math.sin(d.twinkleFreq * t + d.twinklePhase);
  d.alpha = clamp01(d.brightness * (0.7 + 0.3 * twinkle));
}

/** 流星包络 */
export function deriveMeteor(m: Meteor): void {
  m.alpha = clamp01(m.brightness * meteorEnvelope(m.age / m.life));
}

/** 星光闪耀：像素坐标、包络与「先放大再收缩」的缩放 */
export function deriveFlash(f: Flash, band: GalaxyBand): void {
  const p = f.age / f.life;
  f.alpha = flashEnvelope(p);
  const grow = clamp01(p / FLASH_PEAK);
  const shrink = 1 - 0.55 * smoothstep(0.45, 1, p);
  f.scale = clamp01(easeOutCubic(grow) * shrink);
  f.x = band.cx + f.s * band.dirX + f.n * band.normalX;
  f.y = band.cy + f.s * band.dirY + f.n * band.normalY;
}
