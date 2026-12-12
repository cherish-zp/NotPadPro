/**
 * 星夜流心动效引擎 —— 调色板。
 *
 * 两套颜色：星点（STAR_COLORS，白 / 冰蓝 / 淡蓝 / 淡紫 / 暖白）与光带（RIBBON_COLORS）。
 *
 * 关于缓存：Canvas 2D 的 fillStyle 只能是字符串，每帧给几百个粒子各拼一个
 * "rgba(...)" 字符串会产生大量短命对象。这里把透明度量化成 64 档并缓存字符串，
 * 渲染循环稳定后取色是零分配的（64 档的量化误差 ≤ 1/128，肉眼不可分辨）。
 */

import { clamp01 } from "./math";

export interface RGB {
  r: number;
  g: number;
  b: number;
}

/** 解析 #rgb / #rrggbb；无法解析时回落为白色（宁可少一点色彩，也不让画面出现 NaN） */
export function hexToRgb(hex: string): RGB {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) {
    h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  }
  if (!/^[0-9a-fA-F]{6}$/.test(h)) {
    return { r: 255, g: 255, b: 255 };
  }
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgb(r: number, g: number, b: number): RGB {
  return { r, g, b };
}

/** 星点调色板索引 */
export const STAR_COLOR = {
  /** 银白 */
  WHITE: 0,
  /** 冰蓝 #B7E4FF */
  ICE: 1,
  /** 淡蓝 #CFE4FF */
  LIGHT_BLUE: 2,
  /** 浅蓝 #A9C9FF */
  PALE: 3,
  /** 银蓝（微光点缀） */
  SILVER: 4,
} as const;

/** 星点颜色：银白与淡蓝为主（星夜流心 2.0：整个星场偏冷、去暖色） */
export const STAR_COLORS: readonly RGB[] = [
  rgb(255, 255, 255), // WHITE 银白
  rgb(183, 228, 255), // ICE   #B7E4FF 冰蓝
  rgb(207, 228, 255), // LIGHT_BLUE #CFE4FF 淡蓝
  rgb(169, 201, 255), // PALE  #A9C9FF 浅蓝
  rgb(232, 241, 255), // SILVER #E8F1FF 银蓝
];

/** 光带调色板索引 */
export const RIBBON_COLOR = {
  /** 星河紫 #A78BFA（流心色） */
  VIOLET: 0,
  /** 星河青 #7CD9FF */
  CYAN: 1,
  /** 冰蓝 #B7E4FF */
  ICE: 2,
  /** 极光蓝 #6BBFFF */
  BLUE: 3,
  /** 蓝紫 #96A9F5 */
  LILAC: 4,
} as const;

/** 光带参考色：星河紫（流心）/ 星河青 / 冰蓝 / 极光蓝 / 蓝紫 */
export const RIBBON_COLORS: readonly RGB[] = [
  rgb(167, 139, 250), // VIOLET #A78BFA
  rgb(124, 217, 255), // CYAN   #7CD9FF
  rgb(183, 228, 255), // ICE    #B7E4FF
  rgb(107, 191, 255), // BLUE   #6BBFFF
  rgb(150, 169, 245), // LILAC  #96A9F5
];

/** 宇宙渐变（画布下方由 DOM 层提供；此处导出供背景组件与测试共用同一份字面量）。
 *  星夜流心 2.0：午夜深蓝 #0B1530 → 深海星空蓝，整窗一张连续底色。 */
export const COSMOS_GRADIENT =
  "linear-gradient(180deg, #0B1530 0%, #101D3B 35%, #16244C 65%, #1E315F 100%)";

/** 透明度保留 3 位小数：既够细腻，又避免 "0.30000000000000004" 这类长字符串 */
function formatAlpha(a: number): string {
  return String(Math.round(clamp01(a) * 1000) / 1000);
}

/** 构造 rgba 字符串（每次调用都会新建字符串；逐帧批量取色请用带缓存的 starColor / ribbonColor） */
export function rgba(color: RGB, alpha: number): string {
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${formatAlpha(alpha)})`;
}

const ALPHA_STEPS = 64;

/** 按颜色索引 × 透明度档位缓存的取色器 */
class ColorCache {
  private readonly table: (string | undefined)[] = [];

  constructor(private readonly colors: readonly RGB[]) {}

  get(index: number, alpha: number): string {
    const n = this.colors.length;
    // 负数/越界索引按模回绕，NaN 落到白色
    const i = Number.isInteger(index) ? ((index % n) + n) % n : 0;
    const level = Math.round(clamp01(alpha) * ALPHA_STEPS);
    const key = i * (ALPHA_STEPS + 1) + level;
    let s = this.table[key];
    if (s === undefined) {
      s = rgba(this.colors[i], level / ALPHA_STEPS);
      this.table[key] = s;
    }
    return s;
  }
}

const starCache = new ColorCache(STAR_COLORS);
const ribbonCache = new ColorCache(RIBBON_COLORS);

/** 星点颜色（量化缓存，循环内零分配） */
export function starColor(index: number, alpha: number): string {
  return starCache.get(index, alpha);
}

/** 光带颜色（量化缓存） */
export function ribbonColor(index: number, alpha: number): string {
  return ribbonCache.get(index, alpha);
}

/** 两个颜色按 t 混合（用于调出「偏白」的亮头色） */
export function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const k = clamp01(t);
  return { r: a.r + (b.r - a.r) * k, g: a.g + (b.g - a.g) * k, b: a.b + (b.b - a.b) * k };
}
