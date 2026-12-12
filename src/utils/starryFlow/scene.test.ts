import { describe, expect, it } from "vitest";
import {
  DEFAULT_SEED,
  GALAXY_ANGLE_DEG,
  STAR_WRAP_MARGIN,
  createScene,
  resizeScene,
  stepScene,
  type QualityLevel,
  type StarScene,
} from "./index";

/** 递归收集场景里的所有数值（场景是纯数据，便于整体校验） */
function collectNumbers(value: unknown, path: string, out: Array<[string, number]>): void {
  if (typeof value === "number") {
    out.push([path, value]);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => collectNumbers(v, `${path}[${i}]`, out));
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      collectNumbers(v, `${path}.${k}`, out);
    }
  }
}

function numbersOf(scene: StarScene): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  collectNumbers(scene, "scene", out);
  return out;
}

function expectAllFinite(scene: StarScene): void {
  const bad = numbersOf(scene).filter(([, v]) => !Number.isFinite(v));
  expect(bad, `非有限数值：${bad.slice(0, 5).map(([p, v]) => `${p}=${v}`).join(", ")}`).toEqual([]);
}

function layerCount(scene: StarScene, layer: number): number {
  return scene.stars.filter((s) => s.layer === layer).length;
}

const BASE = { width: 1200, height: 800 };

