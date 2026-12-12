/**
 * 星夜流心动效引擎 —— 场景构建与尺寸自适应。
 *
 * 场景（StarScene）是纯数据：同 seed 同尺寸两次构建逐字段相等（确定性），
 * 因此降级重建时粒子不会重排，测试也能稳定断言。
 *
 * 各子系统（星空三层 / 星河 / 星尘 / 光带 / 运行时事件）各用一条独立的随机流，
 * 所以某个子系统的粒子数量变化（质量档位不同）不会打乱其它子系统的序列——
 * 低档位的粒子恰好是高档位的前缀。
 */

import { createRng, mixSeed, type Rng } from "./rng";
import { DEG, TAU, clamp, finiteOr, fract } from "./math";
import { BASE_HEIGHT, BASE_WIDTH, QUALITY_SPECS, areaScale, scaleCount } from "./quality";
import { RIBBON_COLOR, STAR_COLOR } from "./palette";
import {
  deriveDustAlpha,
  deriveFlash,
  deriveGalaxy,
  deriveMeteor,
  deriveStar,
  ribbonPixelPoints,
  ribbonWavePos,
} from "./kinematics";
import type {
  Dust,
  GalaxyBand,
  GalaxyStar,
  QualityLevel,
  Ribbon,
  RibbonNode,
  SceneOptions,
  Star,
  StarScene,
} from "./types";

// ───────────────────────────── 常量 ─────────────────────────────

/** 默认种子：固定一片星空，品牌观感一致 */
export const DEFAULT_SEED = 0x5f3a9c21;
/** 星河带倾角（度）：约 −14°，从左下到右上 */
export const GALAXY_ANGLE_DEG = -14;
/** 星星的回绕余量（px）：飘出画面这么多之后才从另一侧回来 */
export const STAR_WRAP_MARGIN = 80;

/** 各子系统的随机流盐值 */
const SALT = { far: 11, mid: 23, near: 37, galaxy: 53, dust: 71, runtime: 89, ribbon: 113 } as const;

const MEAN_AREA = BASE_WIDTH * BASE_HEIGHT;

// ───────────────────────────── 几何 ─────────────────────────────

/** 尺寸缩放：粒子尺寸 / 光带宽度随窗口面积缓慢变化 */
function sizeScale(width: number, height: number): number {
  const ratio = (width * height) / MEAN_AREA;
  if (!Number.isFinite(ratio) || ratio <= 0) return 1;
  return clamp(Math.sqrt(ratio), 0.6, 1.8);
}

/** 星河亮度波传播速率（px/s，基准面积） */
const GALAXY_WAVE_SPEED_BASE = 120;

/** 星河带几何：原点在画布中心，轴向指向右上（屏幕 y 向下，所以 dirY 为负） */
export function buildGalaxyBand(width: number, height: number): GalaxyBand {
  const angle = GALAXY_ANGLE_DEG * DEG;
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const normalX = -dirY;
  const normalY = dirX;
  // 屏幕四角在轴上的最大投影 → 可见半长；回绕点落在投影外 20%，保证在画面之外
  const projection = (width / 2) * Math.abs(dirX) + (height / 2) * Math.abs(dirY);
  const halfLength = projection * 1.2;
  const spread = Math.min(width, height) * 0.12;
  const speed = GALAXY_WAVE_SPEED_BASE * clamp(Math.sqrt(areaScale(width, height)), 0.7, 1.3);
  return {
    angle,
    angleDeg: GALAXY_ANGLE_DEG,
    cx: width / 2,
    cy: height / 2,
    dirX,
    dirY,
    normalX,
    normalY,
    projection,
    margin: halfLength - projection,
    halfLength,
    spread,
    // 亮度波从左下扫到右上所需时间
    wavePeriod: (halfLength * 2) / speed,
    waveLength: halfLength * 1.1,
    wavePhase: 0,
  };
}

// ───────────────────────────── 星空 ─────────────────────────────

interface LayerSpec {
  speed: [number, number];
  size: [number, number];
  brightness: [number, number];
}

