import React, { useEffect, useRef } from "react";
import { Search, Wrench, Puzzle, Settings, StickyNote, FolderOpen, Globe } from "lucide-react";
import { useEditorStore } from "@/store/editorStore";
import { useSettingsStore } from "@/store/settingsStore";
import { RAIL_VIEWS, resolvePanelView, type RailViewId } from "@/utils/sidebarState";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import { useRipple } from "@/components/Common/Ripple";
import NotesPanel, { FileTreePanel } from "@/components/FileTree/FilePanel";
import GlobalSearch from "@/components/Search/GlobalSearch";
import ToolsPanel from "@/components/Tools/ToolsPanel";
import PluginPanel from "@/components/PluginManager/PluginPanel";
import HttpPanel from "@/components/Http/HttpPanel";

const RAIL_ICONS: Record<RailViewId, typeof StickyNote> = {
  tabs: StickyNote,
  files: FolderOpen,
  search: Search,
  tools: Wrench,
  plugins: Puzzle,
  http: Globe,
};

interface RailIconButtonProps {
  label: string;
  active: boolean;
  /** 星夜流心的悬停色：purple=星河紫，cyan=极光青（其它皮肤不使用） */
  tone: "purple" | "cyan";
  onSelect: () => void;
  children: React.ReactNode;
}

/**
 * 图标栏里的视图按钮。
 *
 * 星夜流心：挂 sf-icon-btn（选中加 sf-active）并接入点击光波；悬停发光 / 按下缩放 /
 * focus 发光环全部由样式表负责，所以不再写会盖掉类样式的内联 color / background / transition，
 * 也不挂悬停脚本。其它皮肤保持原有内联样式与悬停脚本，不产生任何皮肤专属 DOM
 *（无障碍属性同样只在星夜下补，保证其它皮肤的 DOM 与改造前完全一致）。
 */
function RailIconButton({ label, active, tone, onSelect, children }: RailIconButtonProps) {
  const starry = useStarrySkin();
  const ripple = useRipple(starry);

  return (
    <button
      onClick={onSelect}
      title={label}
      aria-label={starry ? label : undefined}
      aria-pressed={starry ? active : undefined}
      data-tone={starry && tone === "purple" ? "purple" : undefined}
      className={starry ? (active ? "sf-icon-btn sf-active" : "sf-icon-btn") : undefined}
      onPointerDown={ripple.onPointerDown}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: 36,
        height: 36,
        borderRadius: 9,
        // 星夜：color / background / transition 交给 .sf-icon-btn / .sf-active（内联值会盖掉类样式）。
        // 属性保持原有书写顺序、星夜专属的追加在末尾——非星夜皮肤序列化出的 style 才与改造前逐字节一致
        color: starry ? undefined : active ? "var(--accent)" : "var(--text-secondary)",
        background: starry ? undefined : active ? "var(--accent-soft)" : "transparent",
        cursor: "pointer",
        transition: starry ? undefined : "all 180ms cubic-bezier(0.4, 0, 0.2, 1)",
        position: "relative",
      }}
      onMouseEnter={
        starry ? undefined : (
          (e) => {
            if (!active) {
              e.currentTarget.style.background = "var(--bg-hover)";
              e.currentTarget.style.color = "var(--text-primary)";
            }
          }
        )
      }
      onMouseLeave={
        starry ? undefined : (
          (e) => {
            if (!active) {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.color = "var(--text-secondary)";
            }
          }
        )
      }
    >
      {active &&
        // 星夜：选中指示条换成样式表里的动态流光条（青→蓝→紫渐变 + 呼吸 + 流动高光）
        (starry ? (
          <span className="sf-indicator" />
        ) : (
          <span
            style={{
              position: "absolute",
              left: -8,
              top: "50%",
              transform: "translateY(-50%)",
              width: 3,
              height: 18,
              borderRadius: 2,
              background: "var(--accent)",
            }}
          />
        ))}
      {children}
      {ripple.layer}
    </button>
  );
}

/**
 * 水晶侧边栏图标栏 — 毛玻璃底 + 精准对齐
 *（星夜流心皮肤换成 sf-rail 深蓝黑半透明玻璃，右缘多一条流心竖条）
 */
