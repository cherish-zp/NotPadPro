/**
 * 皮肤自带固定明暗的判定。
 *
 * 星夜流心是「深邃午夜星空」皮肤，令牌全部是深色——即使用户把主题选成 light，
 * 也必须按深色渲染，否则原生表单控件（checkbox / select / range）、CodeMirror 基础主题
 * 等不走 CSS 变量的部分会掉回浅色。settingsStore.applyTheme 与 App 的 .dark 同步都以此为准。
 */
export const FORCED_DARK_SKINS: ReadonlySet<string> = new Set(["starryFlow"]);

/** 该皮肤是否强制按深色渲染（未知/空值一律视为跟随主题） */
export function isDarkSkin(skin: string | null | undefined): boolean {
  return typeof skin === "string" && FORCED_DARK_SKINS.has(skin);
}
