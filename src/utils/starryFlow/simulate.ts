/**
 * 星夜流心动效引擎 —— 时间推进。
 *
 * stepScene 把场景推进 dt 秒：星空视差漂移、星河流动、星尘漂移与指针推开、
 * 流星 / 星光闪耀的生成与消亡、极光流心光带的变形与亮头传播。
 *
 * 约定：
 * - 场景是纯数据，随机流状态也存在场景里（rngState），所以同 seed 同步进序列结果逐字段一致；
 * - dt 钳制到 [0, 0.1] 秒：切后台 / 卡顿之后一步不会跳变；
 * - 流星 / 闪耀走对象池，循环内不分配（只有返回的事件数组是每步新建的）。
 */

import { clamp, clamp01, finiteOr, wrapRange, DEG } from "./math";
import { advanceState, stateToUnit } from "./rng";
import {
  DUST_PUSH_DISTANCE,
  DUST_PUSH_RADIUS,
  deriveDustAlpha,
  deriveFlash,
  deriveGalaxy,
  deriveMeteor,
  deriveStar,
  ribbonPixelPoints,
  ribbonWavePos,
} from "./kinematics";
import { STAR_WRAP_MARGIN } from "./scene";
import type { Dust, Flash, Meteor, ScenePools, SimInput, StarEvent, StarScene } from "./types";

// ───────────────────────────── 常量 ─────────────────────────────

/** 单步最大推进时长（秒） */
export const MAX_STEP_DT = 0.1;
/** 同时存在的流星 / 星光闪耀上限 */
export const MAX_METEORS = 3;
export const MAX_FLASHES = 3;
/** 流星触发间隔（秒）：随机间隔 */
export const METEOR_INTERVAL: readonly [number, number] = [2.5, 6.5];
/** 流星下落方向：与水平线夹角（度），朝左下 */
export const METEOR_ANGLE_DEG = 35;
/** 流星已满额时多久后再试（秒） */
const METEOR_RETRY = 0.5;
/** 星光闪耀触发间隔（秒） */
const FLASH_INTERVAL: readonly [number, number] = [2.2, 5.5];
/** 场景内指针强度的缓入 / 缓出时间常数（秒）：光晕不突变 */
const POINTER_RISE_TAU = 0.06;
const POINTER_DECAY_TAU = 0.25;
/** 星尘位移弹簧（临界阻尼） */
const DUST_SPRING_K = 12 * 12;
const DUST_SPRING_C = 2 * 12;

/** 运行时随机流（流星 / 闪耀的时机与参数）——状态存在场景里，保证确定性 */
function nextRandom(scene: StarScene): number {
  scene.rngState = advanceState(scene.rngState);
  return stateToUnit(scene.rngState);
}

function randomRange(scene: StarScene, min: number, max: number): number {
  return min + nextRandom(scene) * (max - min);
}

/** 从池里取一个流星并重置全部字段 */
function spawnMeteor(scene: StarScene): void {
  const m: Meteor = scene.pools.meteor.pop() ?? ({} as Meteor);
  const speed = randomRange(scene, 480, 720);
  const rad = METEOR_ANGLE_DEG * DEG;
  m.x = scene.width * randomRange(scene, 0.35, 1.15);
  m.y = scene.height * randomRange(scene, -0.1, 0.5);
  // 速度向量 ∝ (−cos35°, +sin35°)：朝左下
  m.vx = -Math.cos(rad) * speed;
  m.vy = Math.sin(rad) * speed;
  m.speed = speed;
  m.age = 0;
  m.life = randomRange(scene, 1.4, 2.6);
  m.length = randomRange(scene, 120, 260);
  m.width = randomRange(scene, 1.8, 3);
  m.brightness = randomRange(scene, 0.96, 1);
  m.alpha = 0;
  scene.meteors.push(m);
}

