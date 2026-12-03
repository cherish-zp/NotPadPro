/**
 * 圣手捕影流光皮肤 — 9 套规格数据。
 *
 * 逐字翻译自圣手捕影（Swift）Sources/Modules/SkinBackdropPlan.swift
 * 的 SkinThemeID.backdropSpec（L215–518），参数一模一样；
 * 参数锁定测试见 skinPlans.test.ts（对应捕影侧 SkinBackdropPlanTests.swift）。
 *
 * 翻译约定：
 * - Swift NSColor(srgbRed:green:blue:alpha:) → "rgba(r,g,b,a)"（分量 ×255 四舍五入）
 * - conic 环颜色 alpha 恒为 1，按 Swift 源注释的 hex 逐字抄，末位为闭环色
 * - Swift 缺省参数按 types.ts 接口注释的默认值省略（midLocation 0.33、
 *   orbitDirection 1、fromScale 1、squash 1、rotationAmplitude 0、
 *   flightStart 0.42 / flightEnd 0.7 等）；center 为必填字段，
 *   Swift 缺省 (0.5,0.5) 时显式写出
 * - vignette 在 TS 契约中为 5 段透明度（色恒 rgba(8,7,22,α)）
 */
import type {
  SkinBackdropSpec,
  SkinThemeID,
} from "./types";

