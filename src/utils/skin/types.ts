/**
 * 圣手捕影流光皮肤 — 跨端共享规格（TypeScript 版）。
 *
 * 逐字翻译自圣手捕影（Swift 原生应用）Sources/Modules/SkinBackdropPlan.swift
 * 的 SkinBackdropSpec 体系，参数一模一样（参数锁定测试见 skinPlans.test.ts，
 * 对应捕影侧 SkinBackdropPlanTests.swift）。圣手系列背景统一的数据源。
 *
 * 坐标约定（与 Swift/CG 一致，渲染层负责换算）：
 * - center / orbit 的 y 向上（y=0 底、y=1 顶）；CSS top = (1−y)×100%
 * - 半径、轨道相对面板 max(宽,高)；间距相对 min(宽,高)
 * - conic 起始角为 CG 语义（0°=数学 +x 轴、逆时针、y 向上）
 *   → CSS conic 角 = (90° − startAngle) mod 360°
 * - 动画：呼吸/摇摆/透明度 = ease-in-out + alternate 无限循环，
 *   delay = −phase（负相位，动画已在途中）；公转 = linear 无限循环
 */

/** 捕影 9 皮肤 ID（rawValue 与 Swift 一致） */
export type SkinThemeID =
  | "calm"
  | "aurora"
  | "prismaticFlow"
  | "gradient"
  | "ribbon"
  | "wave"
  | "grid"
  | "stardust"
  | "meteor";

/** 皮肤中文名（与捕影设置界面一致） */
export const SKIN_LABELS: Record<SkinThemeID, string> = {
  calm: "静谧",
  aurora: "极光",
  prismaticFlow: "幻彩流光",
  gradient: "渐变",
  ribbon: "丝带",
  wave: "波浪",
  grid: "网格",
  stardust: "星尘",
  meteor: "流星",
};

export const SKIN_THEME_IDS: readonly SkinThemeID[] = [
  "calm",
  "aurora",
  "prismaticFlow",
  "gradient",
  "ribbon",
  "wave",
  "grid",
  "stardust",
  "meteor",
];

/** 径向光斑（呼吸缩放 + 可选公转 + 可选摇摆） */
export interface SkinBlob {
  /** 光斑中心色（径向渐变 0 点） */
  innerColor: string;
  /** 可选中间色 */
  midColor?: string;
  /** 中间色位置，默认 0.33 */
  midLocation?: number;
  /** 轨道中心 [x, y]，y 向上，相对 0…1 */
  center: [number, number];
  /** 公转轨道半径 [x, y]（相对面板宽/高）；缺省或 [0,0] = 静驻 */
  orbitRadius?: [number, number];
  /** 公转整圈秒数；缺省 = 不公转 */
  orbitPeriod?: number;
  /** 公转方向，默认 1；−1 反向 */
  orbitDirection?: 1 | -1;
  /** 公转初始角（弧度）→ 渲染为负 animation-delay */
  orbitPhase?: number;
  /** 半径相对 max(宽,高) */
  radius: number;
  /** 纵向压扁/拉长比，默认 1 */
  squash?: number;
  /** 呼吸起始缩放，默认 1 */
  fromScale?: number;
  /** 呼吸峰值缩放，默认 1.08 */
  toScale?: number;
  /** 呼吸单程秒数 */
  period?: number;
  /** 呼吸起始相位（秒），>0 表示动画已在途中 */
  phase?: number;
  /** 透明度区间 [低, 高]，默认 [0.55, 0.9]；上下相等 = 恒定 */
  opacityRange?: [number, number];
  /** 摇摆振幅（弧度），默认 0 = 不转 */
  rotationAmplitude?: number;
  /** 归入 field 渐隐遮罩容器（边缘消融） */
  inField?: boolean;
  /** screen 加色混合（mix-blend-mode: screen） */
  blendScreen?: boolean;
  /** 官方「流光团」标记（调色板轮换的目标组） */
  isFlow?: boolean;
}

/** conic 彩环（整环 morph 动画：ease-in-out alternate 往返） */
export interface SkinRing {
  /** conic 渐变颜色，首尾相接（末位为闭环色）；均匀分布 */
  conicColors: string[];
  /** CG 语义起始角（度） */
  startAngleDegrees: number;
  /** 环内半径相对 max(宽,高) */
  innerRadius: number;
  /** 环外半径相对 max(宽,高) */
  outerRadius: number;
  /** 容器整体透明度 */
  alpha: number;
  /** 径向遮罩四段 [透明起, 黑, 黑, 透明止]，相对容器半径 */
  maskStops: [number, number, number, number];
  /** morph 关键帧（等长， alternate） */
  rotationDegrees: number[];
  scaleX: number[];
  scaleY: number[];
  translations: [number, number][];
  /** screen 加色混合 */
  blendScreen?: boolean;
  /** 往返单程秒数 */
  period: number;
  /** 起始相位（秒） */
  phase?: number;
}

/** 流星 */
export interface SkinMeteor {
  /** 起点 [x, y]，y 向上 */
  startX: number;
  startY: number;
  /** 长度相对面板宽 */
  length: number;
  /** 倾角（度，官方 −22°/−28°） */
  angleDegrees: number;
  /** 整循环秒数（含隐没期） */
  cycle: number;
  /** 负相位秒 */
  delay: number;
  /** 飞行窗口起点（占循环比例），默认 0.42 */
  flightStart?: number;
  /** 飞行窗口终点，默认 0.7 */
  flightEnd?: number;
}

/** 星尘字段（黄金比例确定性布点，渲染层实现） */
export interface SkinStarField {
  count: number;
  color: string;
  /** 星点辉光色（box-shadow） */
  glowColor: string;
  /** 单星闪烁周期区间 [低, 高] 秒 */
  durationRange: [number, number];
  /** 漂移幅度 [x, y] 相对面板 */
  drift: [number, number];
}

export type SkinDecoration =
  | { type: "none" }
  | { type: "grid"; lineColor: string; spacing: number }
  | { type: "stars"; field: SkinStarField }
  | { type: "meteors"; meteors: SkinMeteor[] };

/** 调色板（幻彩流光的流光团轮换，每套 = 3 个流光团颜色） */
export interface SkinPalette {
  colors: [string, string, string];
}

/** 一套流光背景的完整规格 */
export interface SkinBackdropSpec {
  /** 底渐变两色（左下 → 右上） */
  baseColors: [string, string];
  blobs: SkinBlob[];
  rings?: SkinRing[];
  decoration?: SkinDecoration;
  /** 幻彩流光的调色板轮换（每 8s 轮换、1.2s 交叉淡化，渲染层实现） */
  rotatingPalettes?: SkinPalette[];
  /** field 渐隐遮罩：黑区起点 / 渐隐带宽（相对 max 边） */
  fieldMask?: { inner: number; fade: number };
  /** 上下暗角：自上而下 5 段透明度（色恒 rgba(8,7,22,α)） */
  vignette?: number[];
}
