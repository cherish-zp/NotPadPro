/**
 * 星夜流心动效引擎 —— 类型定义。
 *
 * 设计约定：场景（StarScene）是**纯数据**（只有 number / 数组 / 普通对象，不含函数），
 * 因此可以 JSON 序列化、深比较、逐字段断言，同 seed 的两次构建能做到逐字段相等。
 * 所有「随时间变化的派生量」（alpha / scale / 像素坐标）都由 stepScene 原地写入，
 * renderScene 只读不写。
 */

/** 质量档位：high → medium → low 逐级降级；static 为完全静止（只渲染一帧） */
export type QualityLevel = "high" | "medium" | "low" | "static";

// ───────────────────────────── 星空 ─────────────────────────────

/** 星空粒子（三层景深：layer 0 远 / 1 中 / 2 近） */
export interface Star {
  /** 当前位置（CSS px，允许带 margin 越界） */
  x: number;
  y: number;
  /** 景深层：0 远 / 1 中 / 2 近 */
  layer: 0 | 1 | 2;
  /** 漂移速度（px/s）；近层最快，形成视差 */
  vx: number;
  vy: number;
  /** 基础半径（px） */
  size: number;
  /** 基础亮度 0–1 */
  brightness: number;
  /** 星点调色板索引（见 STAR_COLOR） */
  color: number;
  /** 闪烁相位 / 角频率（周期 2–6 秒） */
  twinklePhase: number;
  twinkleFreq: number;
  /** 呼吸相位 / 角频率（周期 6–14 秒） */
  breathPhase: number;
  breathFreq: number;
  /** 派生：当前透明度 0–1 */
  alpha: number;
  /** 派生：当前缩放（呼吸 + 闪烁带来的轻微缩放） */
  scale: number;
}

// ───────────────────────────── 星河 ─────────────────────────────

/** 星河带的几何（轴坐标 → 画布像素的换算参数） */
export interface GalaxyBand {
  /** 轴向角（rad），约 −14° */
  angle: number;
  /** 轴向角（度），约 −14 */
  angleDeg: number;
  /** 轴原点（画布中心） */
  cx: number;
  cy: number;
  /** 沿轴单位向量（指向右上：x 为正、y 为负） */
  dirX: number;
  dirY: number;
  /** 垂直于轴的单位向量 */
  normalX: number;
  normalY: number;
  /** 可见投影半长（屏幕四角在轴上的最大投影） */
  projection: number;
  /** 投影外的余量：回绕点落在画面之外 */
  margin: number;
  /** 回绕半长 = projection + margin；星点沿轴坐标 s ∈ [−halfLength, halfLength] */
  halfLength: number;
  /** 垂直于轴的高斯散布 σ（px） */
  spread: number;
  /** 亮度波周期（秒）：亮度波从左下扫到右上所需时间 */
  wavePeriod: number;
  /** 亮度波长（px，沿轴） */
  waveLength: number;
  /** 亮度波初始相位（0–1） */
  wavePhase: number;
}

/** 星河里的星点：用「沿轴坐标 s + 垂直偏移 n」描述，流动只需推进 s */
export interface GalaxyStar {
  /** 沿轴坐标（px，原点在画布中心，正向 = 左下 → 右上） */
  s: number;
  /** 垂直于轴的偏移（px） */
  n: number;
  /** 沿轴流速（px/s，3–9） */
  speed: number;
  /** 基础半径（px） */
  size: number;
  /** 基础亮度 0–1 */
  brightness: number;
  /** 星点调色板索引 */
  color: number;
  /** 短尾迹长度（px）；较亮的星才有，暗星为 0 */
  trail: number;
  /** 闪烁相位 / 角频率 */
  twinklePhase: number;
  twinkleFreq: number;
  /** 派生：画布像素坐标 */
  x: number;
  y: number;
  /** 派生：当前透明度 0–1 */
  alpha: number;
  /** 派生：当前缩放 */
  scale: number;
  /** 派生：亮度波增益 0–1（1 = 正处在亮度波前沿） */
  boost: number;
}

