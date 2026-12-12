import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
} from "react";
import type { SkinBackdropSpec, SkinBlob, SkinMeteor, SkinRing } from "@/utils/skin/types";

/**
 * 圣手捕影「流光玻璃」背景的 CSS 复刻（FlowingGlassView 同款渲染层级）：
 * 底渐变 → field 遮罩容器（inField 光斑 + 彩环）→ 普通光斑 → 装饰（网格/星尘/流星）
 * → 上下暗角。全部动画走 transform/opacity 合成器路径；尊重系统「减弱动态效果」。
 *
 * 坐标换算（与 SkinBackdropPlan.swift 的 CG 语义对齐，见 utils/skin/types.ts 注释）：
 * - y 向上 → CSS top = (1−y)×100%；底渐变左下→右上 = 45deg
 * - 尺寸相对 max(宽,高) → vmax（1vmax = maxDim/100）；conic 起始角 (90°−start) mod 360°
 * - 呼吸/透明度/摇摆 = ease-in-out + alternate，CSS 时长 = 2×Swift 单程，delay = −phase
 * - 公转 = @property 数值 0→1（linear 无限）+ cos/sin 位移（Safari 16.4+ 支持）
 * - 环 morph = 关键帧均布 0/50/100 + alternate（等效 CA values + autoreverses）
 * - 流星 = 单循环内三重关键帧（隐没期 + 飞行窗口 + 拖尾缩放）
 */

const fmt = (n: number): string => String(+n.toFixed(4));
const fmt3 = (n: number): string => String(+n.toFixed(3));

/** 静态样式：@property 注册公转进度、通用 keyframes、减弱动态效果降级 */
const STATIC_CSS = `
@property --sk-t { syntax: "<number>"; inherits: false; initial-value: 0; }
@keyframes skin-orbit-num { from { --sk-t: 0; } to { --sk-t: 1; } }
@keyframes skin-breathe {
  from { transform: scale(var(--fs, 1)); opacity: var(--o0, 0.55); }
  to { transform: scale(var(--ts, 1.08)); opacity: var(--o1, 0.9); }
}
@keyframes skin-sway {
  from { rotate: calc(-1 * var(--amp, 0rad)); }
  to { rotate: var(--amp, 0rad); }
}
@keyframes skin-twinkle { from { opacity: 0.18; } to { opacity: 0.72; } }
@keyframes skin-drift { from { translate: 0 0; } to { translate: var(--dx, 0) var(--dy, 0); } }
@keyframes skin-fade-out { from { opacity: 1; } to { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .skin-flow, .skin-flow * { animation: none !important; }
}
`;

/** 环 morph 动态 keyframes：values 均布 + 每段 ease-in-out + alternate 往返 */
function ringKeyframes(r: SkinRing, idx: number): string {
  const n = r.rotationDegrees.length;
  const frames: string[] = [];
  for (let k = 0; k < n; k++) {
    const t = r.translations[k] ?? [0, 0];
    const timing = k < n - 1 ? " animation-timing-function: ease-in-out;" : "";
    frames.push(
      `  ${fmt3((k / (n - 1)) * 100)}% { transform: translate(${fmt3(t[0] * 100)}vw, ${fmt3(
        t[1] * 100
      )}vh) rotate(${fmt3(r.rotationDegrees[k])}deg) scaleX(${r.scaleX[k]}) scaleY(${
        r.scaleY[k]
      });${timing} }`
    );
  }
  return `@keyframes skin-ring-${idx} {\n${frames.join("\n")}\n}`;
}

