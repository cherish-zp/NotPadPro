/**
 * 星夜流心动效引擎 —— 渲染。
 *
 * 画布是透明底，叠在 DOM 层的宇宙渐变之上。绘制顺序（从后到前）：
 * 极光流心光带（柔体）→ 光带副丝 → 星河（含尾迹）→ 星空 → 星尘 → 流星 → 星光闪耀 → 指针光晕。
 *
 * 两个关键取舍：
 * 1. 发光一律用 `lighter` 加法混合——深色夜空上叠加光，比透明度混合更通透；
 * 2. 柔和的模糊边缘不用 `ctx.filter`（WebKit 不支持），而是把光带画在一张降采样的小画布上再放大：
 *    放大自带的插值就是天然的羽化，代价只是一次小画布的描边 + 一次贴图。
 *
 * 只读不写场景（渲染不修改任何场景数据）；颜色字符串走调色板的量化缓存，循环内基本零分配。
 */

import { DEG, TAU, clamp01, finiteOr, fract } from "./math";
import { RIBBON_COLOR, RIBBON_COLORS, STAR_COLOR, mixRgb, rgba, ribbonColor, starColor } from "./palette";
import { QUALITY_SPECS } from "./quality";
import type { Ribbon, StarScene } from "./types";

// ───────────────────────────── 常量 ─────────────────────────────

/** 流星下落方向：与水平线夹角（度），朝左下（与 simulate 的 METEOR_ANGLE_DEG 一致） */
const METEOR_ANGLE = 35;

/** 柔光缓冲的降采样率 */
const SOFT_SCALE = 0.3;
/**
 * 合成增益：光带在缓冲里按高透明度精度绘制（低透明度在 8 位缓冲里只剩十几级，会出色阶层梯），
 * 最终强度留到「贴回主画布」这一步统一压暗。柔体与亮头分开合成——亮头要比柔体亮得多。
 */
const SOFT_BODY_GAIN = 0.45;
const SOFT_PULSE_GAIN = 0.72;
/** 直接绘制（拿不到缓冲）时的等效增益 */
const DIRECT_BODY_GAIN = 0.45;
const DIRECT_PULSE_GAIN = 0.72;
/** 亮头（沿光带传播的光脉冲）覆盖的归一化区间与半宽 */
const PULSE_SPAN_MIN = -1.3;
const PULSE_SPAN_MAX = 1.3;
const PULSE_HALF_WIDTH = 0.27;
/**
 * 光带柔体的各遍描边：[线宽倍数（相对 2σ）, 透明度]。
 * 由宽到窄逐遍叠加，线宽与透明度都按渐变取值——遍数越多，横向衰减越接近高斯、越没有色阶。
 */
const RIBBON_PASSES: readonly (readonly (readonly [number, number])[])[] = [
  [[1.7, 0.26], [0.6, 0.42]],
  [[2.2, 0.1], [1.5, 0.16], [0.9, 0.25], [0.45, 0.36]],
  [[2.3, 0.075], [1.8, 0.115], [1.35, 0.165], [0.95, 0.235], [0.6, 0.32], [0.32, 0.42]],
];
/** 亮头的采样点上限 */
const MAX_PULSE_SAMPLES = 14;

// ───────────────────────────── 柔光缓冲 ─────────────────────────────

let softCanvas: HTMLCanvasElement | null = null;
let softCtx: CanvasRenderingContext2D | null = null;

/** 释放柔光缓冲（组件卸载时调用，避免常驻一张离屏画布） */
export function releaseRenderResources(): void {
  softCanvas = null;
  softCtx = null;
}

/**
 * 取柔光缓冲的上下文（已清空、已设好缩放：之后直接按 CSS 像素坐标绘制）。
 * 缓冲按需创建一次并复用，尺寸变化时原地调整——不在渲染循环里创建 DOM。
 * 没有 document（非浏览器环境）或拿不到 2D 上下文时返回 null，调用方退化为直接绘制。
 */
function acquireSoftBuffer(width: number, height: number): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  const bw = Math.max(1, Math.round(width * SOFT_SCALE));
  const bh = Math.max(1, Math.round(height * SOFT_SCALE));
  if (!softCanvas || !softCtx) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return null;
    softCanvas = canvas;
    softCtx = ctx;
  }
  if (softCanvas.width !== bw || softCanvas.height !== bh) {
    softCanvas.width = bw;
    softCanvas.height = bh;
  }
  const ctx = softCtx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, bw, bh);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 1;
  ctx.lineCap = "round";
  ctx.setTransform(bw / width, 0, 0, bh / height, 0, 0);
  return ctx;
}

