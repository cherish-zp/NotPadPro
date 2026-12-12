import React, { useState, useRef, useEffect, useMemo } from "react";
import { useEditorStore } from "@/store/editorStore";
import { useTabStore } from "@/store/tabStore";
import { useSearchStore } from "@/store/searchStore";
import { useSettingsStore } from "@/store/settingsStore";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import { useRipple } from "@/components/Common/Ripple";
import { createCommands, type Command } from "@/utils/commands";

/**
 * 命令行。星夜流心：挂 sf-item（悬停柔和提亮）+ 点击光波，当前选中行再加 sf-selected
 * （蓝紫渐变底 + 呼吸光）——底色 / 文字色全由类提供，不再内联。其它皮肤保持原样。
 */
function CommandRow({ selected, onHover, onRun, children }: {
  selected: boolean;
  onHover: () => void;
  onRun: () => void;
  children: React.ReactNode;
}) {
  const starry = useStarrySkin();
  const ripple = useRipple(starry);
  return (
    <button
      className={starry ? (selected ? "sf-item sf-selected" : "sf-item") : undefined}
      onPointerDown={starry ? ripple.onPointerDown : undefined}
      onClick={onRun}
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

export default function CommandPalette() {
  const isOpen = useEditorStore((s) => s.commandPaletteOpen);
  const setOpen = useEditorStore((s) => s.setCommandPaletteOpen);
  // 星夜流心：面板挂 sf-glass-card sf-enter、输入框挂 sf-input，并去掉会盖住类样式的内联值
  const starry = useStarrySkin();
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const tabStore = useTabStore();
  const editorStore = useEditorStore();
  const searchStore = useSearchStore();
  const settingsStore = useSettingsStore();

  const commands = useMemo(() => createCommands({
    newTab: () => tabStore.addTab(),
    save: () => window.dispatchEvent(new CustomEvent("novaedit:save")),
    saveAs: () => window.dispatchEvent(new CustomEvent("novaedit:saveAs")),
    closeTab: () => { const id = tabStore.activeTabId; if (id) tabStore.closeTab(id); },
    find: () => searchStore.openSearch("find"),
    replace: () => searchStore.openSearch("replace"),
    globalSearch: () => searchStore.openSearch("global"),
    quickOpen: () => editorStore.setQuickOpenOpen(true),
    commandPalette: () => {},
    goToLine: () => editorStore.setGoToLineOpen(true),
    toggleSidebar: () => editorStore.toggleSidebar(),
    toggleWordWrap: () => settingsStore.updateSetting("wordWrap", !settingsStore.wordWrap),
    zoomIn: () => settingsStore.updateSetting("fontSize", Math.min(settingsStore.fontSize + 1, 32)),
    zoomOut: () => settingsStore.updateSetting("fontSize", Math.max(settingsStore.fontSize - 1, 8)),
    resetZoom: () => settingsStore.updateSetting("fontSize", 14),
    openSettings: () => editorStore.setSettingsOpen(true),
    openDiff: () => editorStore.setDiffViewOpen(true),
    openTools: () => editorStore.openSidebarView("tools"),
    openPlugins: () => editorStore.openSidebarView("plugins"),
    openFolder: () => {},
    zenMode: () => { editorStore.toggleSidebar(); },
  }), [tabStore, editorStore, searchStore, settingsStore]);

  const filtered = useMemo(() => {
    if (!query) return commands;
    const q = query.toLowerCase();
    return commands.filter((c) => c.label.toLowerCase().includes(q) || c.category.toLowerCase().includes(q));
  }, [commands, query]);

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const execute = (cmd: Command) => {
    setOpen(false);
    cmd.action();
  };

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        display: "flex", alignItems: "flex-start", justifyContent: "center",
        paddingTop: "10vh",
        background: "rgba(0,0,0,0.4)", backdropFilter: "blur(4px)",
        animation: "fadeIn 0.1s ease",
      }}
      onClick={() => setOpen(false)}
    >
      <div
        className={starry ? "sf-glass-card sf-enter" : undefined}
        style={{
          width: 520, maxHeight: 420,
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
            if (e.key === "Enter" && filtered[selectedIdx]) execute(filtered[selectedIdx]);
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder="输入命令..."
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
        <div style={{ maxHeight: starry ? 350 : 360, overflowY: "auto" }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 24, textAlign: "center", color: "var(--text-secondary)", fontSize: 13 }}>
              没有匹配的命令
            </div>
          ) : (
            filtered.map((cmd, i) => (
              <CommandRow
                key={cmd.id}
                selected={i === selectedIdx}
                onHover={() => setSelectedIdx(i)}
                onRun={() => execute(cmd)}
              >
                <span style={{ flex: 1 }}>{cmd.label}</span>
                <span style={{ fontSize: 11, color: "var(--text-secondary)", opacity: 0.6 }}>{cmd.category}</span>
                {cmd.shortcut && (
                  <span style={{
                    fontSize: 11, padding: "2px 6px", borderRadius: 4,
                    // 星夜流心下 --bg-primary 是透明的，小标签改用半透明的 --bg-tertiary 做底
                    background: starry ? "var(--bg-tertiary)" : "var(--bg-primary)", color: "var(--text-secondary)",
                  }}>
                    {cmd.shortcut}
                  </span>
                )}
              </CommandRow>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
