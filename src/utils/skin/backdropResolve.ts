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