// ───────────────────────────── 光带路径 ─────────────────────────────

/** 沿扁平控制点数组描一条平滑曲线（Catmull-Rom → 三次贝塞尔） */
function traceSpline(ctx: CanvasRenderingContext2D, pts: readonly number[]): void {
  const n = pts.length / 2;
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 0; i < n - 1; i++) {
    const i0 = i > 0 ? i - 1 : i;
    const i3 = i + 2 < n ? i + 2 : i + 1;
    const x1 = pts[i * 2];
    const y1 = pts[i * 2 + 1];
    const x2 = pts[i * 2 + 2];
    const y2 = pts[i * 2 + 3];
    ctx.bezierCurveTo(
      x1 + (x2 - pts[i0 * 2]) / 6,
      y1 + (y2 - pts[i0 * 2 + 1]) / 6,
      x2 - (pts[i3 * 2] - x1) / 6,
      y2 - (pts[i3 * 2 + 1] - y1) / 6,
      x2,
      y2
    );
  }
}

/** 亮头子曲线的采样缓冲（x、y 各一组，循环内复用） */
const pulseX = new Float64Array(MAX_PULSE_SAMPLES);
const pulseY = new Float64Array(MAX_PULSE_SAMPLES);

/** 在曲线上取参数 s ∈ [0, n−1] 处的坐标（第 floor(s) 段贝塞尔的局部参数 fract(s)） */
function sampleSpline(pts: readonly number[], s: number, axis: number): number {
  const n = pts.length / 2;
  const seg = Math.min(n - 2, Math.max(0, Math.floor(s)));
  const u = s - seg;
  const i0 = seg > 0 ? seg - 1 : seg;
  const i3 = seg + 2 < n ? seg + 2 : seg + 1;
  const a = 2 * seg + axis;
  const b = 2 * (seg + 1) + axis;
  const c1 = pts[a] + (pts[b] - pts[2 * i0 + axis]) / 6;
  const c2 = pts[b] - (pts[2 * i3 + axis] - pts[a]) / 6;
  const v = 1 - u;
  return v * v * v * pts[a] + 3 * v * v * u * c1 + 3 * v * u * u * c2 + u * u * u * pts[b];
}

/** 光带整体强度的缓慢呼吸（约 1.5 个变形周期） */
function ribbonBreath(r: Ribbon, t: number): number {
  return 0.85 + 0.15 * Math.sin((TAU * t) / (r.period * 1.5) + r.index);
}

/** 光带柔体：多遍由宽到窄的描边叠加，线宽相对 σ；gain 为整体强度（缓冲内为 1，强度留到合成时） */
function drawRibbonBody(
  ctx: CanvasRenderingContext2D,
  r: Ribbon,
  gain: number,
  detail: number
): void {
  const pts = r.points;
  if (pts.length < 4) return;
  const n = pts.length / 2;
  const sigma = finiteOr(r.sigma, 20);
  const grad = ctx.createLinearGradient(pts[0], pts[1], pts[n * 2 - 2], pts[n * 2 - 1]);
  grad.addColorStop(0, ribbonColor(r.colors[0], 1));
  grad.addColorStop(0.5, ribbonColor(r.colors[1], 1));
  grad.addColorStop(1, ribbonColor(r.colors[2], 1));
  const passes = RIBBON_PASSES[Math.min(RIBBON_PASSES.length - 1, Math.max(0, detail - 1))];
  ctx.strokeStyle = grad;
  for (const [widthMul, alpha] of passes) {
    ctx.globalAlpha = Math.max(0.01, clamp01(alpha * gain));
    ctx.lineWidth = Math.max(0.5, 2 * sigma * widthMul);
    ctx.beginPath();
    traceSpline(ctx, pts);
    ctx.stroke();
  }
}

/**
 * 亮头：两个相位错开的光脉冲沿光带从左下传播到右上（每 wavePeriod 秒一趟）。
 * 必须肉眼明显可见地在流动——这是「流心」的标志。每个脉冲画两遍：宽而淡的晕 + 窄而亮的芯。
 */
