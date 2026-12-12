import React, { useState } from "react";
import { Search, CaseSensitive, Regex } from "lucide-react";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import { useRipple } from "@/components/Common/Ripple";

/**
 * 搜索选项开关（区分大小写 / 正则）。星夜流心：挂 sf-icon-btn + 点击光波，开启时加 sf-active
 * （蓝紫渐变底）——文字色由类提供，不再内联。其它皮肤保持原样：灰蓝字，开启时变强调色。
 */
function SearchToggle({ title, on, onClick, children }: {
  title: string;
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const starry = useStarrySkin();
  const ripple = useRipple(starry);
  return (
    <button
      className={starry ? (on ? "sf-icon-btn sf-active" : "sf-icon-btn") : undefined}
      onPointerDown={starry ? ripple.onPointerDown : undefined}
      onClick={onClick}
      style={{ padding: 4, borderRadius: 4, color: starry ? undefined : on ? "var(--accent)" : "var(--text-secondary)", cursor: "pointer" }}
      title={title}
    >
      {children}
      {ripple.layer}
    </button>
  );
}

export default function GlobalSearch() {
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  // 星夜流心：输入框挂 sf-input、开关挂 sf-icon-btn，面板头与提示文字挂 sf-text-shadow（面板不铺底色，星空透出）
  const starry = useStarrySkin();

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div className={starry ? "sf-text-shadow" : undefined} style={{ padding: "8px 12px", borderBottom: "1px solid var(--border)" }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em", display: "block", marginBottom: 8 }}>
          全局搜索
        </span>
        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <input
            className={starry ? "sf-input" : undefined}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="输入关键词搜索文件..."
            style={{
              flex: 1, padding: "6px 8px", fontSize: 13,
              background: starry ? undefined : "var(--bg-primary)", border: starry ? undefined : "1px solid var(--border)",
              borderRadius: 6, color: starry ? undefined : "var(--text-primary)", outline: "none",
            }}
          />
          <SearchToggle title="区分大小写" on={caseSensitive} onClick={() => setCaseSensitive(!caseSensitive)}>
            <CaseSensitive size={14} />
          </SearchToggle>
          <SearchToggle title="正则表达式" on={useRegex} onClick={() => setUseRegex(!useRegex)}>
            <Regex size={14} />
          </SearchToggle>
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 8, color: "var(--text-secondary)", fontSize: 12 }}>
        {!query && (
          <div
            className={starry ? "sf-text-shadow" : undefined}
            style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 120, opacity: 0.5 }}
          >
            <Search size={24} style={{ marginBottom: 8 }} />
            <span>输入关键词搜索文件内容</span>
          </div>
        )}
      </div>
    </div>
  );
}