/** 从池里取一个星光闪耀并重置全部字段；位置落在星河带内、且在画面里 */
function spawnFlash(scene: StarScene): void {
  const f: Flash = scene.pools.flash.pop() ?? ({} as Flash);
  const { band } = scene;
  let s = 0;
  let n = 0;
  // 拒绝采样：最多试 8 次，尽量落在画面内（星河带两端会伸出画面）
  for (let k = 0; k < 8; k++) {
    s = randomRange(scene, -0.95, 0.95) * band.projection;
    n = clamp(randomGauss(scene), -3.6, 3.6) * band.spread;
    const x = band.cx + s * band.dirX + n * band.normalX;
    const y = band.cy + s * band.dirY + n * band.normalY;
    if (x > 16 && x < scene.width - 16 && y > 16 && y < scene.height - 16) break;
  }
  f.s = s;
  f.n = n;
  f.speed = randomRange(scene, 3, 9);
  f.age = 0;
  f.life = randomRange(scene, 0.9, 1.4);
  f.size = randomRange(scene, 10, 18);
  f.rot = nextRandom(scene) * Math.PI * 2;
  f.x = 0;
  f.y = 0;
  f.scale = 0;
  f.alpha = 0;
  scene.flashes.push(f);
}

/** 近似标准正态（Box–Muller） */
function randomGauss(scene: StarScene): number {
  const u1 = Math.max(nextRandom(scene), 1e-12);
  const u2 = nextRandom(scene);
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(Math.PI * 2 * u2);
}

/** 星尘一步：漂移回绕 + 摆动 + 指针推开（阻尼弹簧） */
function stepDust(scene: StarScene, d: Dust, dt: number, t: number): void {
  d.x = wrapRange(d.x + d.vx * dt, 0, scene.width);
  d.y = wrapRange(d.y + d.vy * dt, 0, scene.height);
  d.sx = d.swayAmpX * Math.sin(d.swayFreqX * t + d.swayPhaseX);
  d.sy = d.swayAmpY * Math.sin(d.swayFreqY * t + d.swayPhaseY);

  let targetX = 0;
  let targetY = 0;
  const strength = scene.pointer.strength;
  if (strength > 0) {
    const dx = d.x + d.sx - scene.pointer.x;
    const dy = d.y + d.sy - scene.pointer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < DUST_PUSH_RADIUS && dist > 0.001) {
      // 推力随距离衰减（三次方）：靠近指针的偏移明显，远处几乎不动
      const fall = 1 - dist / DUST_PUSH_RADIUS;
      const push = fall * fall * fall * DUST_PUSH_DISTANCE * strength;
      targetX = (dx / dist) * push;
      targetY = (dy / dist) * push;
    }
  }
  // 半隐式欧拉积分临界阻尼弹簧：指针离开后回弹到 0
  d.ovx += ((targetX - d.ox) * DUST_SPRING_K - d.ovx * DUST_SPRING_C) * dt;
  d.ovy += ((targetY - d.oy) * DUST_SPRING_K - d.ovy * DUST_SPRING_C) * dt;
  d.ox += d.ovx * dt;
  d.oy += d.ovy * dt;

  d.px = d.x + d.sx + d.ox;
  d.py = d.y + d.sy + d.oy;
  deriveDustAlpha(d, t);
}

// ───────────────────────────── 推进 ─────────────────────────────

/** 复用的控制点暂存数组（避免每帧分配） */
const scratchMain: { u: number; v: number }[] = [];
const scratchFilament: { u: number; v: number }[] = [];

/**
 * 推进场景 dt 秒，返回这一步发生的事件（新生成的流星 / 星光闪耀）。
 * static 档位不推进（保持静止一帧）；dt 被钳制到 [0, 0.1]。
 */