function drawRibbonPulses(ctx: CanvasRenderingContext2D, r: Ribbon, gain: number): void {
  const pts = r.points;
  const n = pts.length / 2;
  if (n < 2) return;
  const sigma = finiteOr(r.sigma, 20);
  const last = n - 1;
  for (let k = 0; k < 2; k++) {
    const phase = k === 0 ? r.wavePos : fract(r.wavePos + 0.5);
    const axis = PULSE_SPAN_MIN + phase * (PULSE_SPAN_MAX - PULSE_SPAN_MIN);
    // 控制点沿轴近似等距（−1.25 … 1.25），把轴向位置换算成曲线参数
    const center = (axis + 1.25) * 1.6;
    const s0 = Math.max(0, center - PULSE_HALF_WIDTH);
    const s1 = Math.min(last, center + PULSE_HALF_WIDTH);
    if (s1 - s0 < 0.04) continue;
    const count = Math.min(MAX_PULSE_SAMPLES, Math.max(2, Math.ceil((s1 - s0) * 12) + 1));
    for (let i = 0; i < count; i++) {
      const s = s0 + ((s1 - s0) * i) / (count - 1);
      pulseX[i] = sampleSpline(pts, s, 0);
      pulseY[i] = sampleSpline(pts, s, 1);
    }
    const grad = ctx.createLinearGradient(pulseX[0], pulseY[0], pulseX[count - 1], pulseY[count - 1]);
    grad.addColorStop(0, ribbonColor(RIBBON_COLOR.ICE, 0));
    grad.addColorStop(0.5, starColor(STAR_COLOR.WHITE, 0.92));
    grad.addColorStop(1, ribbonColor(RIBBON_COLOR.ICE, 0));
    ctx.strokeStyle = grad;
    const pulseSigma = Math.min(sigma, PULSE_MAX_SIGMA);
    for (const [widthMul, alpha] of PULSE_PASSES) {
      ctx.globalAlpha = Math.max(0.01, clamp01(alpha * gain));
      ctx.lineWidth = Math.max(0.6, 2 * pulseSigma * widthMul);
      ctx.beginPath();
      ctx.moveTo(pulseX[0], pulseY[0]);
      for (let i = 1; i < count; i++) ctx.lineTo(pulseX[i], pulseY[i]);
      ctx.stroke();
    }
  }
}
/**
 * 亮头的各遍描边：[线宽倍数（相对 2×亮头宽度）, 透明度]。
 * 描边天生带硬边，所以亮头和柔体一样用「由宽到窄、由淡到浓」的多遍叠加做出柔和的横向衰减
 * （单遍粗描边在宽光带上会成一根边缘生硬的矩形条）。
 */
const PULSE_PASSES: readonly (readonly [number, number])[] = [
  [2.1, 0.03],
  [1.6, 0.055],
  [1.15, 0.095],
  [0.72, 0.16],
  [0.34, 0.4],
];
/** 亮头的横向宽度上限（px）：与光带宽度解耦——很宽的淡光带上，亮头仍是一个紧凑的光团 */
const PULSE_MAX_SIGMA = 22;

/** 副丝用色：光带颜色向白色偏 45%（丝绸的高光线更亮更白），按颜色索引缓存 */
const filamentColorCache: (string | undefined)[] = [];

function filamentColor(index: number): string {
  const i = ((index % RIBBON_COLORS.length) + RIBBON_COLORS.length) % RIBBON_COLORS.length;
  let s = filamentColorCache[i];
  if (s === undefined) {
    const mixed = mixRgb(RIBBON_COLORS[i], FILAMENT_WHITE, 0.45);
    s = rgba({ r: Math.round(mixed.r), g: Math.round(mixed.g), b: Math.round(mixed.b) }, 1);
    filamentColorCache[i] = s;
  }
  return s;
}
const FILAMENT_WHITE = { r: 255, g: 255, b: 255 };