/** 9 套皮肤规格（key 集合 === SKIN_THEME_IDS，顺序与 Swift switch 一致） */
export const SKIN_SPECS: Record<SkinThemeID, SkinBackdropSpec> = {
  calm: {
    // 静谧：近黑底 + 左侧品红辉光 + 右上微紫蓝（Swift L215–233）
    baseColors: ["rgba(5,5,7,1)", "rgba(10,8,18,1)"],
    blobs: [
      {
        innerColor: "rgba(199,26,140,0.55)",
        center: [0.16, 0.74],
        orbitRadius: [0.07, 0.05],
        orbitPeriod: 22,
        orbitPhase: 0.4,
        radius: 0.52,
        toScale: 1.1,
        period: 16,
        phase: 2,
        opacityRange: [0.75, 1],
        rotationAmplitude: 0.14,
      },
      {
        innerColor: "rgba(89,64,230,0.3)",
        center: [0.72, 0.64],
        orbitRadius: [0.06, 0.06],
        orbitPeriod: 26,
        orbitDirection: -1,
        orbitPhase: 2.2,
        radius: 0.44,
        toScale: 1.08,
        period: 19,
        phase: 6,
        opacityRange: [0.7, 1],
        rotationAmplitude: -0.1,
      },
    ],
    rings: [],
    decoration: { type: "none" },
  },

  aurora: {
    // 极光：青绿幕帘绕中心缓慢公转（Swift L235–261，默认皮肤）
    baseColors: ["rgba(2,7,5,1)", "rgba(4,16,11,1)"],
    blobs: [
      {
        innerColor: "rgba(56,219,112,0.62)",
        midColor: "rgba(26,153,107,0.3)",
        midLocation: 0.45,
        center: [0.58, 0.4],
        orbitRadius: [0.1, 0.07],
        orbitPeriod: 13,
        orbitPhase: 0.8,
        radius: 0.62,
        squash: 0.62,
        toScale: 1.1,
        period: 11,
        phase: 3,
        opacityRange: [0.5, 0.85],
        rotationAmplitude: 0.12,
      },
      {
        innerColor: "rgba(36,189,148,0.5)",
        center: [0.24, 0.24],
        orbitRadius: [0.08, 0.06],
        orbitPeriod: 16,
        orbitDirection: -1,
        orbitPhase: 2.6,
        radius: 0.5,
        squash: 0.7,
        toScale: 1.12,
        period: 14,
        phase: 7.5,
        opacityRange: [0.4, 0.7],
        rotationAmplitude: -0.1,
      },
      {
        innerColor: "rgba(92,235,140,0.3)",
        center: [0.84, 0.66],
        orbitRadius: [0.06, 0.09],
        orbitPeriod: 11,
        orbitPhase: 4.4,
        radius: 0.34,
        toScale: 1.15,
        period: 9,
        phase: 1.2,
        opacityRange: [0.28, 0.55],
      },
    ],
    rings: [],
    decoration: { type: "none" },
  },

  prismaticFlow: {
    // 幻彩流光：三团流光绕中心公转（28/36/44s，第三团反向）+ screen 加色
    // + 三静态光晕 + 双 conic 彩环 + 稀疏流星 + 调色板轮换 + field 渐隐 + 上下暗角（Swift L263–378）
    baseColors: ["rgba(8,7,22,1)", "rgba(11,15,34,1)"],
    blobs: [
      // 官方静态光晕（halo，不公转只呼吸）
      {
        innerColor: "rgba(120,104,230,0.22)",
        center: [0.5, 1.0],
        radius: 0.6,
        toScale: 1.08,
        period: 19,
        phase: 5,
        opacityRange: [0.8, 1],
      },
      {
        innerColor: "rgba(110,82,190,0.16)",
        center: [0.18, 0.22],
        radius: 0.5,
        toScale: 1.06,
        period: 21,
        phase: 9,
        opacityRange: [0.75, 1],
      },
      {
        innerColor: "rgba(70,110,210,0.16)",
        center: [0.82, 0.3],
        radius: 0.48,
        toScale: 1.06,
        period: 23,
        phase: 14,
        opacityRange: [0.75, 1],
      },
      // 官方三团流光（绕画布中心公转，center 缺省 (0.5,0.5)）
      {
        innerColor: "rgba(139,119,225,0.42)",
        center: [0.5, 0.5],
        orbitRadius: [0.3, 0.14],
        orbitPeriod: 28,
        orbitPhase: 0.26,
        radius: 0.6,
        squash: 1.75,
        toScale: 1.06,
        period: 13,
        phase: 3,
        opacityRange: [0.42, 0.42],
        inField: true,
        blendScreen: true,
        isFlow: true,
      },
      {
        innerColor: "rgba(96,151,228,0.4)",
        center: [0.5, 0.5],
        orbitRadius: [0.26, 0.12],
        orbitPeriod: 36,
        orbitPhase: 1.3,
        radius: 0.54,
        squash: 1.7,
        toScale: 1.05,
        period: 16,
        phase: 8,
        opacityRange: [0.4, 0.4],
        inField: true,
        blendScreen: true,
        isFlow: true,
      },
      {
        innerColor: "rgba(236,150,255,0.2)",
        center: [0.5, 0.5],
        orbitRadius: [0.28, 0.1],
        orbitPeriod: 44,
        orbitDirection: -1,
        orbitPhase: 3.6,
        radius: 0.66,
        toScale: 1.08,
        period: 20,
        phase: 12,
        opacityRange: [0.2, 0.2],
        inField: true,
        blendScreen: true,
        isFlow: true,
      },
    ],
    rings: [
      // spectrum 环（官方 colorflow-spectrum 1:1，16s alternate）
      {
        conicColors: [
          "#10e2ff",
          "#1759ff",
          "#7938ff",
          "#ff0eb7",
          "#ff3c69",
          "#ff9b2f",
          "#ffd780",
          "#10e2ff", // 闭环
        ],
        startAngleDegrees: 32,
        innerRadius: 0.16,
        outerRadius: 0.56,
        alpha: 0.96,
        maskStops: [0.15, 0.35, 0.52, 0.71],
        rotationDegrees: [-22, 12, 46],
        scaleX: [1.06, 0.95, 1.08],
        scaleY: [0.88, 1.03, 0.86],
        translations: [
          [0, 0],
          [-0.02, 0.03],
          [0.01, -0.02],
        ],
        period: 16,
      },
      // ribbon 环（官方 colorflow-ribbon 1:1，screen 加色，12s alternate）
      {
        conicColors: [
          "#0acfff",
          "#3458ff",
          "#a82fff",
          "#ff42ce",
          "#ff6d33",
          "#ffc469",
          "#0acfff", // 闭环
        ],
        startAngleDegrees: 194,
        innerRadius: 0.46,
        outerRadius: 0.62,
        alpha: 1,
        maskStops: [0.49, 0.54, 0.59, 0.65],
        rotationDegrees: [-30, 16],
        scaleX: [1.08, 0.94],
        scaleY: [0.74, 0.92],
        translations: [
          [0, 0],
          [0.05, -0.03],
        ],
        blendScreen: true,
        period: 12,
        phase: 4,
      },
    ],
    decoration: {
      type: "meteors",
      meteors: [
        // 官方稀疏流星：29–43s 循环，仅 4% 时间可见
        { startX: 0.28, startY: 0.86, length: 0.11, angleDegrees: -28, cycle: 29, delay: 4, flightStart: 0.01, flightEnd: 0.04 },
        { startX: 0.17, startY: 0.62, length: 0.11, angleDegrees: -28, cycle: 37, delay: 15, flightStart: 0.01, flightEnd: 0.04 },
        { startX: 0.48, startY: 0.91, length: 0.11, angleDegrees: -28, cycle: 43, delay: 26, flightStart: 0.01, flightEnd: 0.04 },
      ],
    },
    rotatingPalettes: [
      // 官方三团流光色（着色器同源）
      { colors: ["rgba(139,119,225,0.42)", "rgba(96,151,228,0.4)", "rgba(236,150,255,0.2)"] },
      // 琥珀
      { colors: ["rgba(242,153,51,0.5)", "rgba(230,89,64,0.45)", "rgba(250,204,102,0.3)"] },
      // 碧礁
      { colors: ["rgba(26,191,153,0.5)", "rgba(38,153,204,0.45)", "rgba(102,230,179,0.3)"] },
      // 晚霞
      { colors: ["rgba(242,89,128,0.5)", "rgba(217,115,64,0.45)", "rgba(179,77,179,0.3)"] },
      // 深海
      { colors: ["rgba(26,89,204,0.5)", "rgba(38,140,191,0.45)", "rgba(77,102,242,0.3)"] },
      // 花绽
      { colors: ["rgba(230,102,191,0.5)", "rgba(242,140,140,0.45)", "rgba(191,102,230,0.3)"] },
    ],
    fieldMask: { inner: 0.4, fade: 0.32 },
    vignette: [0.55, 0.42, 0.15, 0, 0.6],
  },

  gradient: {
    // 渐变：暖色光团反向公转 + 柔光呼吸（Swift L380–398）
    baseColors: ["rgba(41,13,20,1)", "rgba(71,28,28,1)"],
    blobs: [
      {
        innerColor: "rgba(255,133,40,0.5)",
        midColor: "rgba(255,36,126,0.4)",
        center: [0.72, 0.66],
        orbitRadius: [0.1, 0.07],
        orbitPeriod: 18,
        orbitPhase: 1.1,
        radius: 0.5,
        toScale: 0.88,
        period: 16,
        phase: 4,
        opacityRange: [0.4, 0.6],
      },
      {
        innerColor: "rgba(242,184,140,0.35)",
        center: [0.25, 0.35],
        orbitRadius: [0.09, 0.08],
        orbitPeriod: 24,
        orbitDirection: -1,
        orbitPhase: 3.0,
        radius: 0.45,
        toScale: 1.1,
        period: 20,
        phase: 9,
        opacityRange: [0.35, 0.55],
      },
    ],
    rings: [],
    decoration: { type: "none" },
  },

  ribbon: {
    // 丝带：官方 colorflow-ribbon 形变语言 + 光团公转（唯一亮色底，Swift L400–419）
    baseColors: ["rgba(230,102,173,1)", "rgba(184,82,217,1)"],
    blobs: [
      {
        innerColor: "rgba(255,217,235,0.6)",
        center: [0.35, 0.62],
        orbitRadius: [0.09, 0.05],
        orbitPeriod: 15,
        orbitPhase: 0.9,
        radius: 0.58,
        squash: 0.55,
        toScale: 0.95,
        period: 15,
        phase: 3,
        opacityRange: [0.5, 0.7],
        rotationAmplitude: 0.4,
      },
      {
        innerColor: "rgba(250,140,199,0.55)",
        center: [0.68, 0.32],
        orbitRadius: [0.07, 0.06],
        orbitPeriod: 18,
        orbitDirection: -1,
        orbitPhase: 2.8,
        radius: 0.52,
        squash: 0.6,
        toScale: 0.92,
        period: 18,
        phase: 8,
        opacityRange: [0.45, 0.65],
        rotationAmplitude: -0.3,
      },
    ],
    rings: [],
    decoration: { type: "none" },
  },

  wave: {
    // 波浪：青色光团上下主导公转（纵向轨道大、横向小 = 起伏感），错相（Swift L421–444）
    baseColors: ["rgba(5,41,59,1)", "rgba(8,71,94,1)"],
    blobs: [
      {
        innerColor: "rgba(26,216,255,0.55)",
        midColor: "rgba(39,98,255,0.4)",
        center: [0.25, 0.5],
        orbitRadius: [0.04, 0.12],
        orbitPeriod: 9,
        orbitPhase: 0.3,
        radius: 0.42,
        toScale: 1.17,
        period: 10,
        phase: 1,
        opacityRange: [0.45, 0.7],
      },
      {
        innerColor: "rgba(38,179,230,0.5)",
        center: [0.55, 0.4],
        orbitRadius: [0.05, 0.1],
        orbitPeriod: 12,
        orbitDirection: -1,
        orbitPhase: 2.1,
        radius: 0.4,
        toScale: 1.1,
        period: 13,
        phase: 5,
        opacityRange: [0.4, 0.65],
      },
      {
        innerColor: "rgba(77,230,217,0.45)",
        center: [0.82, 0.5],
        orbitRadius: [0.04, 0.09],
        orbitPeriod: 14,
        orbitPhase: 4.2,
        radius: 0.36,
        toScale: 1.12,
        period: 12,
        phase: 8,
        opacityRange: [0.35, 0.6],
      },
    ],
    rings: [],
    decoration: { type: "none" },
  },

  grid: {
    // 网格：深紫底 + 光晕公转漂移 + 网格装饰（Swift L446–466）
    baseColors: ["rgba(8,7,22,1)", "rgba(23,16,51,1)"],
    blobs: [
      {
        innerColor: "rgba(56,33,97,0.5)",
        center: [0.2, 0.3],
        orbitRadius: [0.08, 0.06],
        orbitPeriod: 16,
        orbitPhase: 1.6,
        radius: 0.5,
        toScale: 1.08,
        period: 14,
        phase: 2,
        opacityRange: [0.5, 0.85],
      },
      {
        innerColor: "rgba(89,61,204,0.3)",
        center: [0.75, 0.65],
        orbitRadius: [0.06, 0.06],
        orbitPeriod: 20,
        orbitDirection: -1,
        orbitPhase: 3.9,
        radius: 0.42,
        toScale: 1.1,
        period: 17,
        phase: 7,
        opacityRange: [0.4, 0.7],
      },
    ],
    rings: [],
    decoration: { type: "grid", lineColor: "rgba(140,107,255,0.3)", spacing: 0.07 },
  },

  stardust: {
    // 星尘：靛紫光晕公转 + 闪烁星尘（紫晕辉光，Swift L468–491）
    baseColors: ["rgba(8,7,22,1)", "rgba(56,33,97,1)"],
    blobs: [
      {
        innerColor: "rgba(107,84,230,0.45)",
        center: [0.3, 0.55],
        orbitRadius: [0.08, 0.05],
        orbitPeriod: 16,
        orbitPhase: 2.0,
        radius: 0.45,
        toScale: 1.1,
        period: 14,
        phase: 3,
        opacityRange: [0.35, 0.55],
      },
      {
        innerColor: "rgba(140,102,242,0.4)",
        center: [0.74, 0.3],
        orbitRadius: [0.06, 0.06],
        orbitPeriod: 19,
        orbitDirection: -1,
        orbitPhase: 4.1,
        radius: 0.38,
        toScale: 1.12,
        period: 17,
        phase: 9,
        opacityRange: [0.3, 0.5],
      },
    ],
    rings: [],
    decoration: {
      type: "stars",
      field: {
        count: 20,
        color: "rgba(245,242,255,0.9)",
        glowColor: "rgba(168,148,255,0.35)",
        durationRange: [8, 11.5],
        drift: [0.02, 0.03],
      },
    },
  },

  meteor: {
    // 流星：官方 hero-meteor-flight 1:1——6 条错峰划过（负相位）+ 微光公转（Swift L493–518）
    baseColors: ["rgba(5,6,10,1)", "rgba(11,13,23,1)"],
    blobs: [
      {
        innerColor: "rgba(77,92,166,0.2)",
        center: [0.6, 0.6],
        orbitRadius: [0.07, 0.05],
        orbitPeriod: 20,
        orbitPhase: 2.4,
        radius: 0.5,
        toScale: 1.1,
        period: 18,
        phase: 5,
        opacityRange: [0.5, 0.8],
      },
    ],
    rings: [],
    decoration: {
      type: "meteors",
      meteors: [
        // flightStart/flightEnd 走缺省（0.42/0.7，与 Swift 一致）
        { startX: 0.82, startY: 0.86, length: 0.12, angleDegrees: -22, cycle: 8.7, delay: 4.2 },
        { startX: 0.94, startY: 0.62, length: 0.1, angleDegrees: -22, cycle: 10.9, delay: 2.4 },
        { startX: 0.54, startY: 0.9, length: 0.13, angleDegrees: -22, cycle: 13.1, delay: 9.2 },
        { startX: 0.72, startY: 0.32, length: 0.1, angleDegrees: -22, cycle: 9.7, delay: 6.8 },
        { startX: 0.4, startY: 0.74, length: 0.11, angleDegrees: -22, cycle: 14.3, delay: 4.1 },
        { startX: 0.92, startY: 0.42, length: 0.1, angleDegrees: -22, cycle: 11.9, delay: 8.6 },
      ],
    },
  },
};
