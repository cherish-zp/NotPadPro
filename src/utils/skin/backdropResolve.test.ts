import { describe, expect, it, vi } from "vitest";
import { resolveBackdropSkin, type BackdropSkin } from "./backdropResolve";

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
