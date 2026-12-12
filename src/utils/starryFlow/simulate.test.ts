import { describe, expect, it } from "vitest";
import {
  DUST_PUSH_DISTANCE,
  DUST_PUSH_RADIUS,
  GALAXY_BREATH_PERIOD,
  MAX_FLASHES,
  MAX_METEORS,
  MAX_STEP_DT,
  METEOR_ANGLE_DEG,
  METEOR_INTERVAL,
  STAR_WRAP_MARGIN,
  TAU,
  createScene,
  flashEnvelope,
  galaxyBrightness,
  meteorEnvelope,
  ribbonNodesAt,
  ribbonWavePos,
  settleScene,
  stepScene,
  type Flash,
  type Meteor,
  type SceneOptions,
  type SimInput,
  type StarEvent,
  type StarScene,
} from "./index";

const BASE: Pick<SceneOptions, "width" | "height"> = { width: 1200, height: 800 };

/** 以固定步长推进 seconds 秒，汇总所有事件 */
function advance(
  scene: StarScene,
  seconds: number,
  dt = 0.05,
  input?: SimInput,
): StarEvent[] {
  const events: StarEvent[] = [];
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) events.push(...stepScene(scene, dt, input));
  return events;
}

/** 推进直到生成一颗流星，返回它 */
function spawnMeteor(scene: StarScene): Meteor {
  for (let i = 0; i < 600; i++) {
    const ev = stepScene(scene, 0.05);
    if (ev.some((e) => e.type === "meteor-spawn")) {
      return scene.meteors[scene.meteors.length - 1];
    }
  }
  throw new Error("60 秒内没有流星生成");
}

/** 推进直到生成一次闪耀，返回它 */
function spawnFlash(scene: StarScene): Flash {
  for (let i = 0; i < 600; i++) {
    const ev = stepScene(scene, 0.05);
    if (ev.some((e) => e.type === "flash-spawn")) {
      return scene.flashes[scene.flashes.length - 1];
    }
  }
  throw new Error("30 秒内没有闪耀生成");
}

/** 把一颗星尘钉在指定点（去掉漂移与摆动），便于精确断言指针推开量 */
function pinDust(scene: StarScene, index: number, x: number, y: number) {
  const d = scene.dust[index];
  d.x = x;
  d.y = y;
  d.vx = 0;
  d.vy = 0;
  d.swayAmpX = 0;
  d.swayAmpY = 0;
  d.ox = 0;
  d.oy = 0;
  d.ovx = 0;
  d.ovy = 0;
  stepScene(scene, 0.01); // 刷新 sx/sy/px/py
  return d;
}

function displacement(s: { x: number; y: number }, x0: number, y0: number): number {
  return Math.hypot(s.x - x0, s.y - y0);
}

describe("starryFlow/simulate —— stepScene 时间推进", () => {
  it("推进场景时间", () => {
    const scene = createScene({ seed: 1, ...BASE });
    for (let i = 0; i < 10; i++) stepScene(scene, 0.016);
    expect(scene.time).toBeCloseTo(0.16, 9);
    expect(scene.time).toBeGreaterThan(0);
  });

  it("dt 钳制到 [0, 0.1]：切后台/卡顿后一次推进不会跳变", () => {
    const scene = createScene({ seed: 1, ...BASE });
    stepScene(scene, 5);
    expect(scene.time).toBe(MAX_STEP_DT);
    stepScene(scene, Infinity);
    expect(scene.time).toBeCloseTo(MAX_STEP_DT * 2, 12);
    stepScene(scene, -1);
    stepScene(scene, NaN);
    expect(scene.time).toBeCloseTo(MAX_STEP_DT * 2, 12);
  });

  it("static 质量：stepScene 不推进（保持静止一帧）", () => {
    const scene = createScene({ seed: 2, ...BASE, quality: "static" });
    const snapshot = JSON.parse(JSON.stringify(scene));
    const events = advance(scene, 5, 0.05, { pointer: { x: 600, y: 400, strength: 1 } });
    expect(events).toEqual([]);
    expect(scene).toEqual(snapshot);
    expect(scene.time).toBe(0);
    expect(scene.meteors).toEqual([]);
    expect(scene.flashes).toEqual([]);
  });

  it("无事件时返回空数组，且每次返回新数组（调用方可安全持有）", () => {
    const scene = createScene({ seed: 2, ...BASE });
    const a = stepScene(scene, 0.01);
    const b = stepScene(scene, 0.01);
    expect(a).toEqual([]);
    expect(a).not.toBe(b);
    a.push({ type: "meteor-spawn" }); // 调用方改动返回值不影响下一次结果
    expect(stepScene(scene, 0.01)).toEqual([]);
  });

  it("确定性：同 seed 同步进序列 → 场景与事件逐字段一致", () => {
    const mk = () => createScene({ seed: 33, width: 900, height: 600 });
    const a = mk();
    const b = mk();
    const ea: StarEvent[] = [];
    const eb: StarEvent[] = [];
    for (let i = 0; i < 500; i++) {
      const dt = 0.016 + (i % 7) * 0.012;
      const input: SimInput | undefined =
        i % 5 === 0 ? undefined : { pointer: { x: i * 1.7, y: i * 0.9, strength: (i % 4) / 3 } };
      ea.push(...stepScene(a, dt, input));
      eb.push(...stepScene(b, dt, input));
    }
    expect(a).toEqual(b);
    expect(ea).toEqual(eb);
    expect(ea.length).toBeGreaterThan(5);
  });
});

