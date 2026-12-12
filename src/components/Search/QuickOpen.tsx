import React, { useState, useRef, useEffect } from "react";
import { useEditorStore } from "@/store/editorStore";
import { useTabStore } from "@/store/tabStore";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import { useRipple } from "@/components/Common/Ripple";
import { FileText } from "lucide-react";

/**
 * 结果行。星夜流心：挂 sf-item（悬停柔和提亮）+ 点击光波，当前选中行再加 sf-selected
 * （蓝紫渐变底 + 呼吸光）——底色 / 文字色全由类提供，不再内联。其它皮肤保持原样。
 */
function ResultRow({ selected, onHover, onPick, children }: {
  selected: boolean;
  onHover: () => void;
  onPick: () => void;
  children: React.ReactNode;
}) {
  const starry = useStarrySkin();
  const ripple = useRipple(starry);
  return (
    <button
      className={starry ? (selected ? "sf-item sf-selected" : "sf-item") : undefined}
      onPointerDown={starry ? ripple.onPointerDown : undefined}
      onClick={onPick}
      style={{
        display: "flex", alignItems: "center", gap: 10,
        width: "100%", padding: "8px 16px", fontSize: 13,
        background: starry ? undefined : selected ? "var(--bg-hover)" : "transparent",
        color: starry ? undefined : "var(--text-primary)", cursor: "pointer", textAlign: "left",
      }}
      onMouseEnter={onHover}
    >
      {children}
      {ripple.layer}
    </button>
  );
}

export default function QuickOpen() {
  const isOpen = useEditorStore((s) => s.quickOpenOpen);
  const setOpen = useEditorStore((s) => s.setQuickOpenOpen);
  const tabs = useTabStore((s) => s.tabs);
  const setActiveTab = useTabStore((s) => s.setActiveTab);
  // 星夜流心：面板挂 sf-glass-card sf-enter、输入框挂 sf-input，并去掉会盖住类样式的内联值
  const starry = useStarrySkin();
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = query
    ? tabs.filter((t) => t.name.toLowerCase().includes(query.toLowerCase()))
    : tabs;

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSelect = (id: string) => {
    setActiveTab(id);
    setOpen(false);
  };

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        display: "flex", alignItems: "flex-start", justifyContent: "center",
        paddingTop: "12vh",
        background: "rgba(0,0,0,0.4)", backdropFilter: "blur(4px)",
        animation: "fadeIn 0.1s ease",
      }}
      onClick={() => setOpen(false)}
    >
      <div
        className={starry ? "sf-glass-card sf-enter" : undefined}
        style={{
          width: 500, maxHeight: 400,
          background: starry ? undefined : "var(--bg-surface)",
          borderRadius: 12,
          border: starry ? undefined : "1px solid var(--border)",
          boxShadow: starry ? undefined : "0 16px 48px rgba(0,0,0,0.4)", overflow: "hidden",
          animation: starry ? undefined : "scaleIn 0.1s ease",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          className={starry ? "sf-input" : undefined}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setSelectedIdx(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSelectedIdx((i) => Math.min(i + 1, filtered.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSelectedIdx((i) => Math.max(i - 1, 0)); }
            if (e.key === "Enter" && filtered[selectedIdx]) handleSelect(filtered[selectedIdx].id);
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder="输入文件名搜索..."
          style={{
            // 星夜流心：内缩成圆角搜索框——sf-input 聚焦时的发光光环才不会被面板的 overflow:hidden 裁掉
            display: starry ? "block" : undefined,
            width: starry ? "calc(100% - 24px)" : "100%", margin: starry ? "10px 12px 8px" : undefined,
            padding: "12px 16px", fontSize: 15,
            background: starry ? undefined : "transparent", border: starry ? undefined : "none",
            borderBottom: starry ? undefined : "1px solid var(--border)",
            color: starry ? undefined : "var(--text-primary)", outline: "none",
            borderRadius: starry ? 8 : undefined,
          }}
        />
        {/* 星夜流心下输入框多了上下外边距，列表相应收矮，面板总高不变 */}
        <div style={{ maxHeight: starry ? 330 : 340, overflowY: "auto" }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 24, textAlign: "center", color: "var(--text-secondary)", fontSize: 13 }}>
              没有匹配的文件
            </div>
          ) : (
            filtered.map((tab, i) => (
              <ResultRow
                key={tab.id}
                selected={i === selectedIdx}
                onHover={() => setSelectedIdx(i)}
                onPick={() => handleSelect(tab.id)}
              >
                <FileText size={14} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {tab.name}
                </span>
                {tab.dirty && <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--warning)" }} />}
                {tab.filePath && (
                  <span style={{ fontSize: 11, color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 200 }}>
                    {tab.filePath}
                  </span>
                )}
              </ResultRow>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