/** 三层景深：远层小而暗、漂移最慢；近层大而亮、漂移最快（视差 → 空间纵深） */
const LAYER_SPECS: readonly LayerSpec[] = [
  { speed: [0.9, 1.4], size: [0.55, 0.95], brightness: [0.3, 0.65] },
  { speed: [2.2, 3.4], size: [0.9, 1.4], brightness: [0.5, 0.9] },
  { speed: [4.4, 6.4], size: [1.4, 2.2], brightness: [0.75, 1.0] },
];

/** 星点取色：以白色、冰蓝、淡蓝为主，淡紫与暖白点缀（累计概率表） */
const STAR_COLOR_CDF = [0.42, 0.62, 0.78, 0.92, 1];
/** 星河星点更偏冷色 */
const GALAXY_COLOR_CDF = [0.5, 0.75, 0.88, 0.97, 1];

function pickColor(r: number, cdf: readonly number[]): number {
  for (let i = 0; i < cdf.length; i++) {
    if (r < cdf[i]) return i;
  }
  return cdf.length - 1;
}

function makeStar(rng: Rng, layer: 0 | 1 | 2, spec: LayerSpec, width: number, height: number): Star {
  // 初始位置只落在可见区域内：回绕余量是「缓冲带」，星星漂到画面外之后才从另一侧回来
  const speed = rng.range(spec.speed[0], spec.speed[1]) * clamp(Math.sqrt(areaScale(width, height)), 0.85, 1.3);
  // 整体沿星河轴（右上）缓慢漂移，带 ±5° 的角度抖动
  const heading = GALAXY_ANGLE_DEG * DEG + (rng.next() - 0.5) * 10 * DEG;
  const s: Star = {
    x: rng.range(0, width),
    y: rng.range(0, height),
    layer,
    vx: Math.cos(heading) * speed,
    vy: Math.sin(heading) * speed,
    size: rng.range(spec.size[0], spec.size[1]),
    brightness: rng.range(spec.brightness[0], spec.brightness[1]),
    color: pickColor(rng.next(), STAR_COLOR_CDF),
    twinklePhase: rng.next() * TAU,
    twinkleFreq: TAU / rng.range(2, 6),
    breathPhase: rng.next() * TAU,
    breathFreq: TAU / rng.range(6, 14),
    alpha: 0,
    scale: 1,
  };
  deriveStar(s, 0);
  return s;
}

// ───────────────────────────── 星河 ─────────────────────────────

function makeGalaxyStar(rng: Rng, band: GalaxyBand): GalaxyStar {
  const brightness = 0.1 + 0.7 * Math.pow(rng.next(), 1.6);
  const g: GalaxyStar = {
    s: rng.range(-band.halfLength, band.halfLength),
    n: clamp(rng.gaussian(), -4.5, 4.5) * band.spread,
    speed: rng.range(3, 9),
    size: rng.range(0.6, 1.6),
    brightness,
    color: pickColor(rng.next(), GALAXY_COLOR_CDF),
    // 较亮的星才带短尾迹，暗星没有
    trail: brightness > 0.6 ? rng.range(6, 18) : 0,
    twinklePhase: rng.next() * TAU,
    twinkleFreq: TAU / rng.range(2.5, 7),
    x: 0,
    y: 0,
    alpha: 0,
    scale: 1,
    boost: 0,
  };
  deriveGalaxy(g, band, 0);
  return g;
}

// ───────────────────────────── 星尘 ─────────────────────────────

function makeDust(rng: Rng, width: number, height: number): Dust {
  const heading = rng.next() * TAU;
  const speed = rng.range(0.8, 3);
  const d: Dust = {
    x: rng.range(0, width),
    y: rng.range(0, height),
    vx: Math.cos(heading) * speed,
    vy: Math.sin(heading) * speed,
    swayAmpX: rng.range(3, 9),
    swayAmpY: rng.range(3, 9),
    // 摆动周期 10–30 秒
    swayFreqX: TAU / rng.range(10, 30),
    swayFreqY: TAU / rng.range(10, 30),
    swayPhaseX: rng.next() * TAU,
    swayPhaseY: rng.next() * TAU,
    size: rng.range(0.7, 1.4),
    brightness: rng.range(0.12, 0.4),
    color: pickColor(rng.next(), STAR_COLOR_CDF),
    twinklePhase: rng.next() * TAU,
    twinkleFreq: TAU / rng.range(2, 6),
    sx: 0,
    sy: 0,
    ox: 0,
    oy: 0,
    ovx: 0,
    ovy: 0,
    px: 0,
    py: 0,
    alpha: 0,
  };
  deriveDustAlpha(d, 0);
  d.px = d.x;
  d.py = d.y;
  return d;
}

