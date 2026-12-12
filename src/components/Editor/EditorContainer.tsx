import React, { useCallback, useEffect, useRef } from "react";
import { FileText, Plus, Upload } from "lucide-react";
import { useTabStore } from "@/store/tabStore";
import { useEditorStore } from "@/store/editorStore";
import { useSettingsStore } from "@/store/settingsStore";
import { useFileDrop } from "@/hooks/useFileDrop";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import CodeEditor from "./CodeEditor";
import MarkdownPreview from "./MarkdownPreview";
import HttpBlockBar from "@/components/Http/HttpBlockBar";
import HttpResultPanel from "@/components/Http/HttpResultPanel";

export default function EditorContainer() {
  const activeTabId = useTabStore((s) => s.activeTabId);
  const tabs = useTabStore((s) => s.tabs);
  const activeTab = useTabStore((s) => s.tabs.find((t) => t.id === s.activeTabId));
  const addTab = useTabStore((s) => s.addTab);
  const mdViewMode = useEditorStore((s) => s.mdViewMode);
  const hasImage = !!useSettingsStore((s) => s.backgroundImage);
  const starry = useStarrySkin();
  const { isDragging } = useFileDrop();

  const isMarkdown = activeTab?.language === "markdown";
  const showPreview = isMarkdown && mdViewMode !== "source";
  const isHttp = activeTab?.language === "http";

  const dropOverlay = isDragging ? (
    <div
      style={{
        position: "absolute", inset: 0, zIndex: 50,
        display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center", gap: 12,
        background: "rgba(37, 99, 235, 0.12)",
        border: "2px dashed var(--accent)",
        borderRadius: 8,
        pointerEvents: "none",
        color: "var(--accent)",
      }}
    >
      <Upload size={36} />
      <div style={{ fontSize: 14, fontWeight: 600 }}>松开以打开文件</div>
      <div style={{ fontSize: 12, opacity: 0.8 }}>图片将插入当前便签，其他文件作为便签打开</div>
    </div>
  ) : null;

  if (!activeTabId || tabs.length === 0) {
    return (
      <div
        className={starry ? "sf-text-shadow" : undefined}
        style={{
          position: "relative",
          flex: 1, display: "flex", flexDirection: "column",
          alignItems: "center", justifyContent: "center", gap: 24,
          // 星夜流心：空状态保持透明，星空完整可见（「打开软件第一眼」）；其它皮肤维持原底色
          background: hasImage || starry ? "transparent" : "var(--bg-primary)",
          color: "var(--text-secondary)",
        }}
      >
        <FileText size={64} style={{ opacity: 0.2 }} />
        <div style={{ textAlign: "center" }}>
          <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8, color: "var(--text-primary)", opacity: 0.7 }}>圣手编辑器</h2>
          <p style={{ fontSize: 13, marginBottom: 24, opacity: 0.5 }}>妙手 · 轻量 · 极速</p>
        </div>
        <button
          onClick={() => addTab()}
          className={starry ? "sf-btn-accent" : undefined}
          style={{
            display: "flex", alignItems: "center", gap: 8,
            padding: "10px 20px", borderRadius: 8,
            // 星夜流心的渐变底 / 光晕 / 悬停由 .sf-btn-accent 提供；其它皮肤维持原样
            ...(starry
              ? { border: "none", cursor: "pointer", fontSize: 14, fontWeight: 500, transition: "filter 150ms ease, transform 150ms ease" }
              : {
                  background: "var(--accent)",
                  // 强调色底上的文字：本皮肤下 --bg-primary 透明，必须用不透明实色
                  color: "var(--bg-solid, var(--bg-primary))",
                  fontSize: 14, fontWeight: 500,
                  cursor: "pointer",
                  transition: "all 0.2s",
                }),
          }}
          onMouseEnter={(e) => {
            if (starry) return; // 星夜的悬停（提亮 + 光晕）交给 .sf-btn-accent:hover
            e.currentTarget.style.background = "var(--accent-hover)";
          }}
          onMouseLeave={(e) => {
            if (starry) return;
            e.currentTarget.style.background = "var(--accent)";
          }}
        >
          <Plus size={16} /> 新建便签
        </button>
        <div style={{ marginTop: 32, display: "flex", flexDirection: "column", gap: 6, fontSize: 12, opacity: 0.4 }}>
          <span>⌘ N — 新建便签</span>
          <span>⌘ S — 保存文件</span>
          <span>⌘ P — 快速打开</span>
          <span>⌘ ⇧ P — 命令面板</span>
          <span>⌘ B — 切换侧边栏</span>
          <span>拖入文件 — 自动打开为便签</span>
        </div>
        {dropOverlay}
      </div>
    );
  }

  // 分屏模式的滚动同步：编辑器滚动 → 预览按比例跟随（防回环用 ref 标记）
  const previewRef = useRef<HTMLDivElement>(null);
  const syncingRef = useRef(false);
  const handleEditorScroll = useCallback(() => {
    if (mdViewMode !== "split" || syncingRef.current) return;
    const view = useEditorStore.getState().editorView;
    const preview = previewRef.current;
    if (!view || !preview) return;
    const scrollDom = view.scrollDOM;
    const max = scrollDom.scrollHeight - scrollDom.clientHeight;
    if (max <= 0) return;
    const ratio = scrollDom.scrollTop / max;
    syncingRef.current = true;
    preview.scrollTop = ratio * (preview.scrollHeight - preview.clientHeight);
    requestAnimationFrame(() => {
      syncingRef.current = false;
    });
  }, [mdViewMode]);

  useEffect(() => {
    if (mdViewMode !== "split") return;
    const view = useEditorStore.getState().editorView;
    if (!view) return;
    const dom = view.scrollDOM;
    dom.addEventListener("scroll", handleEditorScroll);
    return () => dom.removeEventListener("scroll", handleEditorScroll);
  }, [mdViewMode, handleEditorScroll, activeTabId, showPreview]);

  return (
    <div style={{ position: "relative", flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* 三段视图模式：preview = 整页预览；split = 编辑器 + 预览并排（滚动同步）；source = 纯编辑器 */}
      {showPreview && activeTab ? (
        mdViewMode === "split" ? (
          <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
              {isHttp && <HttpBlockBar content={activeTab.content} />}
              <CodeEditor tabId={activeTabId} />
              {isHttp && <HttpResultPanel />}
            </div>
            <div
              ref={previewRef}
              className="porcelain-slide-up"
              style={{
                flex: 1, minWidth: 0, overflow: "auto",
                borderLeft: "1px solid var(--border-subtle)",
                background: "var(--bg-canvas)",
              }}
            >
              <MarkdownPreview content={activeTab.content} filePath={activeTab.filePath} scrollSyncDisabled />
            </div>
          </div>
        ) : (
          <div className="porcelain-slide-up" style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <MarkdownPreview content={activeTab.content} filePath={activeTab.filePath} />
          </div>
        )
      ) : (
        <>
          {isHttp && activeTab && <HttpBlockBar content={activeTab.content} />}
          <CodeEditor tabId={activeTabId} />
          {isHttp && <HttpResultPanel />}
        </>
      )}
      {dropOverlay}
    </div>
  );
}
