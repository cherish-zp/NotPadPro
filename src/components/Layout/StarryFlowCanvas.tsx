import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  createPerfMonitor,
  createPointerTracker,
  createScene,
  detectInitialQuality,
  effectiveDpr,
  isFrameDue,
  isStaticQuality,
  pointerLeft,
  pointerMoved,
  releaseRenderResources,
  renderScene,
  resizeScene,
  settleScene,
  stepPointer,
  stepScene,
  type PerfMonitor,
  type PointerTracker,
  type QualityLevel,
  type StarScene,
} from "@/utils/starryFlow";

/**
 * 星夜流心动效引擎的 React 封装：一块铺满父容器的透明画布。
 *
 * - 单 rAF 循环 + 档位帧率上限（high 30fps / medium 24 / low 18）；
 *   「只动 transform/opacity」的原则在这里体现为：每帧只做一步数值推进和一次绘制，不读布局、不建 DOM；
 * - 尺寸：ResizeObserver 监听父容器（没有则退回 window resize），正确处理设备像素比与窗口尺寸变化；
 * - 页面隐藏（document.hidden）时暂停，恢复后 dt 不跳变；
 * - 指针：window 上的 pointermove 驱动柔和的局部光晕与星尘偏移（画布自身 pointer-events:none）；
 * - 自动降级：未外部指定 quality 时，按真实帧间隔逐级降档并回调 onQualityChange，降到 static 即停；
 * - 卸载清理：取消帧、移除全部监听、断开观察器、释放离屏缓冲。
 */

export interface StarryFlowCanvasProps {
  /** 是否运行动画；false = 静态：只渲染一帧，仅在尺寸变化时重绘 */
  animated?: boolean;
  /** 外部指定档位（指定后不再自动降级） */
  quality?: QualityLevel;
  /** 自动降级后的档位通知 */
  onQualityChange?: (level: QualityLevel) => void;
  style?: CSSProperties;
  className?: string;
}

interface Size {
  width: number;
  height: number;
}

function readDpr(): number {
  if (typeof window === "undefined") return 1;
  const dpr = window.devicePixelRatio;
  return Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
}

/** 读取容器尺寸：观察器给的 contentRect → getBoundingClientRect → 窗口尺寸 → 1×1 */
function measure(el: Element | null, rect?: Size): Size {
  let width = rect && Number.isFinite(rect.width) ? rect.width : 0;
  let height = rect && Number.isFinite(rect.height) ? rect.height : 0;
  if (!(width > 0) || !(height > 0)) {
    const r = el && typeof el.getBoundingClientRect === "function" ? el.getBoundingClientRect() : null;
    if (r) {
      width = r.width;
      height = r.height;
    }
  }
  if ((!(width > 0) || !(height > 0)) && typeof window !== "undefined") {
    width = window.innerWidth || 0;
    height = window.innerHeight || 0;
  }
  if (!(width > 0) || !(height > 0)) return { width: 1, height: 1 };
  return { width: Math.round(width), height: Math.round(height) };
}

/** 把画布像素尺寸 / 上下文缩放 / 场景尺寸对齐到容器（画布像素尺寸未变时不重设，避免清空位图） */
function applySize(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, scene: StarScene, size: Size): void {
  const dpr = effectiveDpr(readDpr(), scene.quality);
  const w = Math.max(1, Math.round(size.width * dpr));
  const h = Math.max(1, Math.round(size.height * dpr));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (size.width !== scene.width || size.height !== scene.height) resizeScene(scene, size.width, size.height);
}

