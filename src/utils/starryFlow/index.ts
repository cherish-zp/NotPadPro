/**
 * 星夜流心动效引擎 —— 公共出口。
 *
 * 主线程集成（StarryFlowCanvas / StarryFlowBackdrop）只依赖这里导出的名字；
 * 内部实现细节不对外暴露。分层：
 * - math / rng / palette / quality / types：基础工具（纯函数与常量）
 * - kinematics：派生量计算（某一时刻粒子该长什么样）
 * - scene：场景构建与尺寸自适应
 * - simulate：时间推进（流星 / 闪耀 / 星尘 / 光带的运动与生灭）
 * - render：Canvas 绘制
 * - perf：帧率监测与自动降级
 * - pointer：鼠标光晕的缓动跟随
 */

// ── rng ──
export { createRng, advanceState, stateToUnit, mixSeed } from "./rng";
export type { Rng } from "./rng";

// ── math ──
export { TAU, DEG, clamp, clamp01, lerp, smoothstep, easeOutCubic, easeInCubic, fract, wrapRange, finiteOr } from "./math";

// ── palette ──
export { STAR_COLOR, STAR_COLORS, RIBBON_COLOR, RIBBON_COLORS, COSMOS_GRADIENT, hexToRgb, rgba, starColor, ribbonColor } from "./palette";
export type { RGB } from "./palette";

// ── quality ──
export {
  BASE_WIDTH,
  BASE_HEIGHT,
  QUALITY_LEVELS,
  QUALITY_SPECS,
  areaScale,
  scaleCount,
  isStaticQuality,
  lowerQuality,
  detectInitialQuality,
  effectiveDpr,
  frameIntervalCap,
  isFrameDue,
} from "./quality";
export type { QualitySpec } from "./quality";

// ── scene / simulate ──
export { DEFAULT_SEED, GALAXY_ANGLE_DEG, STAR_WRAP_MARGIN, createScene, resizeScene } from "./scene";
export {
  MAX_STEP_DT,
  MAX_METEORS,
  MAX_FLASHES,
  METEOR_INTERVAL,
  METEOR_ANGLE_DEG,
  stepScene,
  settleScene,
} from "./simulate";
export {
  GALAXY_BREATH_PERIOD,
  DUST_PUSH_RADIUS,
  DUST_PUSH_DISTANCE,
  ribbonNodesAt,
  ribbonWavePos,
  meteorEnvelope,
  flashEnvelope,
  galaxyBrightness,
} from "./kinematics";

// ── render ──
export { renderScene, releaseRenderResources } from "./render";

// ── perf ──
export { DEFAULT_SLOW_FACTOR, DEFAULT_WINDOW_SIZE, DEFAULT_DEGRADE_RATIO, createPerfMonitor, isSlowFrame } from "./perf";
export type { PerfMonitor, PerfMonitorOptions } from "./perf";

// ── pointer ──
export { POINTER_IDLE_MS, POINTER_FADE_SECONDS, createPointerTracker, pointerMoved, pointerLeft, stepPointer } from "./pointer";
export type { PointerTracker } from "./pointer";

// ── types ──
export type {
  QualityLevel,
  Star,
  GalaxyBand,
  GalaxyStar,
  Dust,
  Meteor,
  Flash,
  RibbonNode,
  RibbonPoint,
  Ribbon,
  PointerState,
  ScenePools,
  StarScene,
  SceneOptions,
  SimInput,
  StarEvent,
} from "./types";
