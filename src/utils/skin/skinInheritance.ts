/**
 * 继承圣手捕影皮肤 — 读取捕影（Swift 应用）UserDefaults 里的当前皮肤选择。
 *
 * Rust 侧命令 `read_buying_skin_preference` 读取
 * ~/Library/Preferences/com.zp.shengshoubuying.plist 的 skinPreference.selection
 * 并原样透传（未安装 / 未设置 / 解析失败 → null）；本模块做白名单校验与缓存。
 *
 * 语义约定：
 * - 继承永不报错：invoke 抛异常一律吞掉返回 null（未继承）
 * - null → 前端回落默认皮肤（aurora）
 * - 模块级缓存：首次成功读取后不再重复 IPC（打开面板时避免抖动），
 *   resetInheritanceCache 供测试与手动刷新
 */

/** 捕影 9 皮肤 ID（与 Swift rawValue 一致，见 types.ts 的 SkinThemeID） */
export const BU_YING_SKIN_IDS = [
  "calm",
  "aurora",
  "prismaticFlow",
  "gradient",
  "ribbon",
  "wave",
  "grid",
  "stardust",
  "meteor",
] as const;

/** 从捕影继承到的皮肤选择：随机 或 9 个皮肤 ID 之一 */
export type InheritedSkin = "random" | (typeof BU_YING_SKIN_IDS)[number];

/** 白名单校验：random 原样；9 个皮肤 id 原样；其余 / 空 / null → null（未继承） */
export function normalizeInheritedSkin(
  raw: string | null | undefined,
): InheritedSkin | null {
  if (!raw) return null;
  if (raw === "random") return "random";
  if ((BU_YING_SKIN_IDS as readonly string[]).includes(raw)) {
    return raw as InheritedSkin;
  }
  return null;
}

const EMPTY_CACHE = { loaded: false, value: null } as {
  loaded: boolean;
  value: InheritedSkin | null;
};
let cache = EMPTY_CACHE;

/**
 * 读取捕影当前皮肤选择并归一化；首次成功后缓存结果（含 null），
 * 后续调用直接返回缓存，不再走 IPC。异常吞掉返回 null 且不缓存。
 */
export async function readBuyingSkinSelection(
  invokeFn: (cmd: string) => Promise<string | null>,
): Promise<InheritedSkin | null> {
  if (cache.loaded) return cache.value;
  try {
    const raw = await invokeFn("read_buying_skin_preference");
    cache = { loaded: true, value: normalizeInheritedSkin(raw) };
  } catch {
    // 继承永不报错：IPC 失败静默回落（不缓存，下次调用可重试）
    return null;
  }
  return cache.value;
}

/** 清空继承缓存（测试与手动刷新用） */
export function resetInheritanceCache(): void {
  cache = EMPTY_CACHE;
}

/**
 * 同步读取已缓存的继承结果；尚未加载过时返回 null（渲染层启动首帧用，
 * 异步 readBuyingSkinSelection 完成后组件会以新结果重算）。
 */
export function getCachedInheritedSkin(): InheritedSkin | null {
  return cache.loaded ? cache.value : null;
}
