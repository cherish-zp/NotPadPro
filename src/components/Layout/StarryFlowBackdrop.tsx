import type { CSSProperties } from "react";
import { COSMOS_GRADIENT, type QualityLevel } from "@/utils/starryFlow";
import StarryFlowCanvas from "./StarryFlowCanvas";

/**
 * 星夜流心背景层：fixed 全屏、位于内容之下、不拦截鼠标。
 *
 * 层级（从底到顶）：宇宙渐变（不透明午夜蓝 → 深海蓝）→ 地平线光晕（18 秒呼吸）
 * → Canvas 星空（三层视差星 / 星河 / 星尘 / 流星 / 星光闪耀 / 极光流心光带 / 指针光晕）。
 *
 * baseOpacity < 1 时宇宙渐变半透明：用于 MainLayout 在其下方叠一层「流光星云着色层」
 * （9 种流光皮肤在星夜流心下只贡献颜色氛围，星空始终在最上面）。
 */

/** 地平线光晕的关键帧；减弱动态效果时停用呼吸（画布侧由 animated=false 降为静态） */
const KEYFRAME_STYLE = `
@keyframes horizon-breath {
  0%, 100% { opacity: 0.75; }
  50% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .starry-horizon-glow { animation: none !important; opacity: 0.85; }
}
`;

export interface StarryFlowBackdropProps {
  /** 是否运行动画（大文件 / 减弱动态效果时降级为静态） */
  animated?: boolean;
  /** 外部指定质量档位（指定后不再自动降级） */
  quality?: QualityLevel;
  /** 自动降级通知 */
  onQualityChange?: (level: QualityLevel) => void;
  /** 宇宙渐变层的不透明度：下方叠了流光星云层时压低，让星云色透上来 */
  baseOpacity?: number;
}

export default function StarryFlowBackdrop({
  animated = true,
  quality,
  onQualityChange,
  baseOpacity = 1,
}: StarryFlowBackdropProps) {
  const glowStyle: CSSProperties = {
    position: "absolute",
    left: "50%",
    bottom: "-180px",
    transform: "translateX(-50%)",
    width: "100vw",
    maxWidth: "1600px",
    height: "380px",
    background:
      "radial-gradient(ellipse 42% 58% at 50% 100%, rgb(170 190 255 / 0.45) 0%, rgb(150 170 255 / 0.25) 30%, rgb(130 150 255 / 0.1) 55%, transparent 75%)",
    filter: "blur(40px)",
    pointerEvents: "none",
    animation: animated ? "horizon-breath 18s ease-in-out infinite" : undefined,
    opacity: animated ? undefined : 0.75,
  };

  return (
    <div
      data-part="cosmos-bg"
      data-animated={animated ? "true" : "false"}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: -1,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      <style>{KEYFRAME_STYLE}</style>
      <div
        data-part="cosmos-gradient"
        style={{
          position: "absolute",
          inset: 0,
          background: COSMOS_GRADIENT,
          // 默认不写 opacity：不透明渐变是窗口的实色底
          ...(baseOpacity < 1 ? { opacity: baseOpacity } : {}),
        }}
      >
        <div className="starry-horizon-glow" data-part="horizon-glow" style={glowStyle} />
      </div>
      <StarryFlowCanvas animated={animated} quality={quality} onQualityChange={onQualityChange} />
    </div>
  );
}
