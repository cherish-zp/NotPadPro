/**
 * 圣手捕影流光皮肤 — 参数锁定测试。
 *
 * 锁定思路与捕影侧 Tests/mac_tool_proTests/SkinBackdropPlanTests.swift 一致：
 * SKIN_SPECS 的全部数值必须与 Swift 源 SkinBackdropPlan.swift L215–518 逐字一致，
 * 任何参数漂移（调色、时长、轨道、遮罩）都会在这里红掉。
 */
import { describe, it, expect } from "vitest";
import { SKIN_SPECS } from "./skinPlans";
import { SKIN_THEME_IDS, type SkinBackdropSpec, type SkinBlob } from "./types";

/** 解析 "rgba(r,g,b,a)" 为四元组 */
function rgbaParts(s: string): [number, number, number, number] {
  const m = s.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/);
  if (!m) throw new Error(`颜色不是 rgba(r,g,b,a) 形式: ${s}`);
  return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
}

/** 流星数量（decoration 可能缺失 / 非 meteors） */
function meteorCount(spec: SkinBackdropSpec): number {
  return spec.decoration?.type === "meteors" ? spec.decoration.meteors.length : 0;
}

describe("SKIN_SPECS 目录完整性", () => {
  it("9 个皮肤 ID 全部存在，key 集合与 SKIN_THEME_IDS 完全一致", () => {
    const keys = Object.keys(SKIN_SPECS);
    expect(keys).toHaveLength(SKIN_THEME_IDS.length);
    expect([...keys].sort()).toEqual([...SKIN_THEME_IDS].sort());
    for (const id of SKIN_THEME_IDS) {
      expect(SKIN_SPECS[id], `皮肤 ${id} 缺失`).toBeDefined();
    }
  });

  it("每套皮肤底渐变都是两色", () => {
    for (const id of SKIN_THEME_IDS) {
      expect(SKIN_SPECS[id].baseColors, `皮肤 ${id} 底渐变`).toHaveLength(2);
    }
  });
});

describe("aurora（默认皮肤）规格完备", () => {
  const spec = SKIN_SPECS.aurora;

  it("底渐变 = rgba(2,7,5,1) → rgba(4,16,11,1)", () => {
    expect(rgbaParts(spec.baseColors[0]).slice(0, 3)).toEqual([2, 7, 5]);
    expect(rgbaParts(spec.baseColors[0])[3]).toBe(1);
    expect(rgbaParts(spec.baseColors[1]).slice(0, 3)).toEqual([4, 16, 11]);
    expect(rgbaParts(spec.baseColors[1])[3]).toBe(1);
  });

  it("恰好 3 个 blob，主光斑 rgba(56,219,112,0.62) 带 midColor rgba(26,153,107,0.3)@0.45", () => {
    expect(spec.blobs).toHaveLength(3);
    const b1 = spec.blobs[0];
    expect(rgbaParts(b1.innerColor)).toEqual([56, 219, 112, 0.62]);
    expect(rgbaParts(b1.midColor!)).toEqual([26, 153, 107, 0.3]);
    expect(b1.midLocation).toBe(0.45);
  });

  it("主光斑公转/呼吸参数锁定（orbit 0.1/0.07 @13s、radius 0.62、squash 0.62、toScale 1.1）", () => {
    const b1 = spec.blobs[0];
    expect(b1.center).toEqual([0.58, 0.4]);
    expect(b1.orbitRadius).toEqual([0.1, 0.07]);
    expect(b1.orbitPeriod).toBe(13);
    expect(b1.orbitPhase).toBe(0.8);
    expect(b1.radius).toBe(0.62);
    expect(b1.squash).toBe(0.62);
    expect(b1.toScale).toBe(1.1);
    expect(b1.period).toBe(11);
    expect(b1.phase).toBe(3);
    expect(b1.opacityRange).toEqual([0.5, 0.85]);
    expect(b1.rotationAmplitude).toBe(0.12);
  });

  it("blob2 反向公转（orbitDirection −1）、blob3 无摇摆", () => {
    expect(spec.blobs[1].orbitDirection).toBe(-1);
    expect(spec.blobs[1].rotationAmplitude).toBe(-0.1);
    expect(spec.blobs[2].rotationAmplitude).toBeUndefined();
    expect(rgbaParts(spec.blobs[2].innerColor)).toEqual([92, 235, 140, 0.3]);
  });
});

