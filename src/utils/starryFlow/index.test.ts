import { describe, expect, it } from "vitest";
import * as api from "./index";
import type {
  PerfMonitor,
  QualityLevel,
  SceneOptions,
  SimInput,
  StarEvent,
  StarScene,
} from "./index";

/** 引擎对外契约：主线程集成时依赖的函数与常量必须全部从这里导出 */
const FUNCTIONS = [
  // rng
  "createRng",
  "advanceState",
  "stateToUnit",
  "mixSeed",
  // math
  "clamp",
  "clamp01",
  "lerp",
  "smoothstep",
  "easeOutCubic",
  "easeInCubic",
  "fract",
  "wrapRange",
  "finiteOr",
  // palette
  "hexToRgb",
  "rgba",
  "starColor",
  "ribbonColor",
  // quality
  "areaScale",
  "scaleCount",
  "isStaticQuality",
  "lowerQuality",
  "detectInitialQuality",
  "effectiveDpr",
  "frameIntervalCap",
  "isFrameDue",
  // scene
  "createScene",
  "resizeScene",
  // simulate
  "stepScene",
  "ribbonNodesAt",
  "ribbonWavePos",
  "meteorEnvelope",
  "flashEnvelope",
  "galaxyBrightness",
  "settleScene",
  // render
  "renderScene",
  "releaseRenderResources",
  // perf
  "createPerfMonitor",
  "isSlowFrame",
  // pointer
  "createPointerTracker",
  "pointerMoved",
  "pointerLeft",
  "stepPointer",
];

const CONSTANTS = [
  "TAU",
  "DEG",
  "DEFAULT_SEED",
  "GALAXY_ANGLE_DEG",
  "BASE_WIDTH",
  "BASE_HEIGHT",
  "QUALITY_LEVELS",
  "QUALITY_SPECS",
  "STAR_COLORS",
  "STAR_COLOR",
  "RIBBON_COLORS",
  "RIBBON_COLOR",
  "COSMOS_GRADIENT",
  "MAX_STEP_DT",
  "MAX_METEORS",
  "MAX_FLASHES",
  "METEOR_INTERVAL",
  "METEOR_ANGLE_DEG",
  "GALAXY_BREATH_PERIOD",
  "STAR_WRAP_MARGIN",
  "DUST_PUSH_RADIUS",
  "DUST_PUSH_DISTANCE",
  "DEFAULT_SLOW_FACTOR",
  "DEFAULT_DEGRADE_RATIO",
  "DEFAULT_WINDOW_SIZE",
  "POINTER_IDLE_MS",
  "POINTER_FADE_SECONDS",
];

describe("starryFlow/index —— 引擎公共导出契约", () => {
  it("契约函数全部导出且类型为 function", () => {
    const record = api as unknown as Record<string, unknown>;
    for (const name of FUNCTIONS) {
      expect(typeof record[name], `导出 ${name}`).toBe("function");
    }
  });

  it("契约常量全部导出", () => {
    const record = api as unknown as Record<string, unknown>;
    for (const name of CONSTANTS) {
      expect(record[name], `导出 ${name}`).not.toBeUndefined();
    }
  });

  it("createScene / resizeScene / stepScene / renderScene 按契约签名工作", () => {
    const opts: SceneOptions = { seed: 5, width: 640, height: 480, quality: "medium" };
    const scene: StarScene = api.createScene(opts);
    expect(scene.width).toBe(640);
    api.resizeScene(scene, 800, 600);
    expect(scene.height).toBe(600);
    const input: SimInput = { pointer: { x: 10, y: 20, strength: 0.5 } };
    const events: StarEvent[] = api.stepScene(scene, 0.016, input);
    expect(Array.isArray(events)).toBe(true);
    expect(api.stepScene(scene, 0.016)).toEqual([]);
    expect(api.stepScene(scene, 0.016, undefined)).toEqual([]);
  });

  it("createPerfMonitor 满足 PerfMonitor 接口；isStaticQuality 可用", () => {
    const mon: PerfMonitor = api.createPerfMonitor("high", {
      slowFactor: 2,
      windowSize: 20,
      degradeRatio: 0.6,
    });
    mon.record(16.7);
    const level: QualityLevel = mon.level;
    const degraded: boolean = mon.degraded;
    expect(level).toBe("high");
    expect(degraded).toBe(false);
    expect(api.isStaticQuality("static")).toBe(true);
    expect(api.isStaticQuality("high")).toBe(false);
    const defaults: PerfMonitor = api.createPerfMonitor();
    defaults.record(5);
    expect(defaults.level).toBe("high");
  });

  it("没有泄露内部实现细节：导出项仅限白名单内的公共名称", () => {
    const exported = Object.keys(api).sort();
    const allowed = new Set<string>([...FUNCTIONS, ...CONSTANTS]);
    const unexpected = exported.filter((k) => !allowed.has(k));
    expect(unexpected).toEqual([]);
  });
});
