// @vitest-environment happy-dom
// renderScene 的绘制调用测试：CanvasRenderingContext2D 用记录调用的假对象替代，
// 重点校验「一定有绘制」「数值参数全部有限」「WKWebView 不支持的 API 不出现」。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createScene,
  releaseRenderResources,
  renderScene,
  stepScene,
  type QualityLevel,
  type StarScene,
} from "./index";

interface Call {
  name: string;
  args: unknown[];
}

interface Fake {
  ctx: CanvasRenderingContext2D;
  calls: Call[];
  sets: Array<[string, unknown]>;
}

/** 本引擎会用到的 Canvas 2D 方法白名单；调用白名单以外的方法会直接 TypeError（能抓拼写错误） */
const METHODS = new Set([
  "setTransform",
  "save",
  "restore",
  "beginPath",
  "closePath",
  "moveTo",
  "lineTo",
  "bezierCurveTo",
  "quadraticCurveTo",
  "arc",
  "rect",
  "fill",
  "stroke",
  "clip",
  "fillRect",
  "clearRect",
  "translate",
  "rotate",
  "scale",
  "drawImage",
  "createLinearGradient",
  "createRadialGradient",
  "createConicGradient",
  "putImageData",
]);

function createFake(): Fake {
  const calls: Call[] = [];
  const sets: Array<[string, unknown]> = [];
  const store = new Map<string | symbol, unknown>();
  const gradient = {
    addColorStop: (offset: number, color: string) => {
      calls.push({ name: "addColorStop", args: [offset, color] });
    },
  };
  const ctx = new Proxy({} as object, {
    get(_t, prop) {
      if (store.has(prop)) return store.get(prop);
      if (typeof prop !== "string") return undefined;
      if (!METHODS.has(prop)) return undefined; // 不是已知方法 → 调用即报错
      const fn = (...args: unknown[]) => {
        calls.push({ name: prop, args });
        if (prop === "createLinearGradient" || prop === "createRadialGradient") return gradient;
        return undefined;
      };
      store.set(prop, fn);
      return fn;
    },
    set(_t, prop, value) {
      sets.push([String(prop), value]);
      store.set(prop, value);
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, sets };
}

let fakes: Fake[];

/** 取一个记录调用的假 2D 上下文（走真实的 getContext 桩，模拟组件取上下文的过程） */
function takeCtx(): { ctx: CanvasRenderingContext2D; fake: Fake } {
  const ctx = document.createElement("canvas").getContext("2d") as unknown as CanvasRenderingContext2D;
  const fake = fakes[fakes.length - 1];
  return { ctx, fake };
}

function allCalls(): Call[] {
  return fakes.flatMap((f) => f.calls);
}

function drawCalls(calls: Call[]): Call[] {
  return calls.filter((c) => ["fill", "stroke", "drawImage", "fillRect"].includes(c.name));
}

function numericArgs(calls: Call[]): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  for (const c of calls) {
    for (const a of c.args) {
      if (typeof a === "number") out.push([c.name, a]);
    }
  }
  return out;
}

function expectAllNumericFinite(calls: Call[]): void {
  const bad = numericArgs(calls).filter(([, v]) => !Number.isFinite(v));
  expect(bad.slice(0, 8), `出现非有限数值：${bad.slice(0, 8).map(([n, v]) => `${n}(${v})`).join(", ")}`).toEqual([]);
}

function lastSet(fake: Fake, prop: string): unknown {
  for (let i = fake.sets.length - 1; i >= 0; i--) {
    if (fake.sets[i][0] === prop) return fake.sets[i][1];
  }
  return undefined;
}

/** 跑若干帧：推进 + 渲染，返回全部调用 */
function runFrames(scene: StarScene, frames: number, ctx: CanvasRenderingContext2D): Call[] {
  for (let i = 0; i < frames; i++) {
    stepScene(scene, 0.033, {
      pointer: { x: scene.width * (i / frames), y: scene.height * 0.5, strength: 1 },
    });
    renderScene(ctx, scene);
  }
  return allCalls();
}

beforeEach(() => {
  fakes = [];
  releaseRenderResources();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => {
    const f = createFake();
    fakes.push(f);
    return f.ctx as unknown as ReturnType<HTMLCanvasElement["getContext"]>;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  releaseRenderResources();
});

describe("starryFlow/render —— renderScene 绘制调用", () => {
  it("必须有 clearRect 与若干绘制调用", () => {
    const scene = createScene({ seed: 1, width: 1200, height: 800 });
    const { ctx, fake } = takeCtx();
    renderScene(ctx, scene);
    expect(fake.calls.some((c) => c.name === "clearRect")).toBe(true);
    expect(drawCalls(fake.calls).length).toBeGreaterThan(10);
    // 星星/星河/星尘逐个绘制：fill 调用数与粒子数同量级
    const fills = allCalls().filter((c) => c.name === "fill").length;
    expect(fills).toBeGreaterThan(250);
    expect(fills).toBeLessThan(2500);
  });

  it("所有传给 ctx 的数值参数都是有限数（不得出现 NaN/Infinity）——high", () => {
    const scene = createScene({ seed: 2, width: 1200, height: 800, quality: "high" });
    const { ctx } = takeCtx();
    renderScene(ctx, scene);
    const calls = runFrames(scene, 240, ctx); // 约 8 秒，覆盖流星/闪耀/指针
    expectAllNumericFinite(calls);
    expect(calls.length).toBeGreaterThan(5000);
  });

  it("所有传给 ctx 的数值参数都是有限数——static / medium / low 及多种尺寸", () => {
    for (const quality of ["static", "medium", "low"] as QualityLevel[]) {
      for (const [width, height] of [[1200, 800], [320, 200], [2560, 1440], [900, 1200]]) {
        const scene = createScene({ seed: 3, width, height, quality });
        const { ctx } = takeCtx();
        renderScene(ctx, scene);
        expectAllNumericFinite(allCalls());
        if (quality === "static") {
          renderScene(ctx, scene);
          expectAllNumericFinite(allCalls());
        } else {
          runFrames(scene, 90, ctx);
          expectAllNumericFinite(allCalls());
        }
      }
    }
  });

  it("渐变：色标位置在 [0,1] 内、颜色为合法 rgba 字符串", () => {
    const scene = createScene({ seed: 4, width: 1200, height: 800 });
    const { ctx } = takeCtx();
    const calls = runFrames(scene, 300, ctx);
    const stops = calls.filter((c) => c.name === "addColorStop");
    expect(stops.length).toBeGreaterThan(50);
    for (const c of stops) {
      const [offset, color] = c.args as [number, string];
      expect(Number.isFinite(offset)).toBe(true);
      expect(offset).toBeGreaterThanOrEqual(0);
      expect(offset).toBeLessThanOrEqual(1);
      expect(color).toMatch(/^rgba\(\d{1,3}, \d{1,3}, \d{1,3}, (0|1|0\.\d+)\)$/);
    }
    const grads = calls.filter((c) => c.name === "createLinearGradient" || c.name === "createRadialGradient");
    expect(grads.some((c) => c.name === "createLinearGradient")).toBe(true);
    expect(grads.some((c) => c.name === "createRadialGradient")).toBe(true);
  });

  it("线宽、透明度恒为正且不超上限", () => {
    const scene = createScene({ seed: 5, width: 1200, height: 800 });
    const { ctx } = takeCtx();
    const calls = runFrames(scene, 120, ctx);
    for (const c of calls) {
      if (c.name === "clearRect" || c.name === "setTransform" || c.name === "drawImage") continue;
      if (c.name === "arc") {
        const [x, y, r] = c.args as [number, number, number];
        expect(r).toBeGreaterThan(0);
        expect(r).toBeLessThan(600);
        expect(Math.abs(x)).toBeLessThan(scene.width * 4);
        expect(Math.abs(y)).toBeLessThan(scene.height * 4);
      }
    }
    for (const f of fakes) {
      for (const [prop, value] of f.sets) {
        if (prop === "lineWidth") {
          expect(value as number).toBeGreaterThan(0);
          expect(value as number).toBeLessThan(2000);
        }
        if (prop === "globalAlpha") {
          expect(value as number).toBeGreaterThan(0);
          expect(value as number).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("用 lighter 做加法发光，结束后恢复 source-over / globalAlpha=1", () => {
    const scene = createScene({ seed: 6, width: 1200, height: 800 });
    const { ctx, fake } = takeCtx();
    renderScene(ctx, scene);
    expect(fake.sets.some(([p, v]) => p === "globalCompositeOperation" && v === "lighter")).toBe(true);
    expect(lastSet(fake, "globalCompositeOperation")).toBe("source-over");
    for (const f of fakes) {
      expect(f.sets.some(([p, v]) => p === "globalCompositeOperation" && v === "lighter")).toBe(true);
    }
    runFrames(scene, 60, ctx);
    expect(lastSet(fake, "globalCompositeOperation")).toBe("source-over");
    expect(lastSet(fake, "globalAlpha")).toBe(1);
  });

  it("不使用 WebKit 不支持的 ctx.filter / roundRect，也不改写画布 DOM 以外的任何东西", () => {
    const scene = createScene({ seed: 7, width: 1200, height: 800 });
    const { ctx } = takeCtx();
    const calls = runFrames(scene, 120, ctx);
    expect(calls.some((c) => /filter|roundRect/i.test(c.name))).toBe(false);
    for (const f of fakes) {
      expect(f.sets.some(([p]) => p === "filter")).toBe(false);
    }
  });

  it("渲染是纯绘制：不修改场景", () => {
    const scene = createScene({ seed: 8, width: 1200, height: 800 });
    const { ctx } = takeCtx();
    stepScene(scene, 0.033);
    const before = JSON.stringify(scene);
    renderScene(ctx, scene);
    expect(JSON.stringify(scene)).toBe(before);
  });

  it("同一时刻 high 与 static 的绘制调用完全一致（确定性）", () => {
    // 每次测量都释放柔光缓冲并清空记录：这样三次渲染各自带一份全新的缓冲记录，逐调用可比
    const render = (quality: QualityLevel) => {
      releaseRenderResources();
      fakes = [];
      const { ctx } = takeCtx();
      renderScene(ctx, createScene({ seed: 9, width: 1000, height: 700, quality }));
      return JSON.stringify(allCalls());
    };
    const callsA = render("high");
    const callsB = render("static");
    expect(callsA).toBe(callsB);
    // 再渲染一次也一样（渲染内部无随帧累积的状态）
    expect(render("static")).toBe(callsB);
  });

  it("低质量比高质量绘制调用更少（降级确实省开销）", () => {
    const count = (quality: QualityLevel) => {
      fakes = [];
      const { ctx } = takeCtx();
      renderScene(ctx, createScene({ seed: 10, width: 1200, height: 800, quality }));
      return { strokes: allCalls().filter((c) => c.name === "stroke").length, fills: allCalls().filter((c) => c.name === "fill").length };
    };
    const high = count("high");
    const low = count("low");
    expect(low.strokes).toBeLessThan(high.strokes);
    expect(low.fills).toBeLessThan(high.fills);
  });

  it("指针光晕：有指针强度时才出现径向渐变", () => {
    const scene = createScene({ seed: 11, width: 1200, height: 800 });
    const { ctx } = takeCtx();
    const radialCount = () => allCalls().filter((c) => c.name === "createRadialGradient").length;
    renderScene(ctx, scene);
    expect(radialCount()).toBe(0); // 指针强度为 0：不画光晕
    stepScene(scene, 0.5, { pointer: { x: 600, y: 400, strength: 1 } });
    renderScene(ctx, scene);
    expect(radialCount()).toBeGreaterThan(0);
    // 指针置空：推进 6 秒（dt 被钳制到 0.1，需分步推进）后强度衰减到 0
    for (let i = 0; i < 60; i++) stepScene(scene, 0.1);
    expect(scene.pointer.strength).toBe(0);
    const before = radialCount();
    renderScene(ctx, scene);
    expect(radialCount()).toBe(before);
  });

  it("流星出现后才有流星尾迹的线性渐变", () => {
    const scene = createScene({ seed: 12, width: 1200, height: 800 });
    const linear = () => {
      // 释放柔光缓冲：让每次测量都把光带（画在缓冲里）与主画布的线性渐变一并计入
      releaseRenderResources();
      fakes = [];
      const { ctx } = takeCtx();
      renderScene(ctx, scene);
      return allCalls().filter((c) => c.name === "createLinearGradient").length;
    };
    const idle = linear();
    for (let i = 0; i < 400 && scene.meteors.length === 0; i++) stepScene(scene, 0.05);
    expect(scene.meteors.length).toBe(1);
    expect(linear()).toBeGreaterThan(idle);
  });

  it("零尺寸/异常场景不抛错、不产生 NaN", () => {
    const { ctx } = takeCtx();
    const scene = createScene({ seed: 13, width: 1200, height: 800 });
    scene.width = 0;
    scene.height = 0;
    expect(() => renderScene(ctx, scene)).not.toThrow();
    expectAllNumericFinite(allCalls());
  });

  it("离屏柔光缓冲：同一画布重复渲染只创建一次；release 后重建", () => {
    const scene = createScene({ seed: 14, width: 1200, height: 800 });
    const { ctx } = takeCtx();
    const created = () => fakes.length;
    renderScene(ctx, scene);
    expect(created()).toBe(2); // 主画布 + 柔光缓冲
    renderScene(ctx, scene);
    renderScene(ctx, scene);
    expect(created()).toBe(2); // 复用，不在循环里创建 DOM
    releaseRenderResources();
    renderScene(ctx, scene);
    expect(created()).toBe(3); // 释放后按需重建
  });

  it("非 DOM 环境（无 document）退化为直接绘制，仍然完整", () => {
    const scene = createScene({ seed: 15, width: 1200, height: 800 });
    const { ctx, fake } = takeCtx(); // 先取好主画布上下文，再抹掉 document
    vi.stubGlobal("document", undefined);
    const calls = runFrames(scene, 90, ctx);
    expectAllNumericFinite(calls);
    expect(fakes.length).toBe(1); // 没有创建离屏缓冲
    expect(fake.calls.some((c) => c.name === "stroke")).toBe(true); // 光带直接画在主画布上
    expect(fake.calls.some((c) => c.name === "drawImage")).toBe(false);
    expect(lastSet(fake, "globalCompositeOperation")).toBe("source-over");
  });

  it("离屏画布拿不到 2D 上下文时退化为直接绘制", () => {
    let n = 0;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => {
      n++;
      if (n > 1) return null; // 第二个画布（缓冲）失败
      const f = createFake();
      fakes.push(f);
      return f.ctx as unknown as ReturnType<HTMLCanvasElement["getContext"]>;
    });
    const scene = createScene({ seed: 16, width: 1200, height: 800 });
    const { ctx, fake } = takeCtx();
    const calls = runFrames(scene, 60, ctx);
    expectAllNumericFinite(calls);
    expect(fake.calls.some((c) => c.name === "stroke")).toBe(true);
    expect(fake.calls.some((c) => c.name === "drawImage")).toBe(false);
  });

  it("画面尺寸变化后缓冲按新尺寸工作", () => {
    const scene = createScene({ seed: 17, width: 800, height: 600 });
    const { ctx } = takeCtx();
    renderScene(ctx, scene);
    const small = createScene({ seed: 17, width: 3000, height: 1800 });
    renderScene(ctx, small);
    expectAllNumericFinite(allCalls());
    renderScene(ctx, scene);
    expectAllNumericFinite(allCalls());
  });
});
