import React, { memo, useState, useRef, useCallback } from "react";
import { X, Pin, Globe, FileText, FileCode2, Braces, KeyRound } from "lucide-react";
import { fileTypeMeta, shortParent } from "@/utils/fileMeta";
import type { FileKind } from "@/utils/fileMeta";
import type { Tab } from "@/types";
import { useStarrySkin } from "@/hooks/useStarrySkin";

interface TabItemProps {
  tab: Tab;
  isActive: boolean;
  /** 回调统一按 tabId 传参：父级可以用 useCallback 提供稳定引用，配合 memo 跳过无关重渲染 */
  onSelect: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onRename: (tabId: string, name: string) => void;
  onContextMenu: (e: React.MouseEvent, tabId: string) => void;
  /** 落点指示线相对本行的位置 */
  dropIndicator?: "above" | "below" | null;
  /** 拖拽排序：行在列表中的序号（写入 data-tab-index 供命中测试） */
  dataTabIndex?: number;
  /** 拖拽排序：在行上按下指针时触发（父级监听 window 的 pointermove/up 完成排序）；
   *  第二个参数为本行的 dataTabIndex */
  onRowPointerDown?: (e: React.PointerEvent, tabIndex: number) => void;
}

/** 文件类型小图标（Porcelain 第一行）：低饱和识别色由 fileTypeMeta 提供 */
const KIND_ICONS: Record<FileKind, typeof Globe> = {
  http: Globe,
  markdown: FileText,
  env: KeyRound,
  json: Braces,
  code: FileCode2,
  text: FileText,
};