/** 流星动态 keyframes：隐没期 + 飞行窗口（opacity 峰 0.72 / 缩放 1→0.44）+ 全程角度 */
function meteorKeyframes(m: SkinMeteor, idx: number): string {
  const fs = m.flightStart ?? 0.42;
  const fe = m.flightEnd ?? 0.7;
  const peak = fs + 0.35 * (fe - fs);
  const mid = (fs + fe) / 2;
  const rad = (m.angleDegrees * Math.PI) / 180;
  // 位移向量：-cos×3L（水平）、-sin×3L（Swift y 向上 → CSS 向下为正）
  const dx = -Math.cos(rad) * 3 * m.length * 100;
  const dy = -Math.sin(rad) * 3 * m.length * 100;
  const at = (p: number) => fmt3(p * 100);
  const frame = (op: number, sx: number, k: number) =>
    `opacity: ${op}; transform: translate(${fmt3(dx * k)}vw, ${fmt3(dy * k)}vh) scaleX(${sx}) rotate(${fmt3(
      m.angleDegrees
    )}deg);`;
  return `@keyframes skin-meteor-${idx} {
  0%, ${at(fs)}% { ${frame(0, 0.28, 0)} }
  ${at(peak)}% { ${frame(0.72, 1, 0.35)} }
  ${at(mid)}% { ${frame(0.6, 0.44, 0.5)} }
  ${at(fe)}%, 100% { ${frame(0, 0.28, 1)} }
}`;
}

/** 单个径向光斑：锚点（y 翻转定位）→ 公转层（可选）→ 视觉层（呼吸+摇摆+渐变） */
function Blob({ b, override }: { b: SkinBlob; override?: string }) {
  const squash = b.squash ?? 1;
  const toScale = b.toScale ?? 1.08;
  const fromScale = b.fromScale ?? 1;
  const [o0, o1] = b.opacityRange ?? [0.55, 0.9];
  const period = b.period ?? 8;
  const phase = b.phase ?? 0;
  const inner = override ?? b.innerColor;
  const gradient = b.midColor
    ? `radial-gradient(closest-side, ${inner} 0%, ${b.midColor} ${fmt3(
        (b.midLocation ?? 0.33) * 100
      )}%, transparent 100%)`
    : `radial-gradient(closest-side, ${inner} 0%, transparent 100%)`;

  const visualStyle: CSSProperties = {
    position: "absolute",
    width: `calc(${fmt(b.radius * 200)}vmax)`,
    height: `calc(${fmt(b.radius * 200 * squash)}vmax)`,
    marginLeft: `calc(${fmt(-b.radius * 100)}vmax)`,
    marginTop: `calc(${fmt(-b.radius * 100 * squash)}vmax)`,
    background: gradient,
    mixBlendMode: b.blendScreen ? "screen" : undefined,
    animation:
      `skin-breathe ${fmt(period * 2)}s ease-in-out${phase ? ` -${fmt(phase)}s` : ""} infinite alternate` +
      (b.rotationAmplitude
        ? `, skin-sway ${fmt(period * 2)}s ease-in-out infinite alternate`
        : ""),
    ...({
      "--fs": String(fromScale),
      "--ts": String(toScale),
      "--o0": String(o0),
      "--o1": String(o1),
      ...(b.rotationAmplitude ? { "--amp": `${b.rotationAmplitude}rad` } : {}),
    } as CSSProperties),
  };
  const visual = <div data-part="blob-visual" style={visualStyle} />;

  const hasOrbit =
    !!b.orbitRadius && (b.orbitRadius[0] !== 0 || b.orbitRadius[1] !== 0) && !!b.orbitPeriod;
  if (!hasOrbit) {
    return (
      <div
        data-part="blob-anchor"
        style={{
          position: "absolute",
          left: `${fmt3(b.center[0] * 100)}%`,
          top: `${fmt3((1 - b.center[1]) * 100)}%`,
          width: 0,
          height: 0,
        }}
      >
        {visual}
      </div>
    );
  }
  const orbitPhase = b.orbitPhase ?? 0;
  // 公转 delay = -(phase / 2π) × period（负相位，动画已在途中）
  const orbitDelay = ((orbitPhase / (2 * Math.PI)) * (b.orbitPeriod as number)) * 1;
  return (
    <div
      data-part="blob-anchor"
      style={{
        position: "absolute",
        left: `${fmt3(b.center[0] * 100)}%`,
        top: `${fmt3((1 - b.center[1]) * 100)}%`,
        width: 0,
        height: 0,
      }}
    >
      <div
        data-part="blob-orbit"
        style={{
          position: "absolute",
          width: 0,
          height: 0,
          // 公转角度 --sk-a = 2π × 进度(--sk-t, 由 @property 动画 0→1) × 方向，与 CA 的
          // angle = dir × (2π·t/T + phase) 一致——相位已经体现在 animation 的负 delay 里（动画已在途中）。
          // 规格的 y 向上、CSS 的 y 向下，所以纵向位移取负。
          transform: `translate(calc(cos(var(--sk-a)) * ${fmt(b.orbitRadius![0] * 100)}vw), calc(sin(var(--sk-a)) * ${fmt(
            -b.orbitRadius![1] * 100
          )}vh))`,
          animation: `skin-orbit-num ${fmt(b.orbitPeriod as number)}s linear${
            orbitPhase ? ` -${fmt(orbitDelay)}s` : ""
          } infinite`,
          ...({
            "--sk-a": "calc(var(--sk-t) * 6.2831853 * var(--dir, 1))",
            "--orx": `${fmt(b.orbitRadius![0] * 100)}vw`,
            "--ory": `${fmt(b.orbitRadius![1] * 100)}vh`,
            "--dir": String(b.orbitDirection ?? 1),
          } as CSSProperties),
        }}
      >
        {visual}
      </div>
    </div>
  );
}

