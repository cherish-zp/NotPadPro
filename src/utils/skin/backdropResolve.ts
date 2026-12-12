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
 * - flowing：叠加或独立呈现的流光皮肤（null = 不渲染）
 * - tint：流光是否只作「星云着色层」叠在星空之下（星夜流心皮肤下为 true）
 */
export interface BackdropLayers {
  starry: boolean;
  flowing: SkinThemeID | null;
  tint: boolean;
}

/**
 * 决定窗口背景由哪几层组成。
 *
 * 星夜流心皮肤的辨识度来自星空本身，所以只要皮肤是 starryFlow，星空层就必须渲染——
 * 无论 backdropSkin 选了什么。此前「选了具体流光就整层替换成 FlowingGlass」的做法，
 * 会让星空/流星/极光整体消失（只剩近黑底渐变 + 一个淡蓝光斑），这正是
 * 「星夜流心看不到星星」的直接原因。
 *
 * 此时的流光皮肤降级为星云着色层（tint）：铺在星空之下，只贡献颜色氛围，
 * 9 种流光依然可切换、切换依然肉眼可见。默认/少女粉皮肤保持原行为（流光独立呈现）。
 */
export function resolveBackdropLayers({
  skin,
  backdropSkin,
  inherited,
  hasImage = false,
  rng = Math.random,
}: BackdropLayersInput): BackdropLayers {
  if (hasImage) return { starry: false, flowing: null, tint: false };
  const starry = skin === "starryFlow";
  const flowing = resolveBackdropSkin(backdropSkin, inherited, rng);
  return { starry, flowing, tint: starry && flowing !== null };
}