/** 便签第二行的时间戳：HH:mm（无路径内存便签展示创建时间） */
function shortTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function TabItem({
  tab,
  isActive,
  onSelect,
  onClose,
  onRename,
  onContextMenu,
  dropIndicator,
  dataTabIndex,
  onRowPointerDown,
}: TabItemProps) {
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState(tab.name);
  const [hovered, setHovered] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // 星夜流心：行 / 圆点 / 关闭按钮的主题动效由 sf- 工具类负责；其它皮肤走原内联样式与悬停脚本
  const starry = useStarrySkin();

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditing(true);
    setEditValue(tab.name);
    setTimeout(() => inputRef.current?.select(), 10);
  };

  const handleRename = () => {
    if (editValue.trim()) onRename(tab.id, editValue.trim());
    setEditing(false);
  };

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => onRowPointerDown?.(e, dataTabIndex ?? -1),
    [onRowPointerDown, dataTabIndex]
  );

  return (
    <div
      onClick={() => onSelect(tab.id)}
      onContextMenu={(e) => onContextMenu(e, tab.id)}
      onDoubleClick={handleDoubleClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      data-tab-index={dataTabIndex}
      // 星夜：补无障碍属性（其它皮肤不补，保证 DOM 与改造前完全一致）
      aria-selected={starry ? isActive : undefined}
      className={starry ? (isActive ? "sf-item sf-selected sf-flow-line sf-flow-border" : "sf-item") : undefined}
      onPointerDown={onRowPointerDown ? handlePointerDown : undefined}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 0,
        // Porcelain 卡片式条目：左右留白 + 圆角 + 行间呼吸感（文件列表不再是密铺表格）
        margin: "0 8px 2px",
        padding: "6px 6px 6px 0",
        cursor: "pointer",
        // 星夜：选中 / 悬停底色交给 .sf-selected / .sf-item:hover，不再写内联 background。
        // 其它皮肤：选中 = 冷蓝浅底（--row-selected，替代发灰的旧底色），悬停 = 圆角灰底
        background: starry
          ? undefined
          : isActive
            ? "var(--row-selected, var(--bg-secondary))"
            : (hovered ? "var(--bg-hover)" : "transparent"),
        // 左侧 2px 强调条始终保留占位（动效不改变布局）；星夜时不再上色，指示线改由 .sf-flow-line 的伪元素绘制
        borderLeft: !starry && isActive ? `2px solid ${tab.color || "var(--accent)"}` : "2px solid transparent",
        // 星夜：颜色 / 阴影的过渡交给 .sf-item
        transition: starry ? undefined : "background 0.15s",
        position: "relative",
        minHeight: 30,
        // 星夜：圆角 + 裁切，供流光边框 / 指示线使用
        borderRadius: 8,
        overflow: starry ? "hidden" : undefined,
      }}
    >
      {/* 落点指示线：拖拽排序时显示在行的上/下边缘 */}
      {dropIndicator && (
        <div
          style={{
            position: "absolute",
            left: 6,
            right: 4,
            height: 2,
            borderRadius: 1,
            background: "var(--accent)",
            boxShadow: "0 0 4px var(--accent)",
            pointerEvents: "none",
            zIndex: 2,
            // 星夜下行被裁切（overflow:hidden）：指示线贴行内缘才能完整可见
            ...(dropIndicator === "above" ? { top: starry ? 0 : -1 } : { bottom: starry ? 0 : -1 }),
          }}
        />
      )}

      {/* Color dot - inline with name area */}
      <div style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        flex: 1,
        minWidth: 0, // critical for flex text truncation
        paddingLeft: 8,
      }}>
        {/* 文件类型精致小图标（低饱和识别色，替代彩色圆点） */}
        {(() => {
          const meta = fileTypeMeta(tab.name);
          const Icon = KIND_ICONS[meta.kind];
          return (
            <span data-kind-icon={meta.kind} style={{ display: "flex", alignItems: "center", paddingLeft: 8, flexShrink: 0 }}>
              <Icon size={13} style={{ color: meta.color, flexShrink: 0 }} />
            </span>
          );
        })()}

        {/* Tab name or edit input */}
        {editing ? (
          <input
            ref={inputRef}
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onBlur={handleRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleRename();
              if (e.key === "Escape") setEditing(false);
            }}
            style={{
              flex: 1,
              fontSize: 13,
              background: "var(--bg-primary)",
              border: "1px solid var(--accent)",
              borderRadius: 4,
              padding: "2px 6px",
              color: "var(--text-primary)",
              outline: "none",
              minWidth: 0,
              lineHeight: 1.4,
            }}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
            <span
              style={{
                fontSize: 13,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                // 名称必须清晰可读：始终用主文字色，激活项加粗区分
                color: "var(--text-primary)",
                fontWeight: isActive ? 600 : 400,
                lineHeight: 1.4,
              }}
              title={tab.name}
            >
              {tab.name}
            </span>
            {/* 第二行：简短父目录（省略冗长前缀）或便签创建时间；完整路径在 Tooltip */}
            {tab.filePath ? (
              <span
                style={{
                  fontSize: 11,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  color: "var(--text-muted, var(--text-tertiary))",
                  lineHeight: 1.2,
                }}
                title={tab.filePath}
              >
                {shortParent(tab.filePath) || tab.filePath}
              </span>
            ) : (
              <span
                style={{
                  fontSize: 11,
                  color: "var(--text-muted, var(--text-tertiary))",
                  lineHeight: 1.2,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {shortTime(tab.createdAt)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Right side: pin + dirty dot + close button */}
      <div style={{
        display: "flex",
        alignItems: "center",
        gap: 4,
        flexShrink: 0,
        paddingLeft: 4,
        paddingRight: 2,
      }}>
        {/* Pinned indicator */}
        {tab.pinned && !editing && (
          <Pin size={11} style={{ color: "var(--accent)", flexShrink: 0 }} fill="var(--accent)" />
        )}

        {/* Dirty indicator */}
        {tab.dirty && !editing && (
          <span style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: "var(--warning)",
            flexShrink: 0,
          }} />
        )}

        {/* Close button：默认隐藏，仅在悬停（或当前行）优雅淡入——降低视觉噪音 */}
        {(hovered || isActive) && !editing && (
          <button
            onClick={(e) => { e.stopPropagation(); onClose(tab.id); }}
            title={starry ? "关闭" : undefined}
            aria-label={starry ? "关闭" : undefined}
            className={starry ? "sf-close" : undefined}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 20,
              height: 20,
              borderRadius: 4,
              // 星夜：color / background 与悬停反馈交给 .sf-close
              color: starry ? undefined : hovered ? "var(--text-primary)" : "var(--text-secondary)",
              cursor: "pointer",
              flexShrink: 0,
              background: starry ? undefined : "transparent",
              opacity: hovered ? 1 : 0.45,
              transition: "opacity 150ms ease, background 150ms ease",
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
            <X size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

// memo：tab 对象引用仅在自身字段变化时更换，isActive/dropIndicator/dataTabIndex
// 为原始值，回调由父级用 useCallback 稳定——其它便签击键时本行直接跳过重渲染
export default memo(TabItem);