export default function StarryFlowCanvas({
  animated = true,
  quality: qualityProp,
  onQualityChange,
  style,
  className,
}: StarryFlowCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const sceneRef = useRef<StarScene | null>(null);
  const trackerRef = useRef<PointerTracker | null>(null);
  if (trackerRef.current === null) trackerRef.current = createPointerTracker();
  const rafRef = useRef<number | null>(null);
  const sizeRef = useRef<Size>({ width: 1, height: 1 });
  /** 当前档位（外部指定优先，其次自动降级结果） */
  const qualityRef = useRef<QualityLevel>("high");
  /** 循环的启停入口：挂载期的监听（可见性变化）通过它控制「当前这一轮」循环 */
  const startRef = useRef<(() => void) | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const onQualityChangeRef = useRef(onQualityChange);
  onQualityChangeRef.current = onQualityChange;

  const [autoLevel, setAutoLevel] = useState<QualityLevel | null>(null);
  const quality: QualityLevel = qualityProp ?? autoLevel ?? detectInitialQuality();
  qualityRef.current = quality;

  // ── 挂载期：取上下文、建场景、对齐尺寸、挂指针 / 可见性 / 尺寸监听 ──
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;
    ctxRef.current = ctx;
    const scene = createScene({ width: 1, height: 1, quality: qualityRef.current });
    sceneRef.current = scene;
    const size = measure(canvas.parentElement);
    sizeRef.current = size;
    applySize(canvas, ctx, scene, size);

    const tracker = trackerRef.current as PointerTracker;
    const now = (): number =>
      typeof performance !== "undefined" && typeof performance.now === "function"
        ? performance.now()
        : Date.now();
    const onMove = (e: PointerEvent) => {
      pointerMoved(tracker, e.clientX, e.clientY, now());
    };
    const onLeave = () => pointerLeft(tracker);
    window.addEventListener("pointermove", onMove, { passive: true, capture: true });
    window.addEventListener("blur", onLeave);
    document.addEventListener("pointerleave", onLeave);

    const onVisibility = () => {
      if (document.hidden) stopRef.current?.();
      else startRef.current?.();
    };
    document.addEventListener("visibilitychange", onVisibility);
    // 窗口失去焦点（切到别的应用但页面仍可见）同样暂停整条动画管线，聚焦后恢复
    const onWindowBlur = () => stopRef.current?.();
    const onWindowFocus = () => startRef.current?.();
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("focus", onWindowFocus);

    const onResize = (rect?: Size) => {
      const sc = sceneRef.current;
      const c = ctxRef.current;
      if (!sc || !c) return;
      const next = measure(canvas.parentElement, rect);
      sizeRef.current = next;
      applySize(canvas, c, sc, next);
      // 没在跑循环（静态 / 页面隐藏）时立即补一帧；循环中由下一帧覆盖
      if (rafRef.current === null) renderScene(c, sc);
    };
    let observer: ResizeObserver | null = null;
    let onWindowResize: (() => void) | null = null;
    const target = canvas.parentElement ?? canvas;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver((entries) => {
        const rect = entries[entries.length - 1]?.contentRect;
        onResize(rect ? { width: rect.width, height: rect.height } : undefined);
      });
      observer.observe(target);
    } else {
      onWindowResize = () => onResize();
      window.addEventListener("resize", onWindowResize);
    }

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("blur", onLeave);
      document.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", onWindowFocus);
      observer?.disconnect();
      if (onWindowResize) window.removeEventListener("resize", onWindowResize);
      startRef.current = null;
      stopRef.current = null;
      sceneRef.current = null;
      ctxRef.current = null;
      releaseRenderResources();
    };
    // 只在挂载时执行：档位 / 动画开关的变化由下面的循环 effect 处理
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 循环：随 animated / quality 启停；档位变化时按新档位重建场景 ──
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    let scene = sceneRef.current;
    if (!canvas || !ctx || !scene) return;
    if (scene.quality !== quality) {
      // 降级重建：同 seed，低档位的粒子是高档位的前缀，不会整片重排
      scene = createScene({ quality, ...sizeRef.current });
      sceneRef.current = scene;
      applySize(canvas, ctx, scene, sizeRef.current);
    }

    const tracker = trackerRef.current as PointerTracker;
    const sc: StarScene = scene;
    const looping = animated && !isStaticQuality(quality);
    // 未外部指定档位才自动降级：按真实帧间隔统计慢帧
    const monitor: PerfMonitor | null = looping && qualityProp === undefined ? createPerfMonitor(quality) : null;
    let lastRenderMs = -1;
    let disposed = false;

    const tick = (now: number) => {
      rafRef.current = null;
      if (disposed) return;
      // 帧率门控：没到下一帧就只排队
      if (!isFrameDue(now, lastRenderMs, quality)) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      const first = lastRenderMs < 0;
      const dt = first ? 1 / 60 : Math.min(0.1, Math.max(0, (now - lastRenderMs) / 1000));
      if (!first && monitor) {
        monitor.record(now - lastRenderMs);
        if (monitor.level !== quality) {
          // 交给本轮 effect 重新执行：以新档位重建场景与循环
          setAutoLevel(monitor.level);
          onQualityChangeRef.current?.(monitor.level);
          return;
        }
      }
      lastRenderMs = now;
      const input = stepPointer(tracker, dt, now);
      stepScene(sc, dt, input ?? undefined);
      renderScene(ctx, sc);
      rafRef.current = requestAnimationFrame(tick);
    };

    const start = () => {
      if (disposed || !looping || document.hidden || rafRef.current !== null) return;
      lastRenderMs = -1; // 恢复后的第一帧不计时、不测慢帧，dt 也不跳变
      rafRef.current = requestAnimationFrame(tick);
    };
    const stop = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    startRef.current = start;
    stopRef.current = stop;

    if (looping) {
      start();
    } else {
      // 静态：清掉进行中的流星 / 闪耀（不留定格的划痕），渲染完整的一帧
      settleScene(sc);
      renderScene(ctx, sc);
    }

    return () => {
      disposed = true;
      stop();
      if (startRef.current === start) startRef.current = null;
      if (stopRef.current === stop) stopRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animated, quality, qualityProp]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      aria-hidden="true"
      data-animated={animated ? "true" : "false"}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", ...style }}
    />
  );
}