/** conic 彩环：起始角换算 + 径向 alpha 遮罩 + morph 动画（Swift ×−1 旋转以 CSS 原值呈现） */
function Ring({ r, idx }: { r: SkinRing; idx: number }) {
  const size = r.outerRadius * 200;
  const n = r.conicColors.length;
  const stops = r.conicColors
    .map((c, i) => `${c} ${fmt3((i / (n - 1)) * 100)}%`)
    .join(", ");
  const mask = `radial-gradient(closest-side, transparent ${fmt3(
    r.maskStops[0] * 100
  )}%, #000 ${fmt3(r.maskStops[1] * 100)}%, #000 ${fmt3(r.maskStops[2] * 100)}%, transparent ${fmt3(
    r.maskStops[3] * 100
  )}%)`;
  return (
    <div
      data-part="ring"
      style={{
        position: "absolute",
        left: "50%",
        top: "50%",
        width: `calc(${fmt(size)}vmax)`,
        height: `calc(${fmt(size)}vmax)`,
        marginLeft: `calc(${fmt(-r.outerRadius * 100)}vmax)`,
        marginTop: `calc(${fmt(-r.outerRadius * 100)}vmax)`,
        background: `conic-gradient(from ${fmt3(
          ((90 - r.startAngleDegrees) % 360 + 360) % 360
        )}deg, ${stops})`,
        maskImage: mask,
        WebkitMaskImage: mask,
        opacity: r.alpha,
        mixBlendMode: r.blendScreen ? "screen" : undefined,
        animation: `skin-ring-${idx} ${fmt(r.period * 2)}s ease-in-out${
          r.phase ? ` -${fmt(r.phase)}s` : ""
        } infinite alternate`,
      }}
    />
  );
}

const METEOR_GRADIENT =
  "linear-gradient(to right, rgba(255,255,255,.85), rgba(224,235,255,.36) 33%, rgba(221,153,255,.12) 66%, transparent)";