describe("prismaticFlow（幻彩流光）参数锁定", () => {
  const spec = SKIN_SPECS.prismaticFlow;

  it("底渐变 = #080716 → #0b0f22", () => {
    expect(rgbaParts(spec.baseColors[0]).slice(0, 3)).toEqual([8, 7, 22]);
    expect(rgbaParts(spec.baseColors[1]).slice(0, 3)).toEqual([11, 15, 34]);
  });

  it("6 个 blob：3 静态光晕 + 3 流光团，流光团 inField+blendScreen+isFlow 且公转 28/36/44s", () => {
    expect(spec.blobs).toHaveLength(6);
    const halos = spec.blobs.filter((b) => !b.isFlow);
    const flows = spec.blobs.filter((b) => b.isFlow);
    expect(halos).toHaveLength(3);
    expect(flows).toHaveLength(3);
    expect(flows.map((b) => b.orbitPeriod)).toEqual([28, 36, 44]);
    for (const f of flows) {
      expect(f.inField).toBe(true);
      expect(f.blendScreen).toBe(true);
    }
    // 第三团反向
    expect(flows[2].orbitDirection).toBe(-1);
  });

  it("流光团（isFlow）innerColor alpha 逐字锁定 [0.42, 0.4, 0.2]", () => {
    const flows = spec.blobs.filter((b) => b.isFlow);
    expect(flows.map((b) => rgbaParts(b.innerColor)[3])).toEqual([0.42, 0.4, 0.2]);
    // 恒定透明度：opacityRange 上下相等且与 alpha 一致
    expect(flows.map((b) => b.opacityRange)).toEqual([
      [0.42, 0.42],
      [0.4, 0.4],
      [0.2, 0.2],
    ]);
  });

  it("spectrum 环：scaleY [0.88,1.03,0.86]、maskStops [0.15,0.35,0.52,0.71]、alpha 0.96", () => {
    expect(spec.rings).toHaveLength(2);
    const spectrum = spec.rings![0];
    expect(spectrum.scaleY).toEqual([0.88, 1.03, 0.86]);
    expect(spectrum.maskStops).toEqual([0.15, 0.35, 0.52, 0.71]);
    expect(spectrum.alpha).toBe(0.96);
    expect(spectrum.startAngleDegrees).toBe(32);
    expect(spectrum.innerRadius).toBe(0.16);
    expect(spectrum.outerRadius).toBe(0.56);
    expect(spectrum.rotationDegrees).toEqual([-22, 12, 46]);
    expect(spectrum.scaleX).toEqual([1.06, 0.95, 1.08]);
    expect(spectrum.translations).toEqual([
      [0, 0],
      [-0.02, 0.03],
      [0.01, -0.02],
    ]);
    expect(spectrum.period).toBe(16);
    expect(spectrum.blendScreen).toBeUndefined();
  });

  it("spectrum 环 conic 8 色闭环（末位 = 首位 #10e2ff）", () => {
    const colors = spec.rings![0].conicColors;
    expect(colors).toHaveLength(8);
    expect(colors[0]).toBe("#10e2ff");
    expect(colors[7]).toBe(colors[0]);
  });

  it("ribbon 环：maskStops [0.49,0.54,0.59,0.65]、blendScreen、period 12 phase 4", () => {
    const ring = spec.rings![1];
    expect(ring.maskStops).toEqual([0.49, 0.54, 0.59, 0.65]);
    expect(ring.blendScreen).toBe(true);
    expect(ring.startAngleDegrees).toBe(194);
    expect(ring.innerRadius).toBe(0.46);
    expect(ring.outerRadius).toBe(0.62);
    expect(ring.alpha).toBe(1);
    expect(ring.rotationDegrees).toEqual([-30, 16]);
    expect(ring.scaleX).toEqual([1.08, 0.94]);
    expect(ring.scaleY).toEqual([0.74, 0.92]);
    expect(ring.translations).toEqual([
      [0, 0],
      [0.05, -0.03],
    ]);
    expect(ring.period).toBe(12);
    expect(ring.phase).toBe(4);
  });

  it("fieldMask inner 0.40 / fade 0.32；vignette 5 段 [0.55,0.42,0.15,0,0.6]", () => {
    expect(spec.fieldMask).toEqual({ inner: 0.4, fade: 0.32 });
    expect(spec.vignette).toEqual([0.55, 0.42, 0.15, 0.0, 0.6]);
  });

  it("rotatingPalettes 6 套、每套 3 色，首套 = 流光团同源色", () => {
    expect(spec.rotatingPalettes).toHaveLength(6);
    for (const palette of spec.rotatingPalettes!) {
      expect(palette.colors).toHaveLength(3);
    }
    expect(spec.rotatingPalettes![0].colors).toEqual([
      "rgba(139,119,225,0.42)",
      "rgba(96,151,228,0.4)",
      "rgba(236,150,255,0.2)",
    ]);
  });

  it("3 条稀疏流星：angle −28、length 0.11、flight 窗口 0.01→0.04、cycle 29/37/43", () => {
    const meteors = spec.decoration?.type === "meteors" ? spec.decoration.meteors : [];
    expect(meteors).toHaveLength(3);
    expect(meteors.map((m) => [m.startX, m.startY])).toEqual([
      [0.28, 0.86],
      [0.17, 0.62],
      [0.48, 0.91],
    ]);
    for (const m of meteors) {
      expect(m.angleDegrees).toBe(-28);
      expect(m.length).toBe(0.11);
      expect(m.flightStart).toBe(0.01);
      expect(m.flightEnd).toBe(0.04);
    }
    expect(meteors.map((m) => m.cycle)).toEqual([29, 37, 43]);
    expect(meteors.map((m) => m.delay)).toEqual([4, 15, 26]);
  });
});