// ───────────────────────────── 极光流心光带 ─────────────────────────────

interface RibbonLayout {
  /** 变形周期（秒，12–25） */
  period: number;
  /** 亮头传播周期（秒，8–18） */
  wavePeriod: number;
  /** 亮头传播方向：1 = 左下→右上，-1 = 反向 */
  waveDir: 1 | -1;
  /** 光带自身的轴向角（度）：2.0 交错银河——不再全部平行于星河轴 */
  angleDeg: number;
  /** 基准高度（v 的正向 = 法线方向，屏幕上偏右下；负值偏上） */
  vBase: number;
  /** 沿带的 S 形弯曲幅度 */
  curve: number;
  baseSigma: number;
  alpha: number;
  colors: [number, number, number];
}

/**
 * 5 条极光丝带的构图（星夜流心 2.0）：
 * 角度从 −33° 到 +9° 交错（亮头有顺流有逆流）、宽度从细丝 15 到宽幕 62、
 * 变形周期 / 亮头周期 / 亮头方向各自独立——像几条不同流向的银河在夜空里交织。
 */
const RIBBON_LAYOUTS: readonly RibbonLayout[] = [
  { period: 16, wavePeriod: 9.5, waveDir: -1, angleDeg: -33, vBase: -0.5, curve: 0.09, baseSigma: 18, alpha: 0.8, colors: [RIBBON_COLOR.ICE, RIBBON_COLOR.BLUE, RIBBON_COLOR.VIOLET] },
  { period: 22, wavePeriod: 14.5, waveDir: 1, angleDeg: -21, vBase: 0.38, curve: -0.07, baseSigma: 30, alpha: 0.7, colors: [RIBBON_COLOR.BLUE, RIBBON_COLOR.CYAN, RIBBON_COLOR.VIOLET] },
  { period: 14, wavePeriod: 8.6, waveDir: 1, angleDeg: -14, vBase: -0.08, curve: 0.11, baseSigma: 62, alpha: 0.4, colors: [RIBBON_COLOR.VIOLET, RIBBON_COLOR.BLUE, RIBBON_COLOR.LILAC] },
  { period: 18.5, wavePeriod: 12.5, waveDir: -1, angleDeg: -5, vBase: 0.6, curve: -0.06, baseSigma: 24, alpha: 0.72, colors: [RIBBON_COLOR.CYAN, RIBBON_COLOR.ICE, RIBBON_COLOR.VIOLET] },
  { period: 20, wavePeriod: 16, waveDir: 1, angleDeg: 9, vBase: -0.72, curve: 0.05, baseSigma: 15, alpha: 0.8, colors: [RIBBON_COLOR.ICE, RIBBON_COLOR.VIOLET, RIBBON_COLOR.BLUE] },
];

/** 控制点沿轴的基准位置：两端伸出画面之外，光带贯穿全窗 */
const NODE_U = [-1.25, -0.62, 0, 0.62, 1.25];
/** 控制点的 S 形：让光带天生就是一条柔和的曲线 */
const NODE_CURVE = [1, -0.6, 0.4, -0.8, 1];