// ───────────────────────────── 星尘 ─────────────────────────────

/** 星尘：细小的微光粒子，缓慢漂移 + 摆动，会被指针轻微推开 */
export interface Dust {
  /** 基准位置（px，含缓慢漂移） */
  x: number;
  y: number;
  /** 漂移速度（px/s） */
  vx: number;
  vy: number;
  /** 摆动幅度（px） */
  swayAmpX: number;
  swayAmpY: number;
  /** 摆动角频率（周期 10–30 秒） */
  swayFreqX: number;
  swayFreqY: number;
  swayPhaseX: number;
  swayPhaseY: number;
  /** 基础半径（px） */
  size: number;
  /** 基础亮度 0–1 */
  brightness: number;
  /** 星点调色板索引 */
  color: number;
  /** 闪烁相位 / 角频率 */
  twinklePhase: number;
  twinkleFreq: number;
  /** 派生：当前摆动偏移（px） */
  sx: number;
  sy: number;
  /** 指针推开位移（px）与位移速度 —— 阻尼弹簧，指针离开后回弹到 0 */
  ox: number;
  oy: number;
  ovx: number;
  ovy: number;
  /** 派生：最终绘制位置 = 基准 + 摆动 + 位移 */
  px: number;
  py: number;
  /** 派生：当前透明度 0–1 */
  alpha: number;
}

// ───────────────────────────── 流星 ─────────────────────────────

/** 流星：朝左下 35° 划过，速度向量 ∝ (−cos35°, +sin35°) */
export interface Meteor {
  /** 亮头位置（px） */
  x: number;
  y: number;
  /** 速度（px/s） */
  vx: number;
  vy: number;
  /** 速率（px/s） */
  speed: number;
  /** 已存活时间 / 最长寿命（秒） */
  age: number;
  life: number;
  /** 尾迹长度（px）与亮头线宽（px） */
  length: number;
  width: number;
  /** 基础亮度 0–1 */
  brightness: number;
  /** 派生：淡入/淡出包络 0–1 */
  alpha: number;
}

// ───────────────────────────── 星光闪耀 ─────────────────────────────

/** 星光闪耀：星河里偶尔出现的四芒星闪，约 0.9–1.4 秒放大后消失 */
export interface Flash {
  /** 星河轴坐标（随星河流速一起漂移） */
  s: number;
  n: number;
  speed: number;
  /** 已存活时间 / 寿命（秒） */
  age: number;
  life: number;
  /** 峰值外径（px） */
  size: number;
  /** 整体旋转（rad），让每次闪耀的姿态略有不同 */
  rot: number;
  /** 派生：画布像素坐标 */
  x: number;
  y: number;
  /** 派生：当前缩放 0–1（先放大再收缩） */
  scale: number;
  /** 派生：当前透明度 0–1 */
  alpha: number;
}

// ───────────────────────────── 极光流心光带 ─────────────────────────────

/**
 * 光带控制点（归一化坐标）：
 * u 沿光带轴（单位：屏幕在轴向上的可见投影半长），v 垂直于轴（单位：屏幕垂直半跨）。
 * 位置 = 基准 + 幅度 × sin(角频率 × t + 相位)；角频率恒为 2π·k / 光带周期（k 为整数），
 * 所以整条光带严格以 period 为周期循环。
 */
export interface RibbonNode {
  /** 基准沿轴位置 */
  u: number;
  /** 基准垂直偏移 */
  v: number;
  /** 沿轴 / 垂直轴的摆动幅度 */
  ampU: number;
  ampV: number;
  /** 沿轴 / 垂直轴的角频率（rad/s） */
  freqU: number;
  freqV: number;
  /** 沿轴 / 垂直轴的相位（rad） */
  phaseU: number;
  phaseV: number;
}

/** 归一化的控制点位置 */
export interface RibbonPoint {
  u: number;
  v: number;
}

