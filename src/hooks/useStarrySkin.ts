import { useSettingsStore } from "@/store/settingsStore";

/**
 * 当前是否处于星夜流心皮肤（html 挂 .skin-starry-flow）。
 *
 * 组件据此切换 sf- 动效工具类 / 皮肤专属内联值；其它皮肤走原样式，零改动、零残留。
 */
export function useStarrySkin(): boolean {
  return useSettingsStore((s) => s.skin === "starryFlow");
}