function makeRibbonNodes(rng: Rng, layout: RibbonLayout, period: number, filament: boolean): RibbonNode[] {
  const nodes: RibbonNode[] = [];
  for (let k = 0; k < NODE_U.length; k++) {
    const orderU = 1 + rng.int(0, 3);
    const orderV = 1 + rng.int(0, 3);
    const ampU = (0.03 + rng.next() * 0.05) * (filament ? 0.7 : 1);
    const ampV = (0.05 + rng.next() * 0.07) * (filament ? 0.6 : 1);
    nodes.push({
      u: NODE_U[k] + (rng.next() - 0.5) * 0.08,
      v: layout.vBase + layout.curve * NODE_CURVE[k] + (filament ? 0.012 : 0),
      ampU,
      ampV,
      // 角频率取周期的整数分之一：整条光带严格以 period 为周期循环
      freqU: (TAU * orderU) / period,
      freqV: (TAU * orderV) / period,
      phaseU: rng.next() * TAU,
      phaseV: rng.next() * TAU,
    });
  }
  return nodes;
}

/** 光带在某个画布尺寸下的换算基数（随 resize 更新） */
function frameRibbon(r: Ribbon, width: number, height: number): void {
  const cos = Math.cos(r.angle);
  const sin = Math.sin(r.angle);
  r.cx = width / 2;
  r.cy = height / 2;
  // u 的单位：屏幕在光带轴向上的可见投影半长；v 的单位：垂直于轴的半跨
  r.proj = (width / 2) * Math.abs(cos) + (height / 2) * Math.abs(sin);
  r.cross = (width / 2) * Math.abs(sin) + (height / 2) * Math.abs(cos);
}

function makeRibbon(index: number, rng: Rng, layout: RibbonLayout, width: number, height: number): Ribbon {
  const nodes = makeRibbonNodes(rng, layout, layout.period, false);
  const filament = makeRibbonNodes(rng, layout, layout.period, true);
  const r: Ribbon = {
    index,
    period: layout.period,
    wavePeriod: layout.wavePeriod,
    // 相位基数等距（间隔 0.211）+ 小抖动：任意两条错开至少 0.16，永不同步
    wavePhase: fract(0.13 + index * 0.211 + rng.next() * 0.05),
    waveDir: layout.waveDir,
    angle: layout.angleDeg * DEG,
    cx: 0,
    cy: 0,
    proj: 1,
    cross: 1,
    baseSigma: layout.baseSigma,
    sigma: layout.baseSigma * sizeScale(width, height),
    alpha: layout.alpha,
    colors: layout.colors,
    nodes,
    filament,
    points: new Array(nodes.length * 2).fill(0),
    filamentPoints: new Array(filament.length * 2).fill(0),
    wavePos: 0,
  };
  frameRibbon(r, width, height);
  return r;
}

// ───────────────────────────── 场景 ─────────────────────────────

/** 复用的控制点暂存数组（writeRibbonPoints 用，避免每帧分配） */
const scratchMain: { u: number; v: number }[] = [];
const scratchFilament: { u: number; v: number }[] = [];

/** 按场景时间刷新全部派生量（不推进时间） */
function refreshScene(scene: StarScene): void {
  const t = scene.time;
  const { band } = scene;
  for (const s of scene.stars) deriveStar(s, t);
  for (const g of scene.galaxy) deriveGalaxy(g, band, t);
  for (const d of scene.dust) {
    deriveDustAlpha(d, t);
    d.px = d.x + d.sx + d.ox;
    d.py = d.y + d.sy + d.oy;
  }
  for (const m of scene.meteors) deriveMeteor(m);
  for (const f of scene.flashes) deriveFlash(f, band);
  for (const r of scene.ribbons) {
    r.wavePos = ribbonWavePos(r, t);
    while (scratchMain.length < r.nodes.length) scratchMain.push({ u: 0, v: 0 });
    while (scratchFilament.length < r.filament.length) scratchFilament.push({ u: 0, v: 0 });
    ribbonPixelPoints(r, "main", t, scratchMain, r.points);
    ribbonPixelPoints(r, "filament", t, scratchFilament, r.filamentPoints);
  }
}