/** 装饰层：网格 / 星尘 / 流星（与 Swift SkinDecoration 一致） */
function Decoration({ spec }: { spec: SkinBackdropSpec }) {
  const deco = spec.decoration;
  if (!deco || deco.type === "none") return null;
  if (deco.type === "grid") {
    const cell = `max(${fmt3(deco.spacing * 100)}vmin, 12px)`;
    return (
      <div
        data-part="deco-grid"
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `linear-gradient(${deco.lineColor} 1px, transparent 1px), linear-gradient(90deg, ${deco.lineColor} 1px, transparent 1px)`,
          backgroundSize: `${cell} ${cell}`,
        }}
      />
    );
  }
  if (deco.type === "stars") {
    const { count, color, glowColor, drift } = deco.field;
    const stars = [];
    for (let i = 0; i < count; i++) {
      // 黄金比例确定性布点（与 Swift 星尘公式一致）
      const x = (i * 0.6180339887 + 0.13 * (i % 5)) % 1;
      const y = (i * 0.6180339887 * 1.37 + 0.29 * (i % 3)) % 1;
      const twinkle = 8 + (i % 5) * 0.7;
      const delay = (i % 7) * 1.1;
      const delayCss = delay ? ` -${fmt(delay)}s` : "";
      stars.push(
        <span
          key={i}
          data-part="star"
          style={{
            position: "absolute",
            left: `${fmt3(x * 100)}%`,
            top: `${fmt3((1 - y) * 100)}%`,
            width: 3,
            height: 3,
            borderRadius: "50%",
            background: color,
            boxShadow: `0 0 6px ${glowColor}`,
            animation: `skin-twinkle ${fmt(twinkle)}s ease-in-out${delayCss} infinite alternate, skin-drift ${fmt(
              twinkle * 1.4
            )}s ease-in-out${delayCss} infinite alternate`,
            ...(({ "--dx": `${fmt(drift[0] * 100)}vw`, "--dy": `${fmt(drift[1] * 100)}vh` } as CSSProperties)),
          }}
        />
      );
    }
    return <div style={{ position: "absolute", inset: 0 }}>{stars}</div>;
  }
  // meteors
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      {deco.meteors.map((m, i) => (
        <div
          key={i}
          data-part="meteor"
          style={{
            position: "absolute",
            left: `${fmt3(m.startX * 100)}%`,
            top: `${fmt3((1 - m.startY) * 100)}%`,
            width: `calc(${fmt(m.length * 100)}vw)`,
            height: 2,
            background: METEOR_GRADIENT,
            animation: `skin-meteor-${i} ${fmt(m.cycle)}s linear${
              m.delay ? ` -${fmt(m.delay)}s` : ""
            } infinite`,
          }}
        />
      ))}
    </div>
  );
}

/** 动态 keyframes（环 morph + 流星），随 spec 注入；单层背景各自需要其 spec 的关键帧 */
function buildDynamicCss(spec: SkinBackdropSpec): string {
  const parts: string[] = [];
  (spec.rings ?? []).forEach((r, i) => parts.push(ringKeyframes(r, i)));
  if (spec.decoration?.type === "meteors") {
    spec.decoration.meteors.forEach((m, i) => parts.push(meteorKeyframes(m, i)));
  }
  return parts.join("\n");
}

export interface FlowingGlassProps {
  spec: SkinBackdropSpec;
  /**
   * 星云着色层模式（星夜流心皮肤叠加流光皮肤时用）：
   * 不渲染不透明底渐变与暗角，只留光斑 / 彩环 / 装饰——铺在星空之下，只贡献颜色氛围。
   */
  transparentBase?: boolean;
}

