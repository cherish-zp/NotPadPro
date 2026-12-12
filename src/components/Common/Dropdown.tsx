import React, { useState, useRef, useEffect } from "react";
import { ChevronDown } from "lucide-react";
import { useStarrySkin } from "@/hooks/useStarrySkin";

interface DropdownOption {
  value: string;
  label: string;
}

interface DropdownProps {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  label?: string;
  width?: number;
  /** 悬停说明（如换行符 LF/CRLF 的含义） */
  title?: string;
}

export default function Dropdown({ value, options, onChange, label, width = 120, title }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // 星夜流心：触发器挂 sf-input（聚焦发光），选项面板挂 sf-glass-card sf-enter（实色底 var(--bg-surface）
  // + 毛玻璃 + 蓝紫细边）；两者都不再内联会盖住类样式的底色 / 边框
  const starry = useStarrySkin();

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const selected = options.find((o) => o.value === value);

  return (
    <div ref={ref} style={{ position: "relative", width }}>
      {label && (
        <span style={{ fontSize: 11, color: "var(--text-secondary)", marginBottom: 2, display: "block" }}>{label}</span>
      )}
      <button
        onClick={() => setOpen(!open)}
        title={title}
        className={starry ? "sf-input" : undefined}
        style={{
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4,
          width: "100%", padding: "4px 8px", fontSize: 12,
          background: starry ? undefined : "var(--bg-primary)", border: starry ? undefined : "1px solid var(--border)",
          borderRadius: 6, color: starry ? undefined : "var(--text-primary)", cursor: "pointer",
        }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {selected?.label || value}
        </span>
        <ChevronDown size={12} style={{ flexShrink: 0, transform: open ? "rotate(180deg)" : "none", transition: "0.15s" }} />
      </button>
      {open && (
        <div
          className={starry ? "sf-glass-card sf-enter" : undefined}
          style={{
            position: "absolute", top: "100%", left: 0, right: 0, marginTop: 4,
            // 不透明背景：--bg-surface 半透明，设了背景图片后选项文字会被透出的图片干扰
            //（星夜流心下 --bg-primary 是透明的，改由 sf-glass-card 提供 var(--bg-surface) 实色底）
            background: starry ? undefined : "var(--bg-primary)", border: starry ? undefined : "1px solid var(--border)",
            borderRadius: 8, boxShadow: starry ? undefined : "0 8px 24px rgba(0,0,0,0.3)",
            maxHeight: 240, overflowY: "auto", zIndex: 500,
            animation: starry ? undefined : "slideDown 0.1s ease",
          }}
        >
          {options.map((opt) => (
            <button
              key={opt.value}
              onClick={() => { onChange(opt.value); setOpen(false); }}
              style={{
                display: "block", width: "100%", padding: "6px 10px", fontSize: 12,
                textAlign: "left", color: opt.value === value ? "var(--accent)" : "var(--text-primary)",
                background: opt.value === value ? "var(--selection)" : "transparent",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = opt.value === value ? "var(--selection)" : "transparent")}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
