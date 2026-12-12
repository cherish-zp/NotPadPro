import {
  useCallback,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

interface RippleWave {
  id: number;
  x: number;
  y: number;
  size: number;
}

/**
 * 点击光波（星夜流心 .sf-ripple 的 React 侧，样式见 src/skins/starryFlow.css）。
 *
 * 用法：
 *   const ripple = useRipple(starry);
 *   <button
 *     className={starry ? "sf-icon-btn" : undefined}
 *     onPointerDown={starry ? ripple.onPointerDown : undefined}
 *   >
 *     {icon}
 *     {ripple.layer}
 *   </button>
 *
 * - layer 是铺满按钮的裁切覆盖层（pointer-events:none），enabled=false 时为 null；
 * - 波纹元素只在按下时创建一次，动画结束即移除，平时不产生任何 DOM / 定时器；
 * - 只响应主键与触摸，右键（上下文菜单）不触发。
 */
export function useRipple(enabled: boolean) {
  const [waves, setWaves] = useState<RippleWave[]>([]);
  const idRef = useRef(0);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    // 直径取按钮对角线的 2.2 倍，保证从任意一点扩散都能铺满整个按钮
    const size = Math.ceil(Math.hypot(rect.width, rect.height) * 2.2);
    const id = ++idRef.current;
    setWaves((list) => [...list, { id, x: e.clientX - rect.left, y: e.clientY - rect.top, size }]);
  }, []);

  const dismiss = useCallback((id: number) => {
    setWaves((list) => (list.some((w) => w.id === id) ? list.filter((w) => w.id !== id) : list));
  }, []);

  const layer: ReactNode = enabled ? (
    <span className="sf-ripple-host">
      {waves.map((w) => (
        <span
          key={w.id}
          className="sf-ripple"
          style={{ left: w.x, top: w.y, "--sf-ripple-size": `${w.size}px` } as CSSProperties}
          onAnimationEnd={() => dismiss(w.id)}
        />
      ))}
    </span>
  ) : null;

  return { layer, onPointerDown: enabled ? onPointerDown : undefined };
}
