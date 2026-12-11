import type { CSSProperties } from "react";

/**
 * 圣手运河「星夜流心」背景层 — 1:1 复刻 shengShouYunHe 的
 * StarryFlowBackdrop.vue + theme-starry-flow.css 的视觉参数。
 *
 * 层级（从底到顶）：宇宙渐变底色 → 地平线光晕（::before 等效）→ 80 颗星 → 8 条流星
 *
 * WKWebView 兼容要点：
 * - 星星必须用 JSX map 渲染真实 DOM span，禁止 appendChild；
 * - 禁止 radial-gradient(circle Xpx at Xpx Xpx) 画星点，改用固定尺寸 span + border-radius:50%。
 */

const STAR_COUNT = 80;
const METEOR_COUNT = 8;

/**
 * 星星参数：三档大小/亮度/颜色，概率分布与原版一致。
 * 原版用 Math.random()，这里用黄金比例低差异序列保证确定性渲染一致。
 */
function starParams(i: number): {
  left: string;
  top: string;
  size: number;
  background: string;
  boxShadow: string;
  baseOpacity: number;
  duration: number;
  delay: number;
} {
  const left = `${(((i * 0.6180339887 + 0.13 * (i % 5)) % 1) * 100).toFixed(2)}%`;
  const top = `${(((i * 0.6180339887 * 1.37 + 0.29 * (i % 3)) % 1) * 100).toFixed(2)}%`;
  // 三档：r<0.7 小星(1px)、0.7≤r<0.9 中星(1.5px)、r≥0.9 亮星(2.5px)
  const r = ((i * 0.6180339887 + 0.07 * (i % 7)) % 1);
  let size: number;
  let background: string;
  let boxShadow: string;
  if (r < 0.7) {
    size = 1;
    background = "rgba(255,255,255,0.8)";
    boxShadow = "none";
  } else if (r < 0.9) {
    size = 1.5;
    background = "#dbe4ff";
    boxShadow = "none";
  } else {
    size = 2.5;
    background = "#ffffff";
    boxShadow = "0 0 4px rgba(255,255,255,0.8)";
  }
  // 基础透明度 0.3~1.0（确定性伪随机）
  const baseOpacity = 0.3 + (((i * 0.6180339887 * 2.1) % 1) * 0.7);
  // twinkle 时长 3~7s，delay 0~3s（与原版一致）
  const duration = 3 + (((i * 0.6180339887 * 3.7) % 1) * 4);
  const delay = (((i * 0.6180339887 * 5.3) % 1) * 3);
  return { left, top, size, background, boxShadow, baseOpacity, duration, delay };
}

/** 8 条流星的精确位置/尺寸/时序（1:1 复刻原版 nth-child 参数） */
const METEORS: Array<{
  top: string;
  left: string;
  width: number;
  height: number;
  duration: number;
  delay: number;
}> = [
  { top: "5%",  left: "85%",  width: 160, height: 2,   duration: 5,   delay: 0 },
  { top: "15%", left: "70%",  width: 120, height: 1.5, duration: 6.5, delay: 1.8 },
  { top: "8%",  left: "95%",  width: 180, height: 2.5, duration: 4.5, delay: 3.2 },
  { top: "25%", left: "60%",  width: 100, height: 1.5, duration: 7,   delay: 0.8 },
  { top: "35%", left: "90%",  width: 140, height: 2,   duration: 5.5, delay: 4.5 },
  { top: "12%", left: "50%",  width: 110, height: 1.5, duration: 8,   delay: 2.5 },
  { top: "40%", left: "78%",  width: 150, height: 2,   duration: 6,   delay: 5.5 },
  { top: "20%", left: "100%", width: 130, height: 2,   duration: 7.5, delay: 3.8 },
];

/** keyframes 与原版 1:1 对齐 */
const KEYFRAME_STYLE = `
@keyframes twinkle {
  0%, 100% { opacity: 0.3; transform: scale(0.8); }
  50%      { opacity: 1;   transform: scale(1.2); }
}
@keyframes meteor-fall {
  0%   { opacity: 0; transform: translate(0, 0) rotate(-35deg); }
  10%  { opacity: 1; }
  75%  { opacity: 1; }
  100% { opacity: 0; transform: translate(-700px, 490px) rotate(-35deg); }
}
@keyframes horizon-breath {
  0%, 100% { opacity: 0.75; }
  50%      { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  [data-part="meteor"], [data-part="horizon-glow"], [data-part="star"] {
    animation: none !important;
  }
  [data-part="meteor"] { opacity: 0; }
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
      data-part="cosmos-bg"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: -1,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      {animated && <style>{KEYFRAME_STYLE}</style>}

      {/* 底色渐变 + 地平线光晕（::before 等效为独立 div） */}
      <div
        data-part="cosmos-gradient"
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, #0a0e27 0%, #101638 35%, #1a2350 65%, #2a3a6e 100%)",
        }}
      >
        {/* 地平线光晕：底部椭圆光源 + blur(40px) + 18s 呼吸 */}
        <div
          data-part="horizon-glow"
          style={{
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
            animation: animated
              ? "horizon-breath 18s ease-in-out infinite"
              : undefined,
            opacity: animated ? undefined : 0.75,
          }}
        />
      </div>

      {/* 80 颗星星：三档大小/亮度/颜色，twinkle 含 scale */}
      <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        {Array.from({ length: STAR_COUNT }).map((_, i) => {
          const p = starParams(i);
          const starStyle: CSSProperties = {
            position: "absolute",
            left: p.left,
            top: p.top,
            width: `${p.size}px`,
            height: `${p.size}px`,
            borderRadius: "50%",
            background: p.background,
            boxShadow: p.boxShadow,
            opacity: animated ? p.baseOpacity : 0.5,
            animation: animated
              ? `twinkle ${p.duration.toFixed(2)}s ease-in-out ${p.delay.toFixed(2)}s infinite`
              : undefined,
          };
          return <span key={i} data-part="star" style={starStyle} />;
        })}
      </div>

      {/* 8 条流星：精确位置/尺寸/时序，右上→左下 rotate(-35deg) */}
      {animated && (
        <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
          {METEORS.map((m, i) => (
            <div
              key={i}
              data-part="meteor"
              style={{
                position: "absolute",
                top: m.top,
                left: m.left,
                width: `${m.width}px`,
                height: `${m.height}px`,
                borderRadius: "2px",
                background:
                  "linear-gradient(90deg, rgb(255 255 255 / 0) 0%, rgb(200 215 255 / 0.25) 35%, rgb(230 240 255 / 0.65) 70%, rgb(255 255 255 / 1) 100%)",
                boxShadow:
                  "0 0 6px rgb(180 200 255 / 0.7), 0 0 14px rgb(140 170 255 / 0.35)",
                transformOrigin: "right center",
                opacity: 0,
                willChange: "transform, opacity",
                pointerEvents: "none",
                animation: `meteor-fall ${m.duration}s linear ${m.delay}s infinite`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
