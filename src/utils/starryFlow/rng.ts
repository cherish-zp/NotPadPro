/**
 * 星夜流心动效引擎 —— 确定性随机数（mulberry32）。
 *
 * 为什么不用 Math.random：背景里的流星/闪耀出现时机、星星位置都必须「可复现」——
 * 同一 seed 两次构建得到同一片星空，测试才能稳定断言，降级重建时粒子才不会重排。
 *
 * 除了闭包版 Rng，还导出无对象分配的「单步」接口（advanceState / stateToUnit）：
 * 场景把运行时随机流的状态以纯数字存在 scene.rngState 上，推进时不产生任何对象。
 */

export interface Rng {
  /** 返回 [0, 1) 的浮点数 */
  next(): number;
  /** 返回 [min, max) 的浮点数 */
  range(min: number, max: number): number;
  /** 返回 [min, max] 的闭区间整数 */
  int(min: number, max: number): number;
  /** 以概率 p 返回 true */
  chance(p: number): boolean;
  /** 近似标准正态分布的样本（均值 0、标准差 1） */
  gaussian(): number;
  /** 当前内部状态（uint32，以 number 保存） */
  readonly state: number;
}

/** mulberry32 每步的状态增量 */
const INCREMENT = 0x6d2b79f5;
/** 2^32，状态转 [0,1) 的除数 */
const UNIT = 4294967296;

/** 单步推进内部状态（无分配） */
export function advanceState(state: number): number {
  return ((state | 0) + INCREMENT) >>> 0;
}

/** 把内部状态混合成 [0, 1) 的浮点数（无分配） */
export function stateToUnit(state: number): number {
  const a = state | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
  return ((t ^ (t >>> 14)) >>> 0) / UNIT;
}

/**
 * 由 seed + 盐值派生新的 seed（32 位整数混合）。
 * 各子系统（星空/星河/星尘/光带/运行时事件）各取一个盐值，
 * 这样某个子系统的粒子数量变化不会影响其它子系统的随机序列。
 */
export function mixSeed(seed: number, salt: number): number {
  let h = (seed >>> 0) ^ Math.imul(salt >>> 0, 0x9e3779b1);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** 创建一个确定性随机数生成器；非有限/越界的 seed 会被安全归一化 */
export function createRng(seed: number): Rng {
  // `>>> 0` 对 NaN / Infinity 都得到 0，对负数得到其 uint32 补码：一行搞定归一化
  let state = seed >>> 0;

  const next = (): number => {
    state = advanceState(state);
    return stateToUnit(state);
  };

  return {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => {
      const lo = min <= max ? min : max;
      const hi = min <= max ? max : min;
      // next() < 1 保证取不到上界之外
      return lo + Math.floor(next() * (hi - lo + 1));
    },
    chance: (p) => next() < p,
    // Box–Muller 变换；u1 取下限避免 log(0)
    gaussian: () => {
      const u1 = Math.max(next(), 1e-12);
      const u2 = next();
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(Math.PI * 2 * u2);
    },
    get state() {
      return state;
    },
  };
}