describe("ribbon（丝带）唯一亮色底", () => {
  const spec = SKIN_SPECS.ribbon;

  it("底渐变首色 rgba(230,102,173,1) → rgba(184,82,217,1)", () => {
    expect(rgbaParts(spec.baseColors[0])).toEqual([230, 102, 173, 1]);
    expect(rgbaParts(spec.baseColors[1])).toEqual([184, 82, 217, 1]);
    // 全目录唯一亮色底（其余皮肤首色均为暗色）
    for (const id of SKIN_THEME_IDS) {
      if (id === "ribbon") continue;
      const [r] = rgbaParts(SKIN_SPECS[id].baseColors[0]);
      expect(r, `皮肤 ${id} 不应是亮色底`).toBeLessThan(128);
    }
  });

  it("blob1 摆幅 0.4rad、blob2 摆幅 −0.3rad 且反向公转", () => {
    expect(spec.blobs).toHaveLength(2);
    expect(spec.blobs[0].rotationAmplitude).toBe(0.4);
    expect(rgbaParts(spec.blobs[0].innerColor)).toEqual([255, 217, 235, 0.6]);
    expect(spec.blobs[1].rotationAmplitude).toBe(-0.3);
    expect(spec.blobs[1].orbitDirection).toBe(-1);
  });

  it("皮肤级 ribbon 环不存在（rings 为空，丝带环只属于 prismaticFlow）", () => {
    expect(spec.rings ?? []).toHaveLength(0);
  });
});