/** 一条极光流心光带（主丝 + 副丝两层，共享同一个变形周期） */
export interface Ribbon {
  /** 亮头传播方向：1 = 左下 → 右上，-1 = 反向（2.0 交错银河） */
  waveDir?: 1 | -1;
  /** 序号（0 起） */
  index: number;
  /** 变形周期（秒，12–25）：控制点摆动的基频周期 */
  period: number;
  /** 亮头传播周期（秒，8–18）与初始相位（0–1） */
  wavePeriod: number;
  wavePhase: number;
  /** 光带轴向角（rad） */
  angle: number;
  /** 轴原点（画布中心） */
  cx: number;
  cy: number;
  /** 屏幕在该轴向上的可见投影半长 / 垂直半跨（px）—— u、v 的换算基数 */
  proj: number;
  cross: number;
  /** 基准半宽 σ（px，未按尺寸缩放）与缩放后的 σ */
  baseSigma: number;
  sigma: number;
  /** 整体强度 0–1 */
  alpha: number;
  /** 沿带渐变的三个光带调色板索引（见 RIBBON_COLOR） */
  colors: [number, number, number];
  /** 主丝控制点定义 */
  nodes: RibbonNode[];
  /** 副丝（更细更亮的内层丝线）控制点定义 */
  filament: RibbonNode[];
  /** 派生：主丝像素坐标，扁平数组 [x0, y0, x1, y1, …] */
  points: number[];
  /** 派生：副丝像素坐标，扁平数组 */
  filamentPoints: number[];
  /** 派生：亮头当前的沿轴位置（u 单位） */
  wavePos: number;
}

// ───────────────────────────── 场景 ─────────────────────────────

/** 指针状态（场景内保存，供渲染光晕与星尘推开使用） */
export interface PointerState {
  x: number;
  y: number;
  /** 强度 0–1（缓动后的值；0 表示不可见） */
  strength: number;
}

/** 对象池：流星 / 闪耀消亡后回收入池，下次生成直接复用（循环内零分配） */
export interface ScenePools {
  meteor: Meteor[];
  flash: Flash[];
}

/** 星夜流心场景：一片可独立推进与渲染的星空 */
export interface StarScene {
  /** 画布尺寸（CSS 像素） */
  width: number;
  height: number;
  /** 场景时间（秒） */
  time: number;
  /** 星空（layer 0 远 / 1 中 / 2 近；数组内按远 → 近排序） */
  stars: Star[];
  /** 星河 */
  galaxy: GalaxyStar[];
  /** 星尘 */
  dust: Dust[];
  /** 进行中的流星 */
  meteors: Meteor[];
  /** 进行中的星光闪耀 */
  flashes: Flash[];
  /** 极光流心光带 */
  ribbons: Ribbon[];
  /** 下一次流星触发的场景时间（秒） */
  nextMeteorAt: number;
  /** 下一次星光闪耀触发的场景时间（秒） */
  nextFlashAt: number;
  /** 种子（uint32） */
  seed: number;
  /** 质量档位 */
  quality: QualityLevel;
  /** 星河带几何（随尺寸重建） */
  band: GalaxyBand;
  /** 运行时随机流（流星/闪耀）的内部状态 —— 纯数字，保证场景仍是纯数据 */
  rngState: number;
  /** 指针状态 */
  pointer: PointerState;
  /** 对象池 */
  pools: ScenePools;
}

/** createScene 的入参 */
export interface SceneOptions {
  /** 随机种子，缺省为 DEFAULT_SEED（同一片星空，品牌观感一致） */
  seed?: number;
  /** 画布尺寸（CSS 像素） */
  width: number;
  height: number;
  /** 质量档位，缺省 high */
  quality?: QualityLevel;
}

/** stepScene 的输入：指针可见（强度 > 0）时才有意义；指针不在 / 已淡出时整个 input 传 undefined */
export interface SimInput {
  /** 指针位置与强度；strength ∈ [0,1]，0 表示无效果 */
  pointer: { x: number; y: number; strength: number };
}

/** stepScene 返回的事件 */
export type StarEvent = { type: "meteor-spawn" } | { type: "flash-spawn" };