describe("starryFlow/scene —— createScene 场景构建", () => {
  it("各质量等级数量正确（1200×800 基准面积）", () => {
    const expected: Record<QualityLevel, [number, number, number, number]> = {
      high: [130, 150, 50, 5],
      medium: [90, 100, 30, 3],
      low: [60, 60, 16, 3],
      static: [130, 150, 50, 5],
    };
    for (const q of ["high", "medium", "low", "static"] as QualityLevel[]) {
      const scene = createScene({ seed: 11, ...BASE, quality: q });
      expect(
        [scene.stars.length, scene.galaxy.length, scene.dust.length, scene.ribbons.length],
        `质量 ${q}`,
      ).toEqual(expected[q]);
      expect(scene.quality).toBe(q);
    }
  });

  it("三层景深比例正确：远 70 / 中 40 / 近 20（high、static）", () => {
    for (const q of ["high", "static"] as QualityLevel[]) {
      const scene = createScene({ seed: 3, ...BASE, quality: q });
      expect(layerCount(scene, 0)).toBe(70);
      expect(layerCount(scene, 1)).toBe(40);
      expect(layerCount(scene, 2)).toBe(20);
    }
    // 其它等级保持「远 > 中 > 近」的比例关系
    for (const q of ["medium", "low"] as QualityLevel[]) {
      const scene = createScene({ seed: 3, ...BASE, quality: q });
      const far = layerCount(scene, 0);
      const mid = layerCount(scene, 1);
      const near = layerCount(scene, 2);
      expect(far).toBeGreaterThan(mid);
      expect(mid).toBeGreaterThan(near);
      expect(near).toBeGreaterThan(0);
      expect(far + mid + near).toBe(scene.stars.length);
    }
  });

  it("同 seed 同尺寸：两次生成逐字段完全相等（确定性）", () => {
    for (const q of ["high", "medium", "low", "static"] as QualityLevel[]) {
      const a = createScene({ seed: 42, ...BASE, quality: q });
      const b = createScene({ seed: 42, ...BASE, quality: q });
      expect(a).toEqual(b);
      expect(a).toStrictEqual(b);
    }
  });

  it("场景是纯数据：可 JSON 往返、不含函数", () => {
    const scene = createScene({ seed: 9, ...BASE });
    expect(JSON.parse(JSON.stringify(scene))).toEqual(scene);
    const hasFunction = Object.values(scene).some((v) => typeof v === "function");
    expect(hasFunction).toBe(false);
  });

  it("不同 seed / 不同尺寸 / 不同质量 生成不同场景", () => {
    const a = createScene({ seed: 1, ...BASE });
    expect(createScene({ seed: 2, ...BASE })).not.toEqual(a);
    expect(createScene({ seed: 1, width: 1000, height: 700 })).not.toEqual(a);
    expect(createScene({ seed: 1, ...BASE, quality: "low" })).not.toEqual(a);
  });

  it("默认 seed 与默认质量", () => {
    const scene = createScene({ width: 800, height: 600 });
    expect(scene.seed).toBe(DEFAULT_SEED);
    expect(scene.quality).toBe("high");
    expect(scene.width).toBe(800);
    expect(scene.height).toBe(600);
    expect(scene.time).toBe(0);
  });

  it("初始状态：无流星/闪耀，但已排定首次触发时间，派生量已就绪（可直接渲染）", () => {
    const scene = createScene({ seed: 5, ...BASE });
    expect(scene.meteors).toEqual([]);
    expect(scene.flashes).toEqual([]);
    expect(scene.nextMeteorAt).toBeGreaterThan(0);
    expect(scene.nextFlashAt).toBeGreaterThan(0);
    for (const s of scene.stars) {
      expect(s.alpha).toBeGreaterThan(0);
      expect(s.alpha).toBeLessThanOrEqual(1);
      expect(s.scale).toBeGreaterThan(0.5);
      expect(s.scale).toBeLessThan(1.5);
    }
    for (const g of scene.galaxy) {
      expect(Number.isFinite(g.x)).toBe(true);
      expect(Number.isFinite(g.y)).toBe(true);
      expect(g.alpha).toBeGreaterThanOrEqual(0);
      expect(g.alpha).toBeLessThanOrEqual(1);
    }
    for (const d of scene.dust) {
      expect(Number.isFinite(d.px)).toBe(true);
      expect(Number.isFinite(d.py)).toBe(true);
    }
    for (const r of scene.ribbons) {
      expect(r.points.length).toBe(r.nodes.length * 2);
      expect(r.filamentPoints.length).toBe(r.filament.length * 2);
    }
  });

  it("所有数值有限，坐标在合理范围内（允许带 margin 的越界）", () => {
    for (const q of ["high", "medium", "low", "static"] as QualityLevel[]) {
      const scene = createScene({ seed: 8, ...BASE, quality: q });
      expectAllFinite(scene);
      const m = STAR_WRAP_MARGIN;
      for (const s of scene.stars) {
        expect(s.x).toBeGreaterThanOrEqual(-m);
        expect(s.x).toBeLessThanOrEqual(scene.width + m);
        expect(s.y).toBeGreaterThanOrEqual(-m);
        expect(s.y).toBeLessThanOrEqual(scene.height + m);
        expect([0, 1, 2]).toContain(s.layer);
      }
      for (const g of scene.galaxy) {
        expect(Math.abs(g.s)).toBeLessThanOrEqual(scene.band.halfLength);
        expect(Math.abs(g.n)).toBeLessThanOrEqual(scene.band.spread * 5);
        expect(g.speed).toBeGreaterThanOrEqual(3);
        expect(g.speed).toBeLessThanOrEqual(9);
      }
      for (const d of scene.dust) {
        expect(d.x).toBeGreaterThanOrEqual(0);
        expect(d.x).toBeLessThanOrEqual(scene.width);
        expect(d.y).toBeGreaterThanOrEqual(0);
        expect(d.y).toBeLessThanOrEqual(scene.height);
        expect(d.ox).toBe(0);
        expect(d.oy).toBe(0);
      }
      for (const r of scene.ribbons) {
        for (const n of r.nodes) {
          expect(Math.abs(n.u)).toBeLessThanOrEqual(2);
          expect(Math.abs(n.v)).toBeLessThanOrEqual(2);
        }
        for (const v of r.points) {
          expect(Math.abs(v)).toBeLessThanOrEqual(scene.width + scene.height);
        }
      }
    }
  });

  it("数量按面积比缩放并钳制在 [0.5, 1.6]（光带数不随面积变化）", () => {
    const small = createScene({ seed: 2, width: 600, height: 400 });
    expect(small.stars.length).toBe(65);
    expect(small.galaxy.length).toBe(75);
    expect(small.dust.length).toBe(25);
    expect(small.ribbons.length).toBe(5);

    const big = createScene({ seed: 2, width: 2400, height: 1600 });
    expect(big.stars.length).toBe(208);
    expect(big.galaxy.length).toBe(240);
    expect(big.dust.length).toBe(80);
    expect(big.ribbons.length).toBe(5);

    // 1.5 倍基准面积（1800×800）→ 未触顶，按 ×1.5 缩放
    const mid = createScene({ seed: 2, width: 1800, height: 800 });
    expect(mid.stars.length).toBe(195);
    expect(mid.galaxy.length).toBe(225);
    expect(mid.dust.length).toBe(75);

    // 2 倍基准面积 → 钳到 ×1.6，而不是 ×2
    const double = createScene({ seed: 2, width: 1800, height: 1066.6667 });
    expect(double.stars.length).toBe(208);
  });

  it("星河带几何：约 −14°（左下 → 右上），方向向量为单位向量", () => {
    const scene = createScene({ seed: 1, ...BASE });
    const band = scene.band;
    expect(band.angleDeg).toBeCloseTo(GALAXY_ANGLE_DEG, 6);
    expect(band.angleDeg).toBeCloseTo(-14, 6);
    expect(band.angle).toBeCloseTo(-14 * (Math.PI / 180), 9);
    // 指向右上：x 分量为正、y 分量为负（屏幕 y 轴向下）
    expect(band.dirX).toBeGreaterThan(0.9);
    expect(band.dirY).toBeLessThan(0);
    expect(Math.hypot(band.dirX, band.dirY)).toBeCloseTo(1, 9);
    expect(Math.hypot(band.normalX, band.normalY)).toBeCloseTo(1, 9);
    expect(band.dirX * band.normalX + band.dirY * band.normalY).toBeCloseTo(0, 9);
    // 原点在画布中心
    expect(band.cx).toBe(600);
    expect(band.cy).toBe(400);
    // 回绕半长必须覆盖屏幕在轴向上的投影（保证回绕点在画面外）
    const proj = 600 * band.dirX + 400 * -band.dirY;
    expect(band.halfLength).toBeGreaterThan(proj);
    expect(band.halfLength).toBeLessThan(proj * 1.5);
  });

  it("降级重建保持前缀稳定：同 seed 下 low 的星河/星尘是 high 的前缀（降级时不重排）", () => {
    const high = createScene({ seed: 21, ...BASE, quality: "high" });
    const low = createScene({ seed: 21, ...BASE, quality: "low" });
    expect(low.galaxy).toEqual(high.galaxy.slice(0, low.galaxy.length));
    expect(low.dust).toEqual(high.dust.slice(0, low.dust.length));
    expect(low.ribbons.slice(0, 3).map((r) => r.nodes)).toEqual(high.ribbons.slice(0, 3).map((r) => r.nodes));
    // 星空按层各自独立取随机数：每一层都是 high 同层的前缀
    for (const layer of [0, 1, 2]) {
      const lo = low.stars.filter((s) => s.layer === layer);
      const hi = high.stars.filter((s) => s.layer === layer);
      expect(lo).toEqual(hi.slice(0, lo.length));
    }
  });
});