describe("meteor（流星雨）6 条错峰", () => {
  const spec = SKIN_SPECS.meteor;

  it("6 条流星、全部 angle −22，起止点逐字锁定", () => {
    const meteors = spec.decoration?.type === "meteors" ? spec.decoration.meteors : [];
    expect(meteors).toHaveLength(6);
    for (const m of meteors) {
      expect(m.angleDegrees).toBe(-22);
    }
    expect(meteors.map((m) => [m.startX, m.startY, m.length, m.cycle, m.delay])).toEqual([
      [0.82, 0.86, 0.12, 8.7, 4.2],
      [0.94, 0.62, 0.1, 10.9, 2.4],
      [0.54, 0.9, 0.13, 13.1, 9.2],
      [0.72, 0.32, 0.1, 9.7, 6.8],
      [0.4, 0.74, 0.11, 14.3, 4.1],
      [0.92, 0.42, 0.1, 11.9, 8.6],
    ]);
  });

  it("微光 blob rgba(77,92,166,0.2) 公转 20s", () => {
    expect(spec.blobs).toHaveLength(1);
    expect(rgbaParts(spec.blobs[0].innerColor)).toEqual([77, 92, 166, 0.2]);
    expect(spec.blobs[0].orbitPeriod).toBe(20);
  });
});

describe("grid / stardust 装饰层", () => {
  it("grid：decoration type = grid、lineColor rgba(140,107,255,0.3)、spacing 0.07", () => {
    const spec = SKIN_SPECS.grid;
    expect(spec.decoration?.type).toBe("grid");
    if (spec.decoration?.type === "grid") {
      expect(rgbaParts(spec.decoration.lineColor)).toEqual([140, 107, 255, 0.3]);
      expect(spec.decoration.spacing).toBe(0.07);
    }
    expect(spec.blobs).toHaveLength(2);
  });

  it("stardust：20 颗星、暖白点 rgba(245,242,255,0.9)、紫晕辉光 rgba(168,148,255,0.35)", () => {
    const spec = SKIN_SPECS.stardust;
    expect(spec.decoration?.type).toBe("stars");
    if (spec.decoration?.type === "stars") {
      const field = spec.decoration.field;
      expect(field.count).toBe(20);
      expect(rgbaParts(field.color)).toEqual([245, 242, 255, 0.9]);
      expect(rgbaParts(field.glowColor)).toEqual([168, 148, 255, 0.35]);
      expect(field.durationRange).toEqual([8, 11.5]);
      expect(field.drift).toEqual([0.02, 0.03]);
    }
  });
});

describe("wave 纵向大轨道起伏感", () => {
  it("blob1 orbitPeriod === 9 且纵向轨道 0.12 > 横向 0.04", () => {
    const b1 = SKIN_SPECS.wave.blobs[0];
    expect(b1.orbitPeriod).toBe(9);
    expect(b1.orbitRadius![1]).toBe(0.12);
    expect(b1.orbitRadius![0]).toBe(0.04);
    expect(rgbaParts(b1.innerColor)).toEqual([26, 216, 255, 0.55]);
    expect(rgbaParts(b1.midColor!)).toEqual([39, 98, 255, 0.4]);
  });

  it("3 个 blob、blob2 反向公转", () => {
    expect(SKIN_SPECS.wave.blobs).toHaveLength(3);
    expect(SKIN_SPECS.wave.blobs[1].orbitDirection).toBe(-1);
  });
});