/** 光带副丝：一条更细更亮的内层丝线，直接画在主画布上保持锐利（丝绸的高光线） */
function drawRibbonFilament(ctx: CanvasRenderingContext2D, r: Ribbon, t: number): void {
  const pts = r.filamentPoints;
  if (pts.length < 4) return;
  const n = pts.length / 2;
  const breath = ribbonBreath(r, t);
  const grad = ctx.createLinearGradient(pts[0], pts[1], pts[n * 2 - 2], pts[n * 2 - 1]);
  grad.addColorStop(0, filamentColor(r.colors[0]));
  grad.addColorStop(0.5, filamentColor(r.colors[1]));
  grad.addColorStop(1, filamentColor(r.colors[2]));
  ctx.strokeStyle = grad;
  ctx.lineCap = "round";
  // 丝线周围一层极淡的晕，让它像浮在光带上
  ctx.globalAlpha = Math.max(0.01, clamp01(r.alpha * breath * 0.08));
  ctx.lineWidth = Math.max(2, finiteOr(r.sigma, 20) * 0.3);
  ctx.beginPath();
  traceSpline(ctx, pts);
  ctx.stroke();
  ctx.globalAlpha = Math.max(0.01, clamp01(r.alpha * breath * 0.42));
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  traceSpline(ctx, pts);
  ctx.stroke();
}

// ───────────────────────────── 粒子 ─────────────────────────────

function drawGalaxy(ctx: CanvasRenderingContext2D, scene: StarScene): void {
  const { band } = scene;
  for (const g of scene.galaxy) {
    if (g.alpha <= 0.01) continue;
    const x = g.x;
    const y = g.y;
    const scale = g.scale;
    // 较亮的星带短尾迹：拖在流动方向的反面
    if (g.trail > 0) {
      ctx.beginPath();
      ctx.moveTo(x - band.dirX * g.trail * scale, y - band.dirY * g.trail * scale);
      ctx.lineTo(x, y);
      ctx.lineWidth = Math.max(0.4, g.size * scale * 0.8);
      ctx.strokeStyle = starColor(g.color, g.alpha * 0.3);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.2, g.size * scale), 0, TAU);
    ctx.fillStyle = starColor(g.color, g.alpha);
    ctx.fill();
  }
}

function drawStars(ctx: CanvasRenderingContext2D, scene: StarScene): void {
  for (const s of scene.stars) {
    if (s.alpha <= 0.01) continue;
    const r = Math.max(0.2, s.size * s.scale);
    // 亮星带一圈极淡的晕（近层更明显）：隔着半透明面板也还能成像
    if (s.layer === 2 && s.brightness > 0.8) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, r * 3.2, 0, TAU);
      ctx.fillStyle = starColor(s.color, s.alpha * 0.13);
      ctx.fill();
    } else if (s.layer === 1 && s.brightness > 0.78) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, r * 2.4, 0, TAU);
      ctx.fillStyle = starColor(s.color, s.alpha * 0.08);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, TAU);
    ctx.fillStyle = starColor(s.color, s.alpha);
    ctx.fill();
  }
}

function drawDust(ctx: CanvasRenderingContext2D, scene: StarScene): void {
  for (const d of scene.dust) {
    if (d.alpha <= 0.004) continue;
    ctx.beginPath();
    ctx.arc(d.px, d.py, Math.max(0.2, d.size), 0, TAU);
    ctx.fillStyle = starColor(d.color, d.alpha);
    ctx.fill();
  }
}

function drawMeteors(ctx: CanvasRenderingContext2D, scene: StarScene): void {
  const cos = Math.cos(METEOR_ANGLE * DEG);
  const sin = Math.sin(METEOR_ANGLE * DEG);
  for (const m of scene.meteors) {
    const a = m.alpha;
    if (a <= 0.004) continue;
    // 尾迹拖在亮头的右上方（运动朝左下）
    const tailX = m.x + cos * m.length;
    const tailY = m.y - sin * m.length;
    const grad = ctx.createLinearGradient(tailX, tailY, m.x, m.y);
    grad.addColorStop(0, starColor(STAR_COLOR.WHITE, 0));
    grad.addColorStop(0.45, starColor(STAR_COLOR.ICE, a * 0.35));
    grad.addColorStop(0.82, starColor(STAR_COLOR.LIGHT_BLUE, a * 0.8));
    grad.addColorStop(1, starColor(STAR_COLOR.WHITE, a));
    ctx.lineWidth = Math.max(0.5, m.width);
    ctx.strokeStyle = grad;
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(m.x, m.y);
    ctx.stroke();
    // 亮头辉光：两圈由大到小的加法光斑
    ctx.beginPath();
    ctx.arc(m.x, m.y, Math.max(1.2, m.width * 3.6), 0, TAU);
    ctx.fillStyle = starColor(STAR_COLOR.ICE, a * 0.14);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(m.x, m.y, Math.max(0.8, m.width * 2), 0, TAU);
    ctx.fillStyle = starColor(STAR_COLOR.WHITE, a * 0.3);
    ctx.fill();
  }
}

