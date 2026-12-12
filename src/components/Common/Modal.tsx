import React, { useEffect } from "react";
import { X } from "lucide-react";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import { useRipple } from "@/components/Common/Ripple";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  width?: string;
  maxWidth?: string;
  showClose?: boolean;
}

export default function Modal({ isOpen, onClose, title, children, width, maxWidth = "600px", showClose = true }: ModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isOpen, onClose]);

  // 星夜流心：面板卡片挂 sf-glass-card sf-enter、关闭钮挂 sf-icon-btn + 点击光波，
  // 并去掉会盖住类样式的内联值（内联样式优先级高于类）
  const starry = useStarrySkin();
  const ripple = useRipple(starry);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        display: "flex", alignItems: "flex-start", justifyContent: "center",
        paddingTop: "12vh",
        background: "rgba(0,0,0,0.55)", backdropFilter: "blur(8px) saturate(1.1)",
        animation: "fadeIn 180ms cubic-bezier(0.4, 0, 0.2, 1)",
      }}
      onClick={onClose}
    >
      <div
        className={starry ? "sf-glass-card sf-enter" : undefined}
        style={{
          background: starry ? undefined : "var(--bg-surface)", borderRadius: 16,
          border: starry ? undefined : "1px solid var(--border)",
          boxShadow: starry ? undefined : "var(--shadow-xl), 0 0 0 1px rgba(255,255,255,0.03)",
          width: width || "100%", maxWidth,
          animation: starry ? undefined : "scaleIn 200ms cubic-bezier(0.34, 1.56, 0.64, 1)",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || showClose) && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderBottom: "1px solid var(--border)" }}>
            {title && <span style={{ fontWeight: 600, fontSize: 15, letterSpacing: "-0.01em" }}>{title}</span>}
            {showClose && (
              // 默认皮肤的悬停脚本把 background 直接写进内联样式——它不在 React 的 style 里，React 在切换皮肤时
              // 不会自动清掉，残留值会盖住 sf-icon-btn 的悬停底色。按皮肤给 key，切换时把这个按钮重挂一次即可清空。
              <button
                key={starry ? "sf" : "base"}
                onClick={onClose}
                className={starry ? "sf-icon-btn" : undefined}
                onPointerDown={starry ? ripple.onPointerDown : undefined}
                style={{ padding: 5, borderRadius: 8, display: "flex", color: starry ? undefined : "var(--text-secondary)", transition: starry ? undefined : "all 150ms" }}
                onMouseEnter={starry ? undefined : (e) => { e.currentTarget.style.background = "var(--bg-hover)"; e.currentTarget.style.color = "var(--text-primary)"; }}
                onMouseLeave={starry ? undefined : (e) => { e.currentTarget.style.background = "none"; e.currentTarget.style.color = "var(--text-secondary)"; }}
              >
                <X size={16} />
                {ripple.layer}
              </button>
            )}
          </div>
        )}
        <div style={{ padding: 20 }}>{children}</div>
      </div>
    </div>
  );
}