export function stepScene(scene: StarScene, dtRaw: number, input?: SimInput): StarEvent[] {
  if (scene.quality === "static") return [];
  const dt = Number.isNaN(dtRaw) ? 0 : clamp(dtRaw, 0, MAX_STEP_DT);
  if (!(dt > 0)) return [];
  const t = scene.time + dt;
  const { band } = scene;
  const m = STAR_WRAP_MARGIN;
  const events: StarEvent[] = [];

  // ── 指针：位置直取，强度缓入缓出 ──
  const p = input?.pointer;
  const targetStrength = p ? clamp01(finiteOr(p.strength, 0)) : 0;
  if (targetStrength > 0 && p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
    scene.pointer.x = p.x;
    scene.pointer.y = p.y;
  }
  const tau = targetStrength > scene.pointer.strength ? POINTER_RISE_TAU : POINTER_DECAY_TAU;
  let strength = scene.pointer.strength + (targetStrength - scene.pointer.strength) * (1 - Math.exp(-dt / tau));
  if (strength < 1e-4) strength = 0; // 完全淡出后精确归零
  scene.pointer.strength = clamp01(strength);

  // ── 星空：三层视差漂移 + 回绕 ──
  for (const s of scene.stars) {
    s.x = wrapRange(s.x + s.vx * dt, -m, scene.width + m);
    s.y = wrapRange(s.y + s.vy * dt, -m, scene.height + m);
    deriveStar(s, t);
  }

  // ── 星河：星点沿轴流动 + 回绕 ──
  for (const g of scene.galaxy) {
    g.s = wrapRange(g.s + g.speed * dt, -band.halfLength, band.halfLength);
    deriveGalaxy(g, band, t);
  }

  // ── 星尘 ──
  for (const d of scene.dust) stepDust(scene, d, dt, t);

  // ── 流星：到点生成（满额则稍后重试） ──
  if (t >= scene.nextMeteorAt) {
    if (scene.meteors.length < MAX_METEORS) {
      spawnMeteor(scene);
      events.push({ type: "meteor-spawn" });
      scene.nextMeteorAt += randomRange(scene, METEOR_INTERVAL[0], METEOR_INTERVAL[1]);
    } else {
      scene.nextMeteorAt = t + METEOR_RETRY;
    }
  }
  for (let i = scene.meteors.length - 1; i >= 0; i--) {
    const met = scene.meteors[i];
    met.age += dt;
    met.x += met.vx * dt;
    met.y += met.vy * dt;
    const margin = met.length + 80;
    const gone =
      met.age >= met.life ||
      met.x < -margin ||
      met.x > scene.width + margin ||
      met.y < -margin ||
      met.y > scene.height + margin;
    if (gone) {
      scene.meteors.splice(i, 1);
      scene.pools.meteor.push(met);
    } else {
      deriveMeteor(met);
    }
  }

  // ── 星光闪耀 ──
  if (t >= scene.nextFlashAt) {
    if (scene.flashes.length < MAX_FLASHES) {
      spawnFlash(scene);
      events.push({ type: "flash-spawn" });
    }
    scene.nextFlashAt = t + randomRange(scene, FLASH_INTERVAL[0], FLASH_INTERVAL[1]);
  }
  for (let i = scene.flashes.length - 1; i >= 0; i--) {
    const f = scene.flashes[i];
    f.age += dt;
    f.s = wrapRange(f.s + f.speed * dt, -band.halfLength, band.halfLength);
    if (f.age >= f.life) {
      scene.flashes.splice(i, 1);
      scene.pools.flash.push(f);
    } else {
      deriveFlash(f, band);
    }
  }

  // ── 极光流心光带：控制点变形 + 亮头传播 ──
  for (const r of scene.ribbons) {
    r.wavePos = ribbonWavePos(r, t);
    while (scratchMain.length < r.nodes.length) scratchMain.push({ u: 0, v: 0 });
    while (scratchFilament.length < r.filament.length) scratchFilament.push({ u: 0, v: 0 });
    ribbonPixelPoints(r, "main", t, scratchMain, r.points);
    ribbonPixelPoints(r, "filament", t, scratchFilament, r.filamentPoints);
  }

  scene.time = t;
  return events;
}

/**
 * 冻结前的清理：回收进行中的流星与闪耀。
 * 静止一帧里不留定格的「划痕」，之后仍可正常继续推进。
 */
export function settleScene(scene: StarScene): void {
  const pools: ScenePools = scene.pools;
  for (const met of scene.meteors) pools.meteor.push(met);
  for (const f of scene.flashes) pools.flash.push(f);
  scene.meteors.length = 0;
  scene.flashes.length = 0;
}