describe("calm / gradient 静态参数抽查", () => {
  it("calm 底 rgba(5,5,7,1)→rgba(10,8,18,1)，品红光斑 rgba(199,26,140,0.55) 摆幅 0.14", () => {
    const spec = SKIN_SPECS.calm;
    expect(rgbaParts(spec.baseColors[0]).slice(0, 3)).toEqual([5, 5, 7]);
    expect(rgbaParts(spec.baseColors[1]).slice(0, 3)).toEqual([10, 8, 18]);
    expect(spec.blobs).toHaveLength(2);
    expect(rgbaParts(spec.blobs[0].innerColor)).toEqual([199, 26, 140, 0.55]);
    expect(spec.blobs[0].rotationAmplitude).toBe(0.14);
    expect(spec.blobs[0].orbitPeriod).toBe(22);
    expect(spec.blobs[1].orbitDirection).toBe(-1);
    expect(spec.blobs[1].rotationAmplitude).toBe(-0.1);
  });

  it("gradient 暖色底 + 主光斑 toScale 0.88（收缩呼吸）", () => {
    const spec = SKIN_SPECS.gradient;
    expect(rgbaParts(spec.baseColors[0]).slice(0, 3)).toEqual([41, 13, 20]);
    expect(rgbaParts(spec.baseColors[1]).slice(0, 3)).toEqual([71, 28, 28]);
    expect(rgbaParts(spec.blobs[0].innerColor)).toEqual([255, 133, 40, 0.5]);
    expect(rgbaParts(spec.blobs[0].midColor!)).toEqual([255, 36, 126, 0.4]);
    expect(spec.blobs[0].toScale).toBe(0.88);
    expect(spec.blobs[0].midLocation).toBeUndefined(); // 默认 0.33
  });
});

describe("无装饰皮肤的 decoration 契约", () => {
  it("calm / aurora / gradient / ribbon / wave 无 decoration（或 type none）", () => {
    for (const id of ["calm", "aurora", "gradient", "ribbon", "wave"] as const) {
      const decoration = SKIN_SPECS[id].decoration;
      const ok = decoration === undefined || decoration.type === "none";
      expect(ok, `皮肤 ${id} 不应有装饰层`).toBe(true);
    }
  });

  it("calm / aurora / gradient / ribbon / wave 无环、无调色板轮换、无 fieldMask", () => {
    for (const id of ["calm", "aurora", "gradient", "ribbon", "wave"] as const) {
      const spec = SKIN_SPECS[id];
      expect(spec.rings ?? [], `皮肤 ${id} rings`).toHaveLength(0);
      expect(spec.rotatingPalettes, `皮肤 ${id} rotatingPalettes`).toBeUndefined();
      expect(spec.fieldMask, `皮肤 ${id} fieldMask`).toBeUndefined();
      expect(spec.vignette, `皮肤 ${id} vignette`).toBeUndefined();
    }
  });
});

describe("性能契约（与 Swift 同款上限）", () => {
  it.each(SKIN_THEME_IDS)("皮肤 %s：blobs ≤ 6、rings ≤ 2、meteors ≤ 6", (id) => {
    const spec = SKIN_SPECS[id];
    expect(spec.blobs.length).toBeLessThanOrEqual(6);
    expect((spec.rings ?? []).length).toBeLessThanOrEqual(2);
    expect(meteorCount(spec)).toBeLessThanOrEqual(6);
  });

  it("所有 blob radius ≤ 0.75、公转半径 |x| ≤ 0.35 且 |y| ≤ 0.35", () => {
    for (const id of SKIN_THEME_IDS) {
      for (const blob of SKIN_SPECS[id].blobs as SkinBlob[]) {
        expect(blob.radius, `皮肤 ${id} blob radius`).toBeLessThanOrEqual(0.75);
        const orbit = blob.orbitRadius ?? [0, 0];
        expect(Math.abs(orbit[0]), `皮肤 ${id} orbitRadius.x`).toBeLessThanOrEqual(0.35);
        expect(Math.abs(orbit[1]), `皮肤 ${id} orbitRadius.y`).toBeLessThanOrEqual(0.35);
      }
    }
  });

  it("所有呼吸时长 period > 0、公转周期 orbitPeriod > 0", () => {
    for (const id of SKIN_THEME_IDS) {
      for (const blob of SKIN_SPECS[id].blobs) {
        expect(blob.period ?? 0).toBeGreaterThan(0);
        if (blob.orbitPeriod !== undefined) {
          expect(blob.orbitPeriod).toBeGreaterThan(0);
        }
      }
    }
  });
});