/** 构建一片星空 */
export function createScene(opts: SceneOptions): StarScene {
  const width = Number.isFinite(opts.width) && opts.width > 0 ? opts.width : BASE_WIDTH;
  const height = Number.isFinite(opts.height) && opts.height > 0 ? opts.height : BASE_HEIGHT;
  const seed = (finiteOr(opts.seed ?? DEFAULT_SEED, DEFAULT_SEED) >>> 0) || DEFAULT_SEED;
  const quality: QualityLevel =
    opts.quality && Object.prototype.hasOwnProperty.call(QUALITY_SPECS, opts.quality) ? opts.quality : "high";
  const spec = QUALITY_SPECS[quality];
  const band = buildGalaxyBand(width, height);

  const stars: Star[] = [];
  const layerCounts = [spec.far, spec.mid, spec.near];
  const layerSalts = [SALT.far, SALT.mid, SALT.near] as const;
  for (let layer = 0; layer < 3; layer++) {
    const rng = createRng(mixSeed(seed, layerSalts[layer]));
    const count = scaleCount(layerCounts[layer], width, height);
    for (let i = 0; i < count; i++) stars.push(makeStar(rng, layer as 0 | 1 | 2, LAYER_SPECS[layer], width, height));
  }

  const galaxyRng = createRng(mixSeed(seed, SALT.galaxy));
  const galaxy: GalaxyStar[] = [];
  const galaxyCount = scaleCount(spec.galaxy, width, height);
  for (let i = 0; i < galaxyCount; i++) galaxy.push(makeGalaxyStar(galaxyRng, band));

  const dustRng = createRng(mixSeed(seed, SALT.dust));
  const dust: Dust[] = [];
  const dustCount = scaleCount(spec.dust, width, height);
  for (let i = 0; i < dustCount; i++) dust.push(makeDust(dustRng, width, height));

  const ribbonRng = createRng(mixSeed(seed, SALT.ribbon));
  const ribbons: Ribbon[] = [];
  for (let i = 0; i < spec.ribbons; i++) {
    ribbons.push(makeRibbon(i, ribbonRng, RIBBON_LAYOUTS[i % RIBBON_LAYOUTS.length], width, height));
  }

  const scene: StarScene = {
    width,
    height,
    time: 0,
    stars,
    galaxy,
    dust,
    meteors: [],
    flashes: [],
    ribbons,
    // 首颗流星 / 首次闪耀尽快出现（打开软件第一眼就能看到），之后按常规间隔
    nextMeteorAt: 0.9 + fract(seed * 0.6180339887) * 0.9,
    nextFlashAt: 1.4 + fract(seed * 0.4142135623) * 1.2,
    seed,
    quality,
    band,
    rngState: mixSeed(seed, SALT.runtime),
    pointer: { x: 0, y: 0, strength: 0 },
    pools: { meteor: [], flash: [] },
  };
  refreshScene(scene);
  return scene;
}

/**
 * 尺寸自适应：粒子数量不变，位置按比例重映射；星河带几何按新尺寸重建。
 * 非法尺寸（0 / 负数 / NaN / Infinity）直接忽略；尺寸未变时不做任何事。
 */
export function resizeScene(scene: StarScene, width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
  if (width === scene.width && height === scene.height) return;

  const m = STAR_WRAP_MARGIN;
  // 星星在回绕范围 [−m, W+m] 内等比重映射
  const kx = (width + 2 * m) / (scene.width + 2 * m);
  const ky = (height + 2 * m) / (scene.height + 2 * m);
  for (const s of scene.stars) {
    s.x = (s.x + m) * kx - m;
    s.y = (s.y + m) * ky - m;
  }

  // 星河：沿轴坐标随带的半长缩放，垂直偏移随散布缩放
  const oldBand = scene.band;
  const band = buildGalaxyBand(width, height);
  const kS = band.halfLength / oldBand.halfLength;
  const kN = band.spread / oldBand.spread;
  for (const g of scene.galaxy) {
    g.s *= kS;
    g.n *= kN;
  }
  for (const f of scene.flashes) {
    f.s *= kS;
    f.n *= kN;
  }
  scene.band = band;

  for (const d of scene.dust) {
    d.x = clamp((d.x / scene.width) * width, 0, width);
    d.y = clamp((d.y / scene.height) * height, 0, height);
  }

  scene.width = width;
  scene.height = height;

  const k = sizeScale(width, height);
  for (const r of scene.ribbons) {
    frameRibbon(r, width, height);
    r.sigma = r.baseSigma * k;
  }

  refreshScene(scene);
}
