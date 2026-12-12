/**
 * 星夜流心动效引擎 —— 指针缓动跟随与强度（纯逻辑）。
 *
 * 负责把「原始指针事件」变成「柔和的局部光晕」：
 * - 首次出现直接落在指针处（不从窗口角落飞入），之后缓动跟随，不瞬间跳变；
 * - 强度缓入：移动时升到 1；
 * - 停止移动后先保持一小段（空闲阈值内不淡出），再在约 2 秒内平滑淡出；
 * - 离开窗口后淡出得更快，光晕不会残留在窗口边缘。
 *
 * 零分配：stepPointer 返回的是跟踪器内部复用的同一个对象，渲染循环里不产生垃圾。
 */

import { clamp, clamp01, easeOutCubic, finiteOr } from "./math";
import type { SimInput } from "./types";

/** 停止移动多久后开始淡出（ms） */
export const POINTER_IDLE_MS = 200;
/** 空闲淡出时长（秒）：「停止移动后约 2 秒内淡出」 */
export const POINTER_FADE_SECONDS = 2;
/** 指针离开窗口后的淡出时长（秒） */
const LEAVE_FADE_SECONDS = 0.35;
/** 位置缓动时间常数（秒）：越小跟得越紧 */
const POSITION_TAU = 0.09;
/** 强度上升时间常数（秒） */
const RISE_TAU = 0.05;
/** 单步 dt 上限（秒）：防止切后台回来后一步跳变 */
const MAX_DT = 0.1;

export interface PointerTracker {
  /** 当前（缓动后的）位置 */
  x: number;
  y: number;
  /** 目标位置 */
  tx: number;
  ty: number;
  /** 当前强度 0–1 */
  strength: number;
  /** 指针是否在窗口内 */
  inside: boolean;
  /** 是否已经出现过（未出现 / 已完全淡出时为 false） */
  seen: boolean;
  /** 最近一次移动的时间戳（ms） */
  lastMoveMs: number;
  /** 移动事件计数 / 上一步已计入的计数：两者不等 = 这一步期间指针在动 */
  moveSeq: number;
  seenSeq: number;
  /** 最近一次 step 的时间戳（ms） */
  nowMs: number;
  /** 淡出起点：离开窗口的时刻（ms，inside 为 false 时有效） */
  leaveMs: number;
  /** 开始淡出时的强度 */
  fadeFrom: number;
  /** 复用的输出对象 */
  out: SimInput;
}

export function createPointerTracker(): PointerTracker {
  const out: SimInput = { pointer: { x: 0, y: 0, strength: 0 } };
  return {
    x: 0,
    y: 0,
    tx: 0,
    ty: 0,
    strength: 0,
    inside: false,
    seen: false,
    lastMoveMs: 0,
    moveSeq: 0,
    seenSeq: 0,
    nowMs: 0,
    leaveMs: 0,
    fadeFrom: 0,
    out,
  };
}

/** 指针移动到 (x, y)；时间戳 nowMs 用 performance.now()。非有限坐标被忽略（不把 NaN 带进场景） */
export function pointerMoved(t: PointerTracker, x: number, y: number, nowMs: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  if (!t.seen) {
    // 首次出现：直接落到指针处，避免光晕从 (0,0) 飞入
    t.x = x;
    t.y = y;
    t.strength = 0;
    t.fadeFrom = 0;
    t.seen = true;
    t.seenSeq = t.moveSeq;
  }
  t.tx = x;
  t.ty = y;
  t.moveSeq++;
  t.inside = true;
  t.lastMoveMs = finiteOr(nowMs, t.nowMs);
}

/** 指针离开窗口 / 失焦 */
export function pointerLeft(t: PointerTracker): void {
  if (!t.seen) return;
  t.inside = false;
  t.leaveMs = t.nowMs;
  t.fadeFrom = t.strength;
}

/**
 * 推进一步。返回当前应传给 stepScene 的输入；指针不可见（强度已归零）时返回 undefined。
 * 淡出用时间戳而非 dt 累积，所以 dt 异常（NaN / 负数 / 超大）也不会破坏状态。
 */
export function stepPointer(t: PointerTracker, dt: number, nowMs: number): SimInput | undefined {
  t.nowMs = finiteOr(nowMs, t.nowMs);
  if (!t.seen) return undefined;
  const step = clamp(finiteOr(dt, 0), 0, MAX_DT);

  // ── 强度 ──
  if (!t.inside) {
    // 离开窗口：快速淡出
    const u = (t.nowMs - t.leaveMs) / (LEAVE_FADE_SECONDS * 1000);
    if (u >= 1) {
      t.seen = false;
      t.strength = 0;
      return undefined;
    }
    t.strength = t.fadeFrom * (1 - easeOutCubic(clamp01(u)));
  } else {
    const idle = t.nowMs - t.lastMoveMs;
    if (idle > POINTER_IDLE_MS) {
      // 停住：空闲阈值之后开始约 2 秒的淡出（先快后慢，像光的余晖）
      const u = (t.nowMs - (t.lastMoveMs + POINTER_IDLE_MS)) / (POINTER_FADE_SECONDS * 1000);
      if (u >= 1) {
        t.seen = false;
        t.strength = 0;
        return undefined;
      }
      t.strength = t.fadeFrom * (1 - easeOutCubic(clamp01(u)));
    } else if (t.moveSeq !== t.seenSeq && step > 0) {
      // 这一步期间指针在动：强度缓入；记下当前强度作为淡出起点
      const k = 1 - Math.exp(-step / RISE_TAU);
      t.strength += (1 - t.strength) * k;
      t.fadeFrom = t.strength;
    } else {
      // 刚停下（空闲阈值内）：保持当前强度，不升不降
      t.fadeFrom = t.strength;
    }
    t.seenSeq = t.moveSeq;
  }
  t.strength = clamp01(finiteOr(t.strength, 0));

  // ── 位置缓动（只在窗口内跟随） ──
  if (t.inside && step > 0) {
    const k = 1 - Math.exp(-step / POSITION_TAU);
    t.x += (t.tx - t.x) * k;
    t.y += (t.ty - t.y) * k;
  }
  t.x = finiteOr(t.x, 0);
  t.y = finiteOr(t.y, 0);

  t.out.pointer.x = t.x;
  t.out.pointer.y = t.y;
  t.out.pointer.strength = t.strength;
  return t.out;
}