export default function FlowingGlass({ spec, transparentBase = false }: FlowingGlassProps) {
  // —— 换肤交叉过渡：spec 变化时旧背景 0.35s 淡出、新背景即时呈现，禁止瞬切 ——
  const [displaySpec, setDisplaySpec] = useState<SkinBackdropSpec>(spec);
  const [fadingOut, setFadingOut] = useState<SkinBackdropSpec | null>(null);
  useEffect(() => {
    if (spec === displaySpec) return;
    setFadingOut(displaySpec);
    setDisplaySpec(spec);
    const timer = window.setTimeout(() => setFadingOut(null), 400);
    return () => window.clearTimeout(timer);
  }, [spec, displaySpec]);

  // 幻彩流光调色板轮换：每 8s 切换、1.2s 交叉淡化（双层预渲染换色，opacity 过渡）
  const palettes = displaySpec.rotatingPalettes;
  const crossFade = !!palettes && palettes.length > 1;
  const [rot, setRot] = useState(() => ({
    cursor: 0,
    front: "a" as "a" | "b",
    a: (palettes?.[0]?.colors ?? undefined) as [string, string, string] | undefined,
    b: (palettes?.[1 % Math.max(palettes?.length ?? 1, 1)]?.colors ?? undefined) as
      | [string, string, string]
      | undefined,
  }));
  useEffect(() => {
    if (!crossFade || !palettes) return;
    const id = setInterval(() => {
      setRot((s) => {
        const next = (s.cursor + 1) % palettes.length;
        // 后台层（隐藏中）预载下一套配色，随后交叉淡化换角色
        if (s.front === "a") {
          return { cursor: next, front: "b", a: s.a, b: palettes[next].colors };
        }
        return { cursor: next, front: "a", a: palettes[next].colors, b: s.b };
      });
    }, 8000);
    return () => clearInterval(id);
  }, [crossFade, palettes]);

  // —— 鼠标涌动（Hover Surge）：窗口内移动 → 背景动画加速 1.6×，0.9s 无动作回落 1× ——
  // 根 div 为 pointerEvents:none，收不到鼠标事件，故统一挂在 window 上（useEffect 注册/清理）
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastMoveRef = useRef(0);
  const surgeTimeoutRef = useRef<number | null>(null);

  const setAllPlaybackRate = useCallback((rate: number) => {
    const root = rootRef.current;
    if (!root) return;
    root.querySelectorAll("*").forEach((el) => {
      if (el instanceof HTMLElement) {
        // happy-dom 等环境无 getAnimations，整体防御；单实例也再包一层
        try {
          el.getAnimations().forEach((anim) => {
            try {
              anim.updatePlaybackRate(rate);
            } catch {
              /* 单个动画不支持 updatePlaybackRate */
            }
          });
        } catch {
          /* getAnimations 不可用 */
        }
      }
    });
  }, []);

  const handleMouseMove = useCallback(() => {
    const now = Date.now();
    if (now - lastMoveRef.current < 250) return; // 节流 250ms
    lastMoveRef.current = now;

    setAllPlaybackRate(1.6); // 加速所有正在运行的动画

    // 0.9s 无动作后回落到 1×
    if (surgeTimeoutRef.current) window.clearTimeout(surgeTimeoutRef.current);
    surgeTimeoutRef.current = window.setTimeout(() => {
      setAllPlaybackRate(1.0);
      surgeTimeoutRef.current = null;
    }, 900);
  }, [setAllPlaybackRate]);

  useEffect(() => {
    window.addEventListener("mousemove", handleMouseMove);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      if (surgeTimeoutRef.current) window.clearTimeout(surgeTimeoutRef.current);
    };
  }, [handleMouseMove]);

  // —— 单层背景渲染（base → field → plain blobs → decoration → vignette），供当前层与淡出层复用 ——
  const renderBackdrop = (s: SkinBackdropSpec): ReactElement => {
    const fieldBlobs = s.blobs.filter((b) => b.inField);
    const plainBlobs = s.blobs.filter((b) => !b.inField);
    const flowBlobs = fieldBlobs.filter((b) => b.isFlow);
    const staticFieldBlobs = fieldBlobs.filter((b) => !b.isFlow);
    const hasField = fieldBlobs.length > 0 || (s.rings?.length ?? 0) > 0;

    const specPalettes = s.rotatingPalettes;
    const specCrossFade = !!specPalettes && specPalettes.length > 1;
    // 流光团渲染：crossFade 时双层（可见层 front 色 / 隐藏层预载下一套色）
    const renderFlow = (layerColors?: [string, string, string]) =>
      flowBlobs.map((b, i) => <Blob key={i} b={b} override={layerColors?.[i % 3]} />);

    const vignette = s.vignette
      ? `linear-gradient(to bottom, ${s.vignette
          .map((a, i) => `rgba(8, 7, 22, ${a}) ${[0, 24, 48, 64, 100][i]}%`)
          .join(", ")})`
      : undefined;

    const fieldMaskStyle = s.fieldMask
      ? (() => {
          const s1 = (s.fieldMask.inner + s.fieldMask.fade * 0.4) * 100;
          const s2 = (s.fieldMask.inner + s.fieldMask.fade) * 100;
          const m = `radial-gradient(circle at center, #000 0vmax, #000 ${fmt3(
            s1
          )}vmax, transparent ${fmt3(s2)}vmax)`;
          return { maskImage: m, WebkitMaskImage: m };
        })()
      : undefined;

    return (
      <>
        {/* 底渐变：左下 → 右上（着色层模式下不渲染，透出下方的星空宇宙渐变） */}
        {!transparentBase && (
          <div
            data-part="base"
            style={{
              position: "absolute",
              inset: 0,
              background: `linear-gradient(45deg, ${s.baseColors[0]}, ${s.baseColors[1]})`,
            }}
          />
        )}
        {/* field 遮罩容器：inField 光斑 + 彩环（边缘消融） */}
        {hasField && (
          <div data-part="field" style={{ position: "absolute", inset: 0, ...fieldMaskStyle }}>
            {(s.rings ?? []).map((r, i) => (
              <Ring key={i} r={r} idx={i} />
            ))}
            {staticFieldBlobs.map((b, i) => (
              <Blob key={i} b={b} />
            ))}
            {specCrossFade && flowBlobs.length > 0 ? (
              <>
                {/* 可见层：当前调色板 */}
                <div
                  data-part="palette-group"
                  style={{
                    position: "absolute",
                    inset: 0,
                    opacity: rot.front === "a" ? 1 : 0,
                    transition: "opacity 1.2s ease",
                  }}
                >
                  {renderFlow(rot.front === "a" ? rot.a : rot.b)}
                </div>
                {/* 隐藏层：预载下一套调色板，切换时交叉淡入 */}
                <div
                  data-part="palette-group"
                  style={{
                    position: "absolute",
                    inset: 0,
                    opacity: rot.front === "a" ? 0 : 1,
                    transition: "opacity 1.2s ease",
                  }}
                >
                  {renderFlow(rot.front === "a" ? rot.b : rot.a)}
                </div>
              </>
            ) : (
              flowBlobs.map((b, i) => <Blob key={i} b={b} />)
            )}
          </div>
        )}
        {/* 普通光斑（不受 field 遮罩） */}
        {plainBlobs.map((b, i) => (
          <Blob key={i} b={b} />
        ))}
        <Decoration spec={s} />
        {vignette && !transparentBase && (
          <div data-part="vignette" style={{ position: "absolute", inset: 0, background: vignette }} />
        )}
      </>
    );
  };

  const dynamicCss = useMemo(() => buildDynamicCss(displaySpec), [displaySpec]);
  const fadeOutCss = useMemo(() => (fadingOut ? buildDynamicCss(fadingOut) : ""), [fadingOut]);

  return (
    <div
      ref={rootRef}
      className="skin-flow"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: -1,
        pointerEvents: "none",
        overflow: "hidden",
        background: transparentBase ? "transparent" : "var(--bg-primary)",
      }}
    >
      <style
        dangerouslySetInnerHTML={{
          __html: STATIC_CSS + "\n" + dynamicCss + (fadeOutCss ? "\n" + fadeOutCss : ""),
        }}
      />
      {/* 当前皮肤（底层，正常呈现） */}
      {renderBackdrop(displaySpec)}
      {/* 旧皮肤（顶层，0.35s 淡出揭示新背景；减弱动态效果下降级为即时消失） */}
      {fadingOut && (
        <div
          data-part="fade-layer"
          style={{
            position: "absolute",
            inset: 0,
            opacity: 0,
            animation: "skin-fade-out 0.35s ease forwards",
          }}
        >
          {renderBackdrop(fadingOut)}
        </div>
      )}
    </div>
  );
}