function drawFlashes(ctx: CanvasRenderingContext2D, scene: StarScene): void {
  for (const f of scene.flashes) {
    const radius = f.size * f.scale;
    if (f.alpha <= 0.004 || radius <= 0.4) continue;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    const waist = radius * 0.07;
    ctx.beginPath();
    ctx.moveTo(radius, 0);
    ctx.quadraticCurveTo(waist, waist, 0, radius);
    ctx.quadraticCurveTo(-waist, waist, -radius, 0);
    ctx.quadraticCurveTo(-waist, -waist, 0, -radius);
    ctx.quadraticCurveTo(waist, -waist, radius, 0);
    ctx.fillStyle = starColor(STAR_COLOR.WHITE, f.alpha);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.3, 0, TAU);
    ctx.fillStyle = starColor(STAR_COLOR.ICE, f.alpha * 0.5);
    ctx.fill();
    ctx.restore();
  }
}

/** 指针处的柔和局部光晕：冰蓝 → 淡紫，随强度缩放 */
function drawPointerGlow(ctx: CanvasRenderingContext2D, scene: StarScene): void {
  const strength = scene.pointer.strength;
  if (strength <= 0.003) return;
  const x = scene.pointer.x;
  const y = scene.pointer.y;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const radius = 190 * (0.55 + 0.45 * strength);
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, starColor(STAR_COLOR.ICE, 0.26 * strength));
  grad.addColorStop(0.42, ribbonColor(RIBBON_COLOR.LILAC, 0.12 * strength));
  grad.addColorStop(1, starColor(STAR_COLOR.ICE, 0));
  ctx.fillStyle = grad;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

// ───────────────────────────── 入口 ─────────────────────────────

/**
 * 把场景画到 ctx 上。ctx 需已按设备像素比缩放（这里一律使用 CSS 像素坐标）。
 * 只读场景：不修改任何场景数据。
 */
export function renderScene(ctx: CanvasRenderingContext2D, scene: StarScene): void {
  const width = finiteOr(scene.width, 0);
  const height = finiteOr(scene.height, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, Math.max(0, width), Math.max(0, height));
  if (!(width > 0) || !(height > 0)) return;

  const t = scene.time;
  const detail = QUALITY_SPECS[scene.quality].detail;

  // ── 极光流心光带：柔体画进降采样缓冲再放大；拿不到缓冲就直接画 ──
  ctx.lineCap = "round";
  const soft = acquireSoftBuffer(width, height);
  if (soft) {
    ctx.globalCompositeOperation = "lighter";
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    for (const r of scene.ribbons) {
      // 柔体：缓冲内按高透明度精度绘制，贴回主画布时再压到最终强度（缓释 8 位色阶）
      drawRibbonBody(soft, r, 1, detail);
      ctx.globalAlpha = Math.max(0.01, clamp01(r.alpha * ribbonBreath(r, t) * SOFT_BODY_GAIN));
      ctx.drawImage(softCanvas as HTMLCanvasElement, 0, 0, width, height);
      // 亮头：单独合成，强度远高于柔体
      acquireSoftBuffer(width, height);
      drawRibbonPulses(soft, r, 1);
      ctx.globalAlpha = Math.max(0.01, clamp01(r.alpha * SOFT_PULSE_GAIN));
      ctx.drawImage(softCanvas as HTMLCanvasElement, 0, 0, width, height);
      acquireSoftBuffer(width, height);
    }
    ctx.globalAlpha = 1;
  } else {
    ctx.globalCompositeOperation = "lighter";
    for (const r of scene.ribbons) {
      drawRibbonBody(ctx, r, r.alpha * ribbonBreath(r, t) * DIRECT_BODY_GAIN, detail);
      drawRibbonPulses(ctx, r, r.alpha * DIRECT_PULSE_GAIN);
    }
  }

  // ── 加法发光层 ──
  ctx.globalCompositeOperation = "lighter";
  for (const r of scene.ribbons) drawRibbonFilament(ctx, r, t);
  ctx.globalAlpha = 1;
  drawGalaxy(ctx, scene);
  drawStars(ctx, scene);
  drawDust(ctx, scene);
  drawMeteors(ctx, scene);
  drawFlashes(ctx, scene);
  drawPointerGlow(ctx, scene);

  // ── 复位（画布状态不外泄） ──
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}