describe("starryFlow/scene —— resizeScene 尺寸自适应", () => {
  it("数量不变、尺寸更新、星河带角度仍约 −14°、数值有限", () => {
    const scene = createScene({ seed: 4, ...BASE });
    const before = {
      stars: scene.stars.length,
      galaxy: scene.galaxy.length,
      dust: scene.dust.length,
      ribbons: scene.ribbons.length,
    };
    resizeScene(scene, 1800, 600);
    expect(scene.width).toBe(1800);
    expect(scene.height).toBe(600);
    expect({
      stars: scene.stars.length,
      galaxy: scene.galaxy.length,
      dust: scene.dust.length,
      ribbons: scene.ribbons.length,
    }).toEqual(before);
    expect(scene.band.angleDeg).toBeCloseTo(-14, 6);
    expect(scene.band.cx).toBe(900);
    expect(scene.band.cy).toBe(300);
    expectAllFinite(scene);
    for (const s of scene.stars) {
      expect(s.x).toBeGreaterThanOrEqual(-STAR_WRAP_MARGIN);
      expect(s.x).toBeLessThanOrEqual(scene.width + STAR_WRAP_MARGIN);
      expect(s.y).toBeGreaterThanOrEqual(-STAR_WRAP_MARGIN);
      expect(s.y).toBeLessThanOrEqual(scene.height + STAR_WRAP_MARGIN);
    }
    for (const d of scene.dust) {
      expect(d.x).toBeGreaterThanOrEqual(0);
      expect(d.x).toBeLessThanOrEqual(scene.width);
      expect(d.y).toBeGreaterThanOrEqual(0);
      expect(d.y).toBeLessThanOrEqual(scene.height);
    }
    for (const g of scene.galaxy) {
      expect(Math.abs(g.s)).toBeLessThanOrEqual(scene.band.halfLength);
    }
    // 场景时间不受 resize 影响
    expect(scene.time).toBe(0);
  });

  it("位置按比例重映射", () => {
    const scene = createScene({ seed: 6, width: 1000, height: 500 });
    const star = scene.stars[0];
    star.x = 500; // 水平居中
    star.y = 250; // 垂直居中
    const dust = scene.dust[0];
    dust.x = 250;
    dust.y = 100;
    const gal = scene.galaxy[0];
    gal.n = 0;
    const s0 = gal.s;
    const oldHalf = scene.band.halfLength;
    const oldSpread = scene.band.spread;
    resizeScene(scene, 2000, 1000);
    expect(star.x).toBeCloseTo(1000, 6);
    expect(star.y).toBeCloseTo(500, 6);
    expect(dust.x).toBeCloseTo(500, 6);
    expect(dust.y).toBeCloseTo(200, 6);
    // 星河沿轴坐标按带的半长等比缩放（回绕范围随尺寸变化）
    expect(gal.s / s0).toBeCloseTo(scene.band.halfLength / oldHalf, 6);
    expect(scene.band.spread).toBeCloseTo(oldSpread * 2, 6);
  });

  it("resize 后可继续推进与回绕，长时间运行数值仍有限", () => {
    const scene = createScene({ seed: 7, width: 1400, height: 900 });
    resizeScene(scene, 640, 480);
    for (let i = 0; i < 600; i++) stepScene(scene, 0.05); // 30 秒
    expectAllFinite(scene);
    expect(scene.time).toBeCloseTo(30, 6);
  });

  it("多次 resize（含回到原尺寸）不产生 NaN，且尺寸不变时幂等", () => {
    const scene = createScene({ seed: 10, ...BASE });
    const snapshot = JSON.parse(JSON.stringify(scene));
    resizeScene(scene, 1200, 800); // 同尺寸：不应有任何变化
    expect(JSON.parse(JSON.stringify(scene))).toEqual(snapshot);
    for (const [w, h] of [[300, 200], [3840, 2160], [100, 900], [1200, 800]]) {
      resizeScene(scene, w, h);
      expectAllFinite(scene);
      expect(scene.width).toBe(w);
      expect(scene.height).toBe(h);
    }
  });

  it("畸形尺寸不会产生 NaN", () => {
    const scene = createScene({ seed: 10, ...BASE });
    resizeScene(scene, 0, 0);
    expectAllFinite(scene);
    resizeScene(scene, NaN, Infinity);
    expectAllFinite(scene);
    const odd = createScene({ seed: 1, width: NaN, height: -5 });
    expectAllFinite(odd);
    expect(odd.width).toBeGreaterThan(0);
    expect(odd.height).toBeGreaterThan(0);
  });
});
