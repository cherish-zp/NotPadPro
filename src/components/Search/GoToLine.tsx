import React, { useState, useRef, useEffect } from "react";
import { useEditorStore } from "@/store/editorStore";
import { useStarrySkin } from "@/hooks/useStarrySkin";

export default function GoToLine() {
  const isOpen = useEditorStore((s) => s.goToLineOpen);
  const setOpen = useEditorStore((s) => s.setGoToLineOpen);
  // 星夜流心：面板挂 sf-glass-card sf-enter、输入框挂 sf-input，并去掉会盖住类样式的内联值
  const starry = useStarrySkin();
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setValue("");
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        display: "flex", alignItems: "flex-start", justifyContent: "center",
        paddingTop: "15vh",
        background: "rgba(0,0,0,0.3)", backdropFilter: "blur(2px)",
        animation: "fadeIn 0.1s ease",
      }}
      onClick={() => setOpen(false)}
    >
      <div
        className={starry ? "sf-glass-card sf-enter" : undefined}
        style={{
          width: 300,
          background: starry ? undefined : "var(--bg-surface)",
          borderRadius: 10,
          border: starry ? undefined : "1px solid var(--border)",
          boxShadow: starry ? undefined : "0 8px 32px rgba(0,0,0,0.3)", overflow: "hidden",
          animation: starry ? undefined : "scaleIn 0.1s ease",
          // 星夜流心：面板留出内边距，输入框内缩成圆角框，sf-input 聚焦时的发光光环不被裁掉
          padding: starry ? 8 : undefined,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          className={starry ? "sf-input" : undefined}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              // Go to line - dispatch event
              window.dispatchEvent(new CustomEvent("novaedit:goToLine", { detail: { line: parseInt(value) } }));
              setOpen(false);
            }
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder="输入行号..."
          style={{
            width: "100%", padding: "10px 14px", fontSize: 14,
            background: starry ? undefined : "transparent", border: starry ? undefined : "none",
            color: starry ? undefined : "var(--text-primary)", outline: "none",
            borderRadius: starry ? 6 : undefined,
          }}
        />
      </div>
    </div>
  );
}