export function SidebarRail() {
  const activeView = useEditorStore((s) => s.activeSidebarView);
  const openSidebarView = useEditorStore((s) => s.openSidebarView);
  const setSettingsOpen = useEditorStore((s) => s.setSettingsOpen);
  const starry = useStarrySkin();
  // 底部设置按钮的点击光波（视图按钮各自在 RailIconButton 内取——hook 不能写在 map 里）
  const settingsRipple = useRipple(starry);
  // 非星夜时设置按钮的悬停脚本直接往按钮上写内联 background，而它不在 React 的 style 里——
  // 换到星夜时不会被 React 清掉，残留的内联值会盖掉 .sf-icon-btn:hover 的淡蓝底，这里手动清
  const settingsRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (starry && settingsRef.current) settingsRef.current.style.background = "";
  }, [starry]);

  const isActive = (id: RailViewId) => activeView === id;

  return (
    <div
      className={starry ? "sf-rail" : undefined}
      style={{
        width: 52,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "14px 0",
        gap: 2,
        // 星夜：底色 / 右缘细边 / 毛玻璃交给 .sf-rail；容器成为右缘流心竖条的定位上下文
        borderRight: starry ? undefined : "0.5px solid var(--border)",
        flexShrink: 0,
        background: starry ? undefined : "var(--glass-bg)",
        WebkitBackdropFilter: starry ? undefined : "var(--glass-blur)",
        backdropFilter: starry ? undefined : "var(--glass-blur)",
        position: starry ? "relative" : undefined,
      }}
    >
      {RAIL_VIEWS.map(({ id, label }, index) => {
        const Icon = RAIL_ICONS[id];
        return (
          <RailIconButton
            key={id}
            label={label}
            active={isActive(id)}
            // 悬停色按序号奇偶交替：第 1、3、5 个（便签 / 搜索 / 插件）星河紫，第 2、4、6 个极光青
            tone={index % 2 === 0 ? "purple" : "cyan"}
            onSelect={() => openSidebarView(id)}
          >
            <Icon size={18} strokeWidth={1.8} />
          </RailIconButton>
        );
      })}

      <div style={{ flex: 1 }} />

      <div
        style={{
          width: 32,
          height: 0.5,
          background: "var(--divider)",
          marginBottom: 6,
        }}
      />

      <button
        ref={settingsRef}
        onClick={() => setSettingsOpen(true)}
        title="设置"
        aria-label={starry ? "设置" : undefined}
        className={starry ? "sf-icon-btn" : undefined}
        onPointerDown={settingsRipple.onPointerDown}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 36,
          height: 36,
          borderRadius: 9,
          // 星夜：color / transition 交给 .sf-icon-btn；相对定位给光波层做定位上下文。
          // 属性保持原有书写顺序（设置按钮原本不写 background / position），非星夜皮肤的 DOM 才与改造前一致
          color: starry ? undefined : "var(--text-secondary)",
          cursor: "pointer",
          transition: starry ? undefined : "all 180ms cubic-bezier(0.4, 0, 0.2, 1)",
          position: starry ? "relative" : undefined,
        }}
        onMouseEnter={
          starry ? undefined : (
            (e) => {
              e.currentTarget.style.background = "var(--bg-hover)";
              e.currentTarget.style.color = "var(--text-primary)";
            }
          )
        }
        onMouseLeave={
          starry ? undefined : (
            (e) => {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.color = "var(--text-secondary)";
            }
          )
        }
      >
        <Settings size={18} strokeWidth={1.8} />
        {settingsRipple.layer}
      </button>

      {starry && (
        // 第二条流心竖条：工具栏右缘（与侧栏内容区的交界处），自上而下的流光，
        // 与分隔条那条错峰（-2.2s）；绝对定位不占布局，也不拦截指针
        <span
          className="sf-streak"
          aria-hidden="true"
          style={{
            position: "absolute",
            right: 0,
            top: 0,
            bottom: 0,
            width: 2,
            overflow: "hidden",
            pointerEvents: "none",
            "--streak-delay": "-2.2s",
          } as React.CSSProperties}
        />
      )}
    </div>
  );
}

/** 水晶侧边栏内容面板（星夜流心：sf-panel = 与编辑区同源的统一暗化层，整窗亮度一致） */
export function SidebarContent() {
  const panel = resolvePanelView(useEditorStore((s) => s.activeSidebarView));
  const hasImage = !!useSettingsStore((s) => s.backgroundImage);
  const starry = useStarrySkin();

  return (
    <div
      className={starry ? "sf-panel sf-text-shadow" : undefined}
      style={{
        flex: 1,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
        // 星夜：统一覆盖层（.sf-panel，比编辑区降一档明度）；
        // 其它皮肤：--sidebar-bg（比主背景降一档明度）——分区靠明度差，边界只用 1px 细线、不加阴影
        background: starry ? undefined : hasImage ? "var(--glass-bg)" : "var(--sidebar-bg, var(--bg-primary))",
        WebkitBackdropFilter: !starry && hasImage ? "var(--glass-blur)" : undefined,
        backdropFilter: !starry && hasImage ? "var(--glass-blur)" : undefined,
        borderRight: "1px solid var(--panel-edge, var(--border))",
      }}
    >
      {panel === "notes" ? (
        <NotesPanel />
      ) : panel === "tree" ? (
        <FileTreePanel />
      ) : panel === "search" ? (
        <GlobalSearch />
      ) : panel === "tools" ? (
        <ToolsPanel />
      ) : panel === "plugins" ? (
        <PluginPanel />
      ) : (
        <HttpPanel />
      )}
    </div>
  );
}