describe("starryFlow/simulate —— 星空三层视差漂移", () => {
  it("三层都按各自速度漂移，远层位移 < 中层 < 近层", () => {
    const scene = createScene({ seed: 3, ...BASE });
    const before = scene.stars.map((s) => [s.x, s.y] as const);
    advance(scene, 2, 0.1); // 2 秒（位移最多 ~13px，远小于回绕周期）
    const far: number[] = [];
    const mid: number[] = [];
    const near: number[] = [];
    scene.stars.forEach((s, i) => {
      const d = displacement(s, before[i][0], before[i][1]);
      (s.layer === 0 ? far : s.layer === 1 ? mid : near).push(d);
    });
    expect(Math.max(...far)).toBeGreaterThan(1.5);
    expect(Math.max(...far)).toBeLessThan(Math.min(...mid));
    expect(Math.max(...mid)).toBeLessThan(Math.min(...near));
    expect(Math.min(...near)).toBeGreaterThan(7);
  });

  it("整体朝右上（沿星河轴）缓慢漂移", () => {
    const scene = createScene({ seed: 4, ...BASE });
    advance(scene, 1, 0.1);
    for (const s of scene.stars) {
      // 累积位移被回绕影响，故直接校验速度向量
      expect(s.vx).toBeGreaterThan(0);
      expect(s.vy).toBeLessThan(0);
    }
  });

  it("越界时回绕（环形边界，不堆积、不丢失）", () => {
    const scene = createScene({ seed: 5, ...BASE });
    const star = scene.stars[0];
    const m = STAR_WRAP_MARGIN;
    star.x = scene.width + m - 0.001;
    star.y = 300;
    const vx = star.vx;
    advance(scene, 2, 0.1);
    expect(star.x).toBeGreaterThanOrEqual(-m);
    expect(star.x).toBeLessThanOrEqual(scene.width + m);
    expect(star.x).toBeLessThan(0); // 已绕回左边界外
    expect(star.x).toBeCloseTo(-m + vx * 2, 1);

    star.y = -m + 0.001;
    const vy = star.vy;
    advance(scene, 2, 0.1);
    expect(star.y).toBeGreaterThan(scene.height);
    expect(star.y).toBeLessThanOrEqual(scene.height + m);
    expect(star.y).toBeCloseTo(scene.height + m + vy * 2, 1);
  });

  it("长时间运行后所有星星仍在回绕范围内且数值有限", () => {
    const scene = createScene({ seed: 6, ...BASE });
    advance(scene, 120, 0.1);
    const m = STAR_WRAP_MARGIN;
    for (const s of scene.stars) {
      expect(Number.isFinite(s.x)).toBe(true);
      expect(s.x).toBeGreaterThanOrEqual(-m);
      expect(s.x).toBeLessThanOrEqual(scene.width + m);
      expect(s.y).toBeGreaterThanOrEqual(-m);
      expect(s.y).toBeLessThanOrEqual(scene.height + m);
      expect(s.alpha).toBeGreaterThanOrEqual(0);
      expect(s.alpha).toBeLessThanOrEqual(1);
      expect(s.scale).toBeGreaterThan(0.5);
      expect(s.scale).toBeLessThan(1.5);
    }
  });

  it("闪烁周期 2–6 秒、呼吸周期 6–14 秒，亮度随时间起伏", () => {
    const scene = createScene({ seed: 7, ...BASE });
    const alphas0 = scene.stars.map((s) => s.alpha);
    for (const s of scene.stars) {
      const twinkle = TAU / s.twinkleFreq;
      const breath = TAU / s.breathFreq;
      expect(twinkle).toBeGreaterThanOrEqual(2);
      expect(twinkle).toBeLessThanOrEqual(6);
      expect(breath).toBeGreaterThanOrEqual(6);
      expect(breath).toBeLessThanOrEqual(14);
    }
    let changed = 0;
    advance(scene, 1.3, 0.05);
    scene.stars.forEach((s, i) => {
      if (Math.abs(s.alpha - alphas0[i]) > 0.02) changed++;
    });
    expect(changed).toBeGreaterThan(scene.stars.length * 0.5);
  });
});

