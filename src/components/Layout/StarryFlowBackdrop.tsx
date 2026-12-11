import type { CSSProperties } from "react";

/**
 * 圣手运河「星夜流心」背景层。
 *
 * 纯 CSS + 内联 style 实现的 fixed 全屏背景：
 * 宇宙渐变底色 + 底部地平线光晕 + 80 颗星（JSX map）+ 8 条流星。
 *
 * WKWebView 兼容要点：
 * - 星星必须用 JSX map 渲染真实 DOM span，禁止 appendChild / dangerouslySetInnerHTML；
 * - 禁止 radial-gradient(circle Xpx at ...) 画星点，改用固定尺寸 span + border-radius: 50%；
 * - 位置用黄金比例低差异序列确定性生成，同参数渲染一致。
 */

const STAR_COUNT = 80;
const METEOR_COUNT = 8;

/** 黄金比例低差异序列（同 i 必同出） */
function starPos(i: number): {
  x: number;
  y: number;
  size: number;
  opacity: number;
  duration: number;
  delay: number;
} {
  const x = ((i * 0.6180339887 + 0.13 * (i % 5)) % 1) * 100;
  const y = ((i * 0.6180339887 * 1.37 + 0.29 * (i % 3)) % 1) * 100;
  const sizeTier = i % 3; // 0=小, 1=中, 2=大
  const size = [3, 4, 5][sizeTier];
  const opacity = [0.3, 0.5, 0.8][sizeTier];
  const duration = 4 + (i % 9) * 0.8;
  const delay = (i % 7) * 1.3;
  return { x, y, size, opacity, duration, delay };
}

function meteorConfig(i: number): {
  startX: number;
  startY: number;
  duration: number;
  delay: number;
} {
  const startX = 20 + ((i * 0.6180339887) % 1) * 70; // 20%-90% from left
  const startY = 5 + ((i * 0.6180339887 * 1.37) % 1) * 30; // 5%-35% from top
  const duration = 5 + (i % 4) * 1.5;
  const delay = i * 0.9;
  return { startX, startY, duration, delay };
}

/** keyframes 在 index.css 尚未定义时由组件自带，保证自包含可运行 */
const KEYFRAME_STYLE = `
@keyframes star-twinkle {
  0%, 100% { opacity: var(--star-min, 0.3); }
  50% { opacity: var(--star-max, 0.9); }
}
@keyframes horizon-breath {
  0%, 100% { opacity: 0.65; transform: translateX(-50%) scale(1); }
  50% { opacity: 1; transform: translateX(-50%) scale(1.05); }
}
@keyframes meteor-fall {
  0% { opacity: 0; transform: rotate(-35deg) translateX(0); }
  8% { opacity: 1; }
  70% { opacity: 1; }
  100% { opacity: 0; transform: rotate(-35deg) translateX(-900px); }
}
`;

export interface StarryFlowBackdropProps {
  /** 是否启用动画（大文件时降级为静态） */
  animated?: boolean;
}

export default function StarryFlowBackdrop({
  animated = true,
}: StarryFlowBackdropProps) {
  return (
    <div
      data-part="starry-flow-backdrop"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: -1,
        pointerEvents: "none",
        overflow: "hidden",
        background:
          "linear-gradient(180deg, #0a0e27 0%, #101638 35%, #1a2350 65%, #2a3a6e 100%)",
      }}
    >
      {animated && <style>{KEYFRAME_STYLE}</style>}

      {/* 底部地平线光晕 */}
      <div
        data-part="horizon-glow"
        style={{
          position: "absolute",
          bottom: "-180px",
          left: "50%",
          transform: "translateX(-50%)",
          width: "100vw",
          maxWidth: "1600px",
          height: "380px",
          background:
            "radial-gradient(ellipse 42% 58% at 50% 100%, rgb(170 190 255 / 0.45) 0%, rgb(150 170 255 / 0.25) 30%, rgb(130 150 255 / 0.1) 55%, transparent 75%)",
          filter: "blur(40px)",
          animation: animated
            ? "horizon-breath 18s ease-in-out infinite"
            : undefined,
        }}
      />

      {/* 80 颗星星 */}
      {Array.from({ length: STAR_COUNT }).map((_, i) => {
        const { x, y, size, opacity, duration, delay } = starPos(i);
        const starStyle: CSSProperties = {
          position: "absolute",
          left: `${x}%`,
          top: `${y}%`,
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: "50%",
          background: "rgb(200, 215, 255)",
          // 静态降级时统一取中间亮度 0.5
          opacity: animated ? opacity : 0.5,
          animation: animated
            ? `star-twinkle ${duration}s ease-in-out ${delay}s infinite`
            : undefined,
        };
        return <span key={i} data-part="star" style={starStyle} />;
      })}

      {/* 8 条流星（仅在 animated 时渲染） */}
      {animated &&
        Array.from({ length: METEOR_COUNT }).map((_, i) => {
          const { startX, startY, duration, delay } = meteorConfig(i);
          const meteorStyle: CSSProperties = {
            position: "absolute",
            left: `${startX}%`,
            top: `${startY}%`,
            width: "120px",
            height: "2px",
            borderRadius: "2px",
            background:
              "linear-gradient(90deg, rgb(255 255 255 / 0) 0%, rgb(200 215 255 / 0.25) 35%, rgb(230 240 255 / 0.65) 70%, #fff 100%)",
            boxShadow:
              "0 0 6px rgb(180 200 255 / 0.7), 0 0 14px rgb(140 170 255 / 0.35)",
            transformOrigin: "right center",
            opacity: 0,
            animation: `meteor-fall ${duration}s linear infinite`,
            animationDelay: `-${delay}s`,
          };
          return <span key={i} data-part="meteor" style={meteorStyle} />;
        })}
    </div>
  );
}
