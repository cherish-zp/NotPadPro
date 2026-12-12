import type { SkinThemeID } from "./types";
import { SKIN_THEME_IDS } from "./types";
import type { InheritedSkin } from "./skinInheritance";

/**
 * backdropSkin 取值解析：
 * - "inherit"（继承模式，默认）：跟随圣手捕影当前皮肤（背景统一）；
 *   捕影未安装/未设置 → 回落默认 aurora；捕影选随机 → 编辑器同样随机
 * - "random"：每次打开随机
 * - "none"：关闭流光背景（null → 回落 pink 渐变/主题底色）
 * - 具体 SkinThemeID：白名单内直接生效
 *
 * rng 注入以便单测；生产传 Math.random。
 */
export type BackdropSkin = "inherit" | "random" | "none" | SkinThemeID;

const FALLBACK: SkinThemeID = "aurora";

function pickRandom(rng: () => number): SkinThemeID {
  const idx = Math.min(SKIN_THEME_IDS.length - 1, Math.floor(rng() * SKIN_THEME_IDS.length));
  return SKIN_THEME_IDS[idx];
}

export function resolveBackdropSkin(
  mode: BackdropSkin,
  inherited: InheritedSkin | null,
  rng: () => number = Math.random
): SkinThemeID | null {
  if (mode === "none") return null;
  if (mode === "inherit") {
    if (inherited === null) return FALLBACK;
    if (inherited === "random") return pickRandom(rng);
    return inherited;
  }
  if (mode === "random") return pickRandom(rng);
  if ((SKIN_THEME_IDS as readonly string[]).includes(mode)) return mode;
  // 旧数据/手改 localStorage 的非法值：回落默认
  return FALLBACK;
}

/** 背景层组合的输入：皮肤、流光背景取值、捕影继承结果、是否设了背景图 */
export interface BackdropLayersInput {
  skin: string;
  backdropSkin: BackdropSkin;
  inherited: InheritedSkin | null;
  /** 设了背景图：图片铺满全窗，其余背景层全部让位 */
  hasImage?: boolean;
  /** 注入以便单测；生产用 Math.random */
  rng?: () => number;
}

/**
 * 背景层组合结果：
 * - starry：是否渲染星夜流心星空层（星空 / 星河 / 星尘 / 流星 / 极光流心）
 * - flowing：独立呈现的流光皮肤（null = 不渲染；星夜流心皮肤下恒为 null）
 * - tint：保留字段（2.0 已移除着色层，恒为 false）
 */
export interface BackdropLayers {
  starry: boolean;
  flowing: SkinThemeID | null;
  tint: boolean;
}

/**
 * 决定窗口背景由哪几层组成。
 *
 * 星夜流心 2.0 的第一原则是「一个窗口、一张连续的星空」：只要皮肤是 starryFlow，
 * 背景就是纯星空（一张宇宙渐变 + 一块全窗 Canvas），不再叠加任何流光着色层——
 * 捕影流光的光斑（如「星尘」的靛紫）在窗口内分布不均，是「左右像两个主题」的最大来源。
 * backdropSkin 的取值原样保留在设置里，切回默认 / 少女粉皮肤时继续生效。
 */
export function resolveBackdropLayers({
  skin,
  backdropSkin,
  inherited,
  hasImage = false,
  rng = Math.random,
}: BackdropLayersInput): BackdropLayers {
  if (hasImage) return { starry: false, flowing: null, tint: false };
  if (skin === "starryFlow") return { starry: true, flowing: null, tint: false };
  return { starry: false, flowing: resolveBackdropSkin(backdropSkin, inherited, rng), tint: false };
}