describe("starryFlow/simulate —— 星河流动", () => {
  it("星点沿星河方向流动：每颗按自身速度（3–9 px/s）沿轴推进", () => {
    const scene = createScene({ seed: 8, ...BASE });
    const g = scene.galaxy[0];
    g.s = 0; // 放在轴原点，避免回绕干扰
    const n0 = g.n;
    stepScene(scene, 0.1);
    expect(g.s).toBeCloseTo(g.speed * 0.1, 9);
    // 位移向量 = 速度 × 轴向单位向量
    expect(g.x - scene.band.cx).toBeCloseTo(g.s * scene.band.dirX + n0 * scene.band.normalX, 6);
    expect(g.y - scene.band.cy).toBeCloseTo(g.s * scene.band.dirY + n0 * scene.band.normalY, 6);
    // 流向右上方
    expect(g.x).toBeGreaterThan(scene.band.cx + n0 * scene.band.normalX);
    expect(g.y).toBeLessThan(scene.band.cy + n0 * scene.band.normalY);
  });

  it("星点飘出回绕范围后从另一端回来", () => {
    const scene = createScene({ seed: 9, ...BASE });
    const g = scene.galaxy[1];
    g.s = scene.band.halfLength - 0.01;
    stepScene(scene, 0.1);
    expect(g.s).toBeLessThan(0);
    expect(g.s).toBeGreaterThanOrEqual(-scene.band.halfLength);
  });

  it("较亮的星带短尾迹，暗星没有", () => {
    const scene = createScene({ seed: 10, ...BASE });
    const bright = scene.galaxy.filter((g) => g.brightness > 0.6);
    const dim = scene.galaxy.filter((g) => g.brightness < 0.3);
    expect(bright.length).toBeGreaterThan(3);
    expect(dim.length).toBeGreaterThan(10);
    for (const g of bright) expect(g.trail).toBeGreaterThan(0);
    for (const g of dim) expect(g.trail).toBe(0);
  });

  it("整体亮度约 24 秒周期性变化，范围有界", () => {
    expect(GALAXY_BREATH_PERIOD).toBe(24);
    expect(galaxyBrightness(0)).toBeCloseTo(galaxyBrightness(24), 12);
    expect(galaxyBrightness(7.3)).toBeCloseTo(galaxyBrightness(7.3 + 24), 12);
    let min = Infinity;
    let max = -Infinity;
    for (let t = 0; t < 24; t += 0.05) {
      const v = galaxyBrightness(t);
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    expect(min).toBeGreaterThanOrEqual(0.6);
    expect(max).toBeLessThanOrEqual(1);
    expect(max - min).toBeGreaterThan(0.2);
  });
});

describe("starryFlow/simulate —— 流星", () => {
  it("到达 nextMeteorAt 时生成并发出事件，之后排定下一次触发（间隔 2.5–6.5 秒）", () => {
    const scene = createScene({ seed: 11, ...BASE });
    expect(METEOR_INTERVAL).toEqual([2.5, 6.5]);
    let due = scene.nextMeteorAt;
    expect(due).toBeGreaterThan(0);
    let spawned = 0;
    for (let i = 0; i < 1600 && spawned < 9; i++) {
      const tBefore = scene.time;
      const ev = stepScene(scene, 0.05);
      if (ev.some((e) => e.type === "meteor-spawn")) {
        spawned++;
        expect(scene.meteors.length).toBeGreaterThanOrEqual(1);
        // 到点即触发：不早于、也不晚于一步
        expect(tBefore).toBeLessThan(due + 1e-9);
        expect(scene.time).toBeGreaterThanOrEqual(due - 1e-9);
        const interval = scene.nextMeteorAt - due;
        expect(interval).toBeGreaterThanOrEqual(2.5 - 1e-9);
        expect(interval).toBeLessThanOrEqual(6.5 + 1e-9);
        due = scene.nextMeteorAt;
      }
    }
    expect(spawned).toBe(9);
  });

  it("方向：朝左下 35°，速度向量 ∝ (−cos35°, +sin35°)", () => {
    const scene = createScene({ seed: 12, ...BASE });
    expect(METEOR_ANGLE_DEG).toBe(35);
    for (let k = 0; k < 4; k++) {
      const m = spawnMeteor(scene);
      const speed = Math.hypot(m.vx, m.vy);
      const rad = (35 * Math.PI) / 180;
      expect(m.vx).toBeCloseTo(-Math.cos(rad) * speed, 9);
      expect(m.vy).toBeCloseTo(Math.sin(rad) * speed, 9);
      expect(m.vx).toBeLessThan(0);
      expect(m.vy).toBeGreaterThan(0);
      expect(speed).toBeGreaterThan(300);
      expect(speed).toBeLessThan(1500);
      // 从画面右上区域出发
      expect(m.x).toBeGreaterThan(0);
      expect(m.x).toBeLessThan(scene.width * 1.3);
      expect(m.y).toBeGreaterThan(-scene.height * 0.2);
      expect(m.y).toBeLessThan(scene.height * 0.7);
      expect(m.length).toBeGreaterThan(40);
      expect(m.life).toBeGreaterThan(0.8);
      expect(m.life).toBeLessThan(4);
    }
  });

  it("同时最多 3 条：满额时到点也不生成", () => {
    expect(MAX_METEORS).toBe(3);
    const scene = createScene({ seed: 13, ...BASE });
    const proto = spawnMeteor(scene);
    scene.meteors.push({ ...proto }, { ...proto });
    scene.nextMeteorAt = scene.time;
    const ev = stepScene(scene, 0.05);
    expect(scene.meteors.length).toBe(MAX_METEORS);
    expect(ev.some((e) => e.type === "meteor-spawn")).toBe(false);
    expect(scene.nextMeteorAt).toBeGreaterThan(scene.time); // 稍后重试
  });

  it("长时间运行流星/闪耀数量始终不超上限", () => {
    const scene = createScene({ seed: 14, width: 2560, height: 1440 });
    let maxMeteors = 0;
    let maxFlashes = 0;
    for (let i = 0; i < 2400; i++) {
      stepScene(scene, 0.05); // 2 分钟
      maxMeteors = Math.max(maxMeteors, scene.meteors.length);
      maxFlashes = Math.max(maxFlashes, scene.flashes.length);
    }
    expect(maxMeteors).toBeLessThanOrEqual(MAX_METEORS);
    expect(maxMeteors).toBeGreaterThanOrEqual(1);
    expect(maxFlashes).toBeLessThanOrEqual(MAX_FLASHES);
    expect(maxFlashes).toBeGreaterThanOrEqual(1);
  });

  it("超过最长寿命即移除", () => {
    const scene = createScene({ seed: 15, ...BASE });
    const m = spawnMeteor(scene);
    m.age = m.life;
    stepScene(scene, 0.01);
    expect(scene.meteors).not.toContain(m);
  });

  it("飞出画面即移除；仍在画面内则保留", () => {
    const scene = createScene({ seed: 16, ...BASE });
    const m = spawnMeteor(scene);
    m.x = 600;
    m.y = 300;
    stepScene(scene, 0.01);
    expect(scene.meteors).toContain(m);

    const m2 = spawnMeteor(scene);
    m2.x = -5000; // 亮头与尾迹都已在画面左外
    m2.y = 300;
    stepScene(scene, 0.01);
    expect(scene.meteors).not.toContain(m2);

    const m3 = spawnMeteor(scene);
    m3.x = 600;
    m3.y = 5000; // 已在画面下方之外
    stepScene(scene, 0.01);
    expect(scene.meteors).not.toContain(m3);
  });

  it("生命周期包络：前 12% 淡入 → 下落 → 末段 25% 淡出", () => {
    const scene = createScene({ seed: 17, ...BASE });
    const m = spawnMeteor(scene);
    m.age = m.life * 0.001;
    stepScene(scene, 0.0001);
    expect(m.alpha).toBeLessThan(0.05); // 刚生成：接近透明
    m.age = m.life * 0.5;
    stepScene(scene, 0.0001);
    expect(m.alpha).toBeGreaterThan(0.95); // 中段：接近峰值
    m.age = m.life * 0.99;
    stepScene(scene, 0.0001);
    expect(m.alpha).toBeLessThan(0.05); // 末段：淡出
    expect(scene.meteors).toContain(m);

    // 纯函数：边界、单调性与非法输入
    for (const bad of [0, 1, -0.5, 1.5, NaN, Infinity]) expect(meteorEnvelope(bad)).toBe(0);
    expect(meteorEnvelope(0.12)).toBeCloseTo(1, 9);
    expect(meteorEnvelope(0.5)).toBe(1);
    expect(meteorEnvelope(0.75)).toBeCloseTo(1, 9);
    expect(meteorEnvelope(0.06)).toBeGreaterThan(0.3);
    expect(meteorEnvelope(0.06)).toBeLessThan(0.7);
    expect(meteorEnvelope(0.875)).toBeGreaterThan(0.3);
    expect(meteorEnvelope(0.875)).toBeLessThan(0.7);
    let prev = 0;
    for (let p = 0; p <= 0.12; p += 0.005) {
      expect(meteorEnvelope(p)).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = meteorEnvelope(p);
    }
    prev = 1;
    for (let p = 0.75; p <= 1; p += 0.005) {
      expect(meteorEnvelope(p)).toBeLessThanOrEqual(prev + 1e-12);
      prev = meteorEnvelope(p);
    }
  });

  it("流星对象走对象池：消亡后的对象被下一条复用（循环内不分配）", () => {
    const scene = createScene({ seed: 18, ...BASE });
    const first = spawnMeteor(scene);
    for (let i = 0; i < 200 && scene.meteors.includes(first); i++) stepScene(scene, 0.05);
    expect(scene.meteors).not.toContain(first);
    const second = spawnMeteor(scene);
    expect(second).toBe(first);
  });
});

describe("starryFlow/simulate —— 星光闪耀（四芒星闪）", () => {
  it("会生成也会消亡，寿命 0.9–1.4 秒，先放大再消失", () => {
    const scene = createScene({ seed: 19, ...BASE });
    const f = spawnFlash(scene);
    expect(f.life).toBeGreaterThanOrEqual(0.9 - 1e-9);
    expect(f.life).toBeLessThanOrEqual(1.4 + 1e-9);
    expect(f.alpha).toBeLessThan(0.6); // 刚出现：还在放大
    const s0 = f.s;
    f.age = f.life * 0.3;
    stepScene(scene, 0.05);
    expect(f.scale).toBeGreaterThan(0.85);
    expect(f.alpha).toBeGreaterThan(0.8);
    // 跟随星河流向移动
    expect(f.s - s0).toBeCloseTo(f.speed * 0.05, 9);
    f.age = f.life * 0.97;
    stepScene(scene, 0.0001);
    expect(f.alpha).toBeLessThan(0.2);
    for (let i = 0; i < 100 && scene.flashes.includes(f); i++) stepScene(scene, 0.05);
    expect(scene.flashes).not.toContain(f);
  });

  it("闪耀位置落在星河带内、且在画面附近", () => {
    const scene = createScene({ seed: 20, ...BASE });
    for (let k = 0; k < 12; k++) {
      const f = spawnFlash(scene);
      expect(Math.abs(f.n)).toBeLessThanOrEqual(scene.band.spread * 4);
      expect(f.x).toBeGreaterThan(-40);
      expect(f.x).toBeLessThan(scene.width + 40);
      expect(f.y).toBeGreaterThan(-40);
      expect(f.y).toBeLessThan(scene.height + 40);
      expect(f.size).toBeGreaterThan(6);
    }
  });

  it("闪耀对象走对象池", () => {
    const scene = createScene({ seed: 22, ...BASE });
    const first = spawnFlash(scene);
    for (let i = 0; i < 100 && scene.flashes.includes(first); i++) stepScene(scene, 0.05);
    expect(scene.flashes).not.toContain(first);
    expect(spawnFlash(scene)).toBe(first);
  });

  it("flashEnvelope：0 → 峰值(约 30%) → 0", () => {
    for (const bad of [0, 1, -1, 2, NaN]) expect(flashEnvelope(bad)).toBe(0);
    expect(flashEnvelope(0.3)).toBeCloseTo(1, 9);
    expect(flashEnvelope(0.05)).toBeGreaterThan(0.2);
    expect(flashEnvelope(0.05)).toBeLessThan(0.8);
    expect(flashEnvelope(0.95)).toBeLessThan(0.1);
    expect(flashEnvelope(0.7)).toBeGreaterThan(flashEnvelope(0.95));
  });
});

describe("starryFlow/simulate —— 极光流心光带", () => {
  it("每条光带都有互不相同的变形周期（12–25s）与亮头传播周期（8–18s），相位错开", () => {
    const scene = createScene({ seed: 23, ...BASE });
    const rs = scene.ribbons;
    expect(rs.length).toBe(5);
    expect(new Set(rs.map((r) => r.period)).size).toBe(rs.length);
    expect(new Set(rs.map((r) => r.wavePeriod)).size).toBe(rs.length);
    expect(new Set(rs.map((r) => r.wavePhase)).size).toBe(rs.length);
    for (const r of rs) {
      expect(r.period).toBeGreaterThanOrEqual(12);
      expect(r.period).toBeLessThanOrEqual(25);
      expect(r.wavePeriod).toBeGreaterThanOrEqual(8);
      expect(r.wavePeriod).toBeLessThanOrEqual(18);
      expect(r.wavePhase).toBeGreaterThanOrEqual(0);
      expect(r.wavePhase).toBeLessThan(1);
      expect(r.sigma).toBeGreaterThan(8);
    }
    // 只剩 3 条时（medium/low）依然互不相同
    const medium = createScene({ seed: 23, ...BASE, quality: "medium" });
    expect(new Set(medium.ribbons.map((r) => r.period)).size).toBe(3);
  });

  it("控制点随时间周期性变化：t 与 t+period 相等", () => {
    const scene = createScene({ seed: 24, ...BASE });
    for (const r of scene.ribbons) {
      for (const t of [0, 0.37, 5.5, 13.2, 40.06]) {
        const a = ribbonNodesAt(r, t);
        const b = ribbonNodesAt(r, t + r.period);
        const c = ribbonNodesAt(r, t + r.period * 3);
        expect(a.length).toBe(r.nodes.length);
        a.forEach((p, i) => {
          expect(p.u).toBeCloseTo(b[i].u, 8);
          expect(p.v).toBeCloseTo(b[i].v, 8);
          expect(p.u).toBeCloseTo(c[i].u, 8);
          expect(p.v).toBeCloseTo(c[i].v, 8);
        });
      }
    }
  });

  it("控制点确实在连续变形（不同时刻不同、各光带形态不同）", () => {
    const scene = createScene({ seed: 25, ...BASE });
    for (const r of scene.ribbons) {
      const a = ribbonNodesAt(r, 0);
      let moved = 0;
      for (const t of [1, 2, 3, 4, 6]) {
        const b = ribbonNodesAt(r, t);
        moved = Math.max(
          moved,
          ...b.map((p, i) => Math.hypot(p.u - a[i].u, p.v - a[i].v)),
        );
      }
      expect(moved).toBeGreaterThan(0.02); // 归一化坐标下的明显位移
    }
    const n0 = ribbonNodesAt(scene.ribbons[0], 4);
    const n1 = ribbonNodesAt(scene.ribbons[1], 4);
    expect(n0.some((p, i) => Math.abs(p.v - n1[i].v) > 0.1)).toBe(true);
  });

  it("控制点各自按不同周期做正弦摆动（周期皆为光带周期的整数分之一）", () => {
    const scene = createScene({ seed: 26, ...BASE });
    for (const r of scene.ribbons) {
      const orders = new Set<number>();
      for (const n of r.nodes) {
        for (const freq of [n.freqU, n.freqV]) {
          const order = (freq * r.period) / TAU;
          expect(Number.isInteger(Math.round(order))).toBe(true);
          expect(order).toBeGreaterThan(0.5);
          expect(order).toBeLessThan(4.5);
          orders.add(Math.round(order));
        }
        expect(n.ampU).toBeGreaterThan(0);
        expect(n.ampV).toBeGreaterThan(0);
      }
      expect(orders.size).toBeGreaterThanOrEqual(2);
    }
  });

  it("副丝（第二层）同样随光带周期循环", () => {
    const scene = createScene({ seed: 27, ...BASE });
    for (const r of scene.ribbons) {
      for (const t of [0, 2.5, 9.1]) {
        const a = ribbonNodesAt(r, t, undefined, "filament");
        const b = ribbonNodesAt(r, t + r.period, undefined, "filament");
        a.forEach((p, i) => {
          expect(p.u).toBeCloseTo(b[i].u, 8);
          expect(p.v).toBeCloseTo(b[i].v, 8);
        });
      }
    }
  });

  it("2.0 交错银河：光带轴向角交错（−33°…+9°）、部分亮头反向传播", () => {
    const scene = createScene({ seed: 23, ...BASE });
    const angles = scene.ribbons.map((r) => (r.angle / Math.PI) * 180);
    expect(Math.min(...angles)).toBeLessThan(-25);
    expect(Math.max(...angles)).toBeGreaterThan(0);
    // 亮头方向至少有一条反向；反向的 wavePos 随时间递减（考虑 0–1 回绕）
    const reversed = scene.ribbons.filter((r) => r.waveDir === -1);
    expect(reversed.length).toBeGreaterThanOrEqual(1);
    for (const r of reversed) {
      const a = ribbonWavePos(r, 10);
      const b = ribbonWavePos(r, 10.5);
      const delta = (((b - a) % 1) + 1) % 1;
      expect(delta).toBeGreaterThan(0.5); // 反向：0–1 环上走「负方向」
    }
    // 正向的照旧递增
    const forward = scene.ribbons.find((r) => (r.waveDir ?? 1) === 1)!;
    const a = ribbonWavePos(forward, 10);
    const b = ribbonWavePos(forward, 10.5);
    const delta = (((b - a) % 1) + 1) % 1;
    expect(delta).toBeLessThan(0.5);
  });

  it("stepScene 推进像素控制点；亮头沿光带方向（左下 → 右上）传播", () => {
    const scene = createScene({ seed: 28, ...BASE });
    // 选一条接下来 0.5 秒内不会回绕的光带
    const r = scene.ribbons.find((x) => ribbonWavePos(x, 0.5) > ribbonWavePos(x, 0))!;
    expect(r).toBeTruthy();
    const p0 = r.points.slice();
    const f0 = r.filamentPoints.slice();
    const w0 = r.wavePos;
    expect(w0).toBeCloseTo(ribbonWavePos(r, 0), 9);
    advance(scene, 0.5, 0.05);
    expect(r.points).not.toEqual(p0);
    expect(r.filamentPoints).not.toEqual(f0);
    expect(r.wavePos).toBeGreaterThan(w0);
    expect(r.wavePos).toBeCloseTo(ribbonWavePos(r, 0.5), 9);
    // 8–18 秒走完一趟后回到起点（周期性）
    expect(ribbonWavePos(r, r.wavePeriod)).toBeCloseTo(ribbonWavePos(r, 0), 9);
  });
});

describe("starryFlow/simulate —— 星尘与指针交互", () => {
  it("指针附近的星尘被推开（远离指针），位移不超过上限", () => {
    const scene = createScene({ seed: 29, ...BASE });
    const d = pinDust(scene, 0, 600, 400);
    const rx = d.x + d.sx;
    const ry = d.y + d.sy;
    advance(scene, 1, 0.02, { pointer: { x: rx - 24, y: ry, strength: 1 } });
    const dist = Math.hypot(d.ox, d.oy);
    expect(dist).toBeGreaterThan(DUST_PUSH_DISTANCE * 0.4);
    expect(dist).toBeLessThanOrEqual(DUST_PUSH_DISTANCE + 0.5);
    // 远离指针（指针在左侧 → 向右推开）
    expect(d.ox).toBeGreaterThan(0);
    expect(Math.abs(d.oy)).toBeLessThan(d.ox);
    // 绘制位置 = 基准 + 摆动 + 位移
    expect(d.px).toBeCloseTo(d.x + d.sx + d.ox, 9);
    expect(d.py).toBeCloseTo(d.y + d.sy + d.oy, 9);
  });

  it("位移随距离衰减；超出影响半径的星尘完全不受影响", () => {
    const scene = createScene({ seed: 30, ...BASE });
    const d = pinDust(scene, 0, 600, 400);
    const rx = d.x + d.sx;
    const ry = d.y + d.sy;
    const pushes: number[] = [];
    for (const gap of [20, 60, 100, 126]) {
      d.ox = 0;
      d.oy = 0;
      d.ovx = 0;
      d.ovy = 0;
      advance(scene, 1, 0.02, { pointer: { x: rx - gap, y: ry, strength: 1 } });
      pushes.push(Math.hypot(d.ox, d.oy));
    }
    expect(pushes[0]).toBeGreaterThan(pushes[1]);
    expect(pushes[1]).toBeGreaterThan(pushes[2]);
    expect(pushes[2]).toBeGreaterThan(pushes[3]);
    expect(pushes[3]).toBeLessThan(0.1);

    // 距离超过半径：位移严格为 0
    const far = pinDust(scene, 1, 60, 60);
    advance(scene, 1, 0.02, { pointer: { x: 600, y: 400, strength: 1 } });
    expect(Math.hypot(far.x + far.sx - 600, far.y + far.sy - 400)).toBeGreaterThan(DUST_PUSH_RADIUS);
    expect(far.ox).toBe(0);
    expect(far.oy).toBe(0);
  });

  it("strength = 0 时无位移", () => {
    const scene = createScene({ seed: 31, ...BASE });
    const d = pinDust(scene, 0, 600, 400);
    advance(scene, 1, 0.02, { pointer: { x: d.x + d.sx - 24, y: d.y + d.sy, strength: 0 } });
    expect(d.ox).toBe(0);
    expect(d.oy).toBe(0);
    // 超出 [0,1] 的 strength 被钳制，不会产生异常位移
    advance(scene, 1, 0.02, { pointer: { x: d.x + d.sx - 24, y: d.y + d.sy, strength: 50 } });
    expect(Math.hypot(d.ox, d.oy)).toBeLessThanOrEqual(DUST_PUSH_DISTANCE + 0.5);
    expect(Number.isFinite(d.ox)).toBe(true);
  });

  it("指针为 null（离开/淡出）时位移回弹衰减到 0", () => {
    const scene = createScene({ seed: 32, ...BASE });
    const d = pinDust(scene, 0, 600, 400);
    advance(scene, 1, 0.02, { pointer: { x: d.x + d.sx - 24, y: d.y + d.sy, strength: 1 } });
    expect(Math.hypot(d.ox, d.oy)).toBeGreaterThan(DUST_PUSH_DISTANCE * 0.4);
    advance(scene, 3, 0.02);
    expect(Math.abs(d.ox)).toBeLessThan(0.05);
    expect(Math.abs(d.oy)).toBeLessThan(0.05);
    expect(scene.pointer.strength).toBe(0);
  });

  it("指针强度缓入缓出（光晕不会突变）", () => {
    const scene = createScene({ seed: 33, ...BASE });
    stepScene(scene, 0.016, { pointer: { x: 100, y: 100, strength: 1 } });
    expect(scene.pointer.strength).toBeGreaterThan(0.05);
    expect(scene.pointer.strength).toBeLessThan(0.9); // 一步之内不会直接跳到 1
    expect(scene.pointer.x).toBe(100);
    expect(scene.pointer.y).toBe(100);
    advance(scene, 0.5, 0.016, { pointer: { x: 100, y: 100, strength: 1 } });
    expect(scene.pointer.strength).toBeGreaterThan(0.95);
    stepScene(scene, 0.016); // 置空
    expect(scene.pointer.strength).toBeGreaterThan(0.5); // 不会瞬间消失
    expect(scene.pointer.strength).toBeLessThan(1);
  });

  it("星尘缓慢漂移与摆动（10–30 秒时间尺度），且始终有界", () => {
    const scene = createScene({ seed: 34, ...BASE });
    const d = scene.dust[3];
    d.x = 600;
    d.y = 400;
    const pxPeriod = TAU / d.swayFreqX;
    const pyPeriod = TAU / d.swayFreqY;
    for (const p of [pxPeriod, pyPeriod]) {
      expect(p).toBeGreaterThanOrEqual(10);
      expect(p).toBeLessThanOrEqual(30);
    }
    advance(scene, 10, 0.05);
    // 漂移速度 0.8–3 px/s × 10s
    expect(Math.hypot(d.x - 600, d.y - 400)).toBeGreaterThan(6);
    expect(Math.hypot(d.x - 600, d.y - 400)).toBeLessThan(35);
    let maxSway = 0;
    for (let i = 0; i < 1200; i++) {
      stepScene(scene, 0.05); // 再走 60 秒
      maxSway = Math.max(maxSway, Math.abs(d.sx), Math.abs(d.sy));
      expect(Math.abs(d.sx)).toBeLessThanOrEqual(d.swayAmpX + 1e-9);
      expect(Math.abs(d.sy)).toBeLessThanOrEqual(d.swayAmpY + 1e-9);
      expect(d.px).toBeCloseTo(d.x + d.sx, 9);
      expect(d.py).toBeCloseTo(d.y + d.sy, 9);
      expect(d.x).toBeGreaterThanOrEqual(0);
      expect(d.x).toBeLessThanOrEqual(scene.width);
      expect(d.y).toBeGreaterThanOrEqual(0);
      expect(d.y).toBeLessThanOrEqual(scene.height);
    }
    expect(maxSway).toBeGreaterThan(3);
  });
});

describe("starryFlow/simulate —— settleScene 冻结前的清理", () => {
  it("清掉进行中的流星与闪耀（静态帧里不留定格的划痕），其余不变", () => {
    const scene = createScene({ seed: 35, ...BASE });
    spawnMeteor(scene);
    spawnFlash(scene);
    expect(scene.meteors.length).toBeGreaterThan(0);
    expect(scene.flashes.length).toBeGreaterThan(0);
    const starsBefore = JSON.parse(JSON.stringify(scene.stars));
    const t = scene.time;
    settleScene(scene);
    expect(scene.meteors).toEqual([]);
    expect(scene.flashes).toEqual([]);
    expect(scene.stars).toEqual(starsBefore);
    expect(scene.time).toBe(t);
    // 之后仍可正常继续
    advance(scene, 1);
    expect(scene.time).toBeCloseTo(t + 1, 6);
  });
});
