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

describe("resolveBackdropLayers（背景层组合：星空层 + 流光星云层）", () => {
  it("星夜流心皮肤：星空层始终渲染；backdropSkin=none 时不叠加流光（纯星夜流心）", () => {
    expect(
      resolveBackdropLayers({ skin: "starryFlow", backdropSkin: "none", inherited: null })
    ).toEqual({ starry: true, flowing: null, tint: false });
  });

  it("星夜流心皮肤 + 指定流光（meteor）：星空照常显示，流光只作星云着色层叠加", () => {
    expect(
      resolveBackdropLayers({ skin: "starryFlow", backdropSkin: "meteor", inherited: "aurora" })
    ).toEqual({ starry: true, flowing: "meteor", tint: true });
  });

  it("星夜流心皮肤 + inherit：跟随捕影皮肤作星云层（未安装回落 aurora）", () => {
    expect(
      resolveBackdropLayers({ skin: "starryFlow", backdropSkin: "inherit", inherited: null })
    ).toEqual({ starry: true, flowing: "aurora", tint: true });
    expect(
      resolveBackdropLayers({ skin: "starryFlow", backdropSkin: "inherit", inherited: "wave" })
    ).toEqual({ starry: true, flowing: "wave", tint: true });
  });

  it("星夜流心皮肤 + random：星云层按注入的 rng 随机解析", () => {
    expect(
      resolveBackdropLayers({ skin: "starryFlow", backdropSkin: "random", inherited: null, rng: () => 0.5 })
    ).toEqual({ starry: true, flowing: "ribbon", tint: true });
  });

  it("默认 / 少女粉皮肤：不渲染星空层，流光背景独立呈现（保持原行为）", () => {
    expect(
      resolveBackdropLayers({ skin: "default", backdropSkin: "meteor", inherited: null })
    ).toEqual({ starry: false, flowing: "meteor", tint: false });
    expect(
      resolveBackdropLayers({ skin: "pink", backdropSkin: "none", inherited: null })
    ).toEqual({ starry: false, flowing: null, tint: false });
  });

  it("背景图优先：设了背景图后星空与流光都不渲染", () => {
    expect(
      resolveBackdropLayers({ skin: "starryFlow", backdropSkin: "meteor", inherited: null, hasImage: true })
    ).toEqual({ starry: false, flowing: null, tint: false });
  });
});
