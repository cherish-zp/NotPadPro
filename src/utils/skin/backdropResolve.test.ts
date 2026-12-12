import { describe, expect, it, vi } from "vitest";
import { resolveBackdropLayers, resolveBackdropSkin, type BackdropSkin } from "./backdropResolve";

/** 可复现的伪随机：依序返回 [0,1) 序列 */
function seqRng(...values: number[]) {
  let i = 0;
  return () => values[i++ % values.length] ?? 0;
}

describe("resolveBackdropSkin（继承模式 / 随机 / 指定皮肤）", () => {
  it("inherit：捕影返回具体皮肤 → 原样继承（背景统一）", () => {
    expect(resolveBackdropSkin("inherit", "prismaticFlow")).toBe("prismaticFlow");
    expect(resolveBackdropSkin("inherit", "aurora")).toBe("aurora");
  });

  it("inherit：捕影选择随机 → 编辑器也随机掷一次", () => {
    // 0.95 → 9 个 id 中取最后一个（meteor）
    expect(resolveBackdropSkin("inherit", "random", () => 0.95)).toBe("meteor");
    // 0 → 第一个（calm）
    expect(resolveBackdropSkin("inherit", "random", () => 0)).toBe("calm");
  });

  it("inherit：捕影未安装/未设置（null）→ 回落默认 aurora（极光）", () => {
    expect(resolveBackdropSkin("inherit", null)).toBe("aurora");
  });

  it("random：每次打开随机掷一次（不依赖继承）", () => {
    // 0.5×9=4.5 → floor 4 → 第 5 个 id（ribbon）
    expect(resolveBackdropSkin("random", null, () => 0.5)).toBe("ribbon");
    expect(resolveBackdropSkin("random", "calm", () => 0)).toBe("calm");
  });

  it("指定皮肤：白名单内原样生效", () => {
    expect(resolveBackdropSkin("wave", null)).toBe("wave");
    expect(resolveBackdropSkin("stardust", "prismaticFlow")).toBe("stardust");
  });

  it("非法值（白名单外）→ 回落 aurora（防旧数据/手改 localStorage）", () => {
    expect(resolveBackdropSkin("hack" as BackdropSkin, null)).toBe("aurora");
    expect(resolveBackdropSkin(undefined as never, null)).toBe("aurora");
  });

  it("none：关闭流光背景 → 返回 null（回落 pink 渐变/主题底色）", () => {
    expect(resolveBackdropSkin("none", "prismaticFlow")).toBe(null);
    expect(resolveBackdropSkin("none", null)).toBe(null);
  });

  it("随机取值：floor(rng × 9) 落在 9 个 id 内（边界安全）", () => {
    const rng = vi.fn(() => 0.9999999);
    const id = resolveBackdropSkin("random", null, rng);
    expect(["calm", "aurora", "prismaticFlow", "gradient", "ribbon", "wave", "grid", "stardust", "meteor"]).toContain(id);
  });
});

describe("resolveBackdropLayers（背景层组合：2.0 纯星空原则）", () => {
  it("星夜流心皮肤 = 纯星空：无论 backdropSkin 选了什么（none / inherit / 具体皮肤），都不叠加流光层", () => {
    for (const backdropSkin of ["none", "inherit", "meteor", "stardust"] as const) {
      expect(
        resolveBackdropLayers({ skin: "starryFlow", backdropSkin, inherited: "aurora" })
      ).toEqual({ starry: true, flowing: null, tint: false });
    }
  });

  it("星夜流心皮肤 + random：不消费随机数（背景与随机无关）", () => {
    const rng = vi.fn(() => {
      throw new Error("星夜流心不应掷随机");
    });
    expect(
      resolveBackdropLayers({ skin: "starryFlow", backdropSkin: "random", inherited: null, rng })
    ).toEqual({ starry: true, flowing: null, tint: false });
  });

  it("默认 / 少女粉皮肤：不渲染星空层，流光背景独立呈现（保持原行为）", () => {
    expect(
      resolveBackdropLayers({ skin: "default", backdropSkin: "meteor", inherited: null })
    ).toEqual({ starry: false, flowing: "meteor", tint: false });
    expect(
      resolveBackdropLayers({ skin: "pink", backdropSkin: "none", inherited: null })
    ).toEqual({ starry: false, flowing: null, tint: false });
    expect(
      resolveBackdropLayers({ skin: "default", backdropSkin: "inherit", inherited: null })
    ).toEqual({ starry: false, flowing: "aurora", tint: false });
  });

  it("背景图优先：设了背景图后星空与流光都不渲染", () => {
    expect(
      resolveBackdropLayers({ skin: "starryFlow", backdropSkin: "meteor", inherited: null, hasImage: true })
    ).toEqual({ starry: false, flowing: null, tint: false });
  });
});
