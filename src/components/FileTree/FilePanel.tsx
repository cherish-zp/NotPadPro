import React, { useState, useEffect, useRef, useCallback, memo } from "react";
import { FolderOpen, FileText, ChevronRight, ChevronDown, Plus, Search, StickyNote, Trash2, Eye, EyeOff, Shield, FolderMinus } from "lucide-react";
import { useEditorStore } from "@/store/editorStore";
import { useTabStore } from "@/store/tabStore";
import TabItem from "@/components/TabBar/TabItem";
import TabContextMenu from "@/components/TabBar/TabContextMenu";
import ContextMenu from "@/components/Common/ContextMenu";
import Modal from "@/components/Common/Modal";
import { removeNodeByPath, findTabsForDeletion, buildTargetPath, isSameOrAncestorPath, moveNodeInTree, buildMovedPath, buildFileTreeNodes, buildFolderRoot, filterHiddenPreservingRoot, filterTreeByQuery, syncFolderRoots } from "./fileTreeUtils";
import { FILE_RENAMED_EVENT, renameTabPersisted } from "@/utils/tabRename";
import { tabMoveBounds } from "@/utils/tabOrder";
import { noteTabEntries } from "@/utils/noteTabs";
import { classifyFileExtension } from "@/utils/quarantine";
import { openPathAsTab, languageForPath } from "@/utils/openFile";
import { useTauri } from "@/hooks/useTauri";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import { useRipple } from "@/components/Common/Ripple";
import { scrollContainerStyle } from "./panelLayout";
import type { TabColor, FileTreeNode } from "@/types";

type TreeNode = FileTreeNode;

/**
 * 侧边栏内容面板：便签列表与文件树是两个独立面板（SidebarRail 分别有入口），
 * 不再上下叠放。导出 NotesPanel / FileTreePanel 供 SidebarContent 按 activeSidebarView 渲染。
 */

export default function NotesPanel() {
  return <NotesSection />;
}

export function FileTreePanel() {
  return <FileTreeSection />;
}

interface PanelIconButtonProps {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
  /** 开关型按钮的当前态（如「搜索」展开中）：开启时用强调色 / 选中态；非开关按钮不传 */
  active?: boolean;
}

/**
 * 面板头部的小图标按钮（24×24）。
 *
 * 星夜流心：挂 sf-icon-btn（开启的开关再加 sf-active）并接入点击光波；悬停发光 / 按下缩放 /
 * focus 发光环由样式表负责，所以不再写会盖掉类样式的内联 color / background，也不挂悬停脚本。
 * 其它皮肤保持原有内联样式与悬停脚本，不产生任何皮肤专属 DOM
 *（无障碍属性同样只在星夜下补，保证其它皮肤的 DOM 与改造前完全一致）。
 */
function PanelIconButton({ title, onClick, children, active = false }: PanelIconButtonProps) {
  const starry = useStarrySkin();
  const ripple = useRipple(starry);

  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={starry ? title : undefined}
      className={starry ? (active ? "sf-icon-btn sf-active" : "sf-icon-btn") : undefined}
      onPointerDown={ripple.onPointerDown}
      style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        width: 24, height: 24, borderRadius: 6,
        // 星夜：color / background 交给 .sf-icon-btn / .sf-active（内联值会盖掉类样式）
        color: starry ? undefined : active ? "var(--accent)" : "var(--text-secondary)",
        background: starry ? undefined : active ? "var(--bg-hover)" : "transparent",
        cursor: "pointer",
      }}
      onMouseEnter={starry ? undefined : (e) => (e.currentTarget.style.background = "var(--bg-hover)")}
      onMouseLeave={starry ? undefined : (e) => { if (!active) e.currentTarget.style.background = "transparent"; }}
    >
      {children}
      {ripple.layer}
    </button>
  );
}

interface PanelSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}

/**
 * 面板头部的搜索框。星夜流心挂 sf-input（深海蓝底 + 聚焦发光由样式表负责，不再写会盖掉
 * 类样式的内联 background / border / color）；其它皮肤保持原内联样式。
 */
function PanelSearchInput({ value, onChange, placeholder }: PanelSearchInputProps) {
  const starry = useStarrySkin();
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      autoFocus
      className={starry ? "sf-input" : undefined}
      style={{
        width: "100%", padding: "4px 8px", fontSize: 12,
        background: starry ? undefined : "var(--bg-primary)",
        border: starry ? undefined : "1px solid var(--border)",
        borderRadius: 6,
        color: starry ? undefined : "var(--text-primary)",
        outline: "none",
      }}
    />
  );
}

/* ──────────── 便签区域 ──────────── */
function NotesSection() {
  const tabs = useTabStore((s) => s.tabs);
  const activeTabId = useTabStore((s) => s.activeTabId);
  const addTab = useTabStore((s) => s.addTab);
  const closeTab = useTabStore((s) => s.closeTab);
  const setActiveTab = useTabStore((s) => s.setActiveTab);
  const setTabColor = useTabStore((s) => s.setTabColor);
  const closeOthers = useTabStore((s) => s.closeOthers);
  const closeAll = useTabStore((s) => s.closeAll);
  const reorderTabs = useTabStore((s) => s.reorderTabs);
  const moveTabUp = useTabStore((s) => s.moveTabUp);
  const moveTabDown = useTabStore((s) => s.moveTabDown);
  const togglePinTab = useTabStore((s) => s.togglePinTab);

  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);
  // 打开本地文件（mac 文件选择器）：与既有 useTauri 流程一致，仅聚焦「选择后打开」
  const { readFile, detectEncoding, openDialog } = useTauri();
  const openPicker = async () => {
    try {
      const picked = await openDialog();
      if (picked) await openPathAsTab(picked, { readFile, detectEncoding });
    } catch {
      /* 非 Tauri 环境忽略 */
    }
  };
  useEffect(() => {
    if (!newMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) setNewMenuOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [newMenuOpen]);
  const [filter, setFilter] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; tabId: string } | null>(null);

  // 拖拽排序（Pointer 事件实现，不依赖 HTML5 DnD——Tauri 在 macOS 上开启原生拖放
  // 拦截后 WebView 内的 HTML5 拖拽不会触发）。indicator 为当前落点（行 + 上/下）
  const [indicator, setIndicator] = useState<{ index: number; pos: "above" | "below" } | null>(null);
  const indicatorRef = useRef(indicator);
  indicatorRef.current = indicator;
  const listRef = useRef<HTMLDivElement>(null);
  // 指针拖拽会话：按下记录起点，移动超过阈值才算拖拽（与点击区分）
  const dragState = useRef<{ index: number; startY: number; active: boolean } | null>(null);
  // 拖过的行在 pointerup 后会派发 click，置位以防误切换选中便签
  const suppressClickRef = useRef(false);
  // 便签列表 = 全量 tabs 去掉 HTTP 请求文件（kind==="http"，独立于便签，由 HTTP 面板管理）；
  // entries 带 storeIndex：拖拽 reorderTabs 需要映射回 store 全量索引
  const noteEntries = noteTabEntries(tabs);
  const noteEntriesRef = useRef(noteEntries);
  noteEntriesRef.current = noteEntries;

  // 按下便签行：记录拖拽起点（搜索过滤时列表是子集、索引与 store 不对齐，禁用拖拽）
  const handleRowPointerDown = useCallback((e: React.PointerEvent, index: number) => {
    if (filter || e.button !== 0) return;
    // 关闭按钮 / 重命名输入框上的按下不触发拖拽
    if ((e.target as HTMLElement).closest("button, input")) return;
    suppressClickRef.current = false;
    dragState.current = { index, startY: e.clientY, active: false };
  }, [filter]);

  // TabItem 回调统一按 tabId 传参并保持引用稳定：配合 TabItem 的 memo，
  // 单个便签内容变化（击键）不再让列表里其它行跟着重渲染
  const handleSelect = useCallback((id: string) => {
    // 拖拽结束时落在本行上的 click 不切换选中
    if (suppressClickRef.current) return;
    setActiveTab(id);
  }, [setActiveTab]);
  const handleClose = useCallback((id: string) => closeTab(id), [closeTab]);
  const handleRename = useCallback((id: string, name: string) => {
    // 关联磁盘文件的便签：磁盘文件一并重命名；失败提示且不改显示名
    const tab = useTabStore.getState().tabs.find((t) => t.id === id);
    if (!tab) return;
    renameTabPersisted(tab, name).catch((err) => window.alert(`重命名失败：${err}`));
  }, []);
  const handleContextMenu = useCallback((e: React.MouseEvent, id: string) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, tabId: id });
  }, []);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const st = dragState.current;
      if (!st) return;
      if (!st.active) {
        if (Math.abs(e.clientY - st.startY) < 6) return;
        st.active = true;
        suppressClickRef.current = true;
        document.body.style.cursor = "grabbing";
      }
      // 命中测试：指针落在哪一行（置顶区 ↔ 普通区禁止跨区，异区行跳过）
      const rows = listRef.current?.querySelectorAll<HTMLElement>("[data-tab-index]");
      if (!rows || rows.length === 0) return;
      const srcPinned = !!noteEntriesRef.current[st.index]?.tab.pinned;
      let target: { index: number; pos: "above" | "below" } | null = null;
      for (let i = 0; i < rows.length; i++) {
        if (!!noteEntriesRef.current[i]?.tab.pinned !== srcPinned) continue;
        const rect = rows[i].getBoundingClientRect();
        if (e.clientY < rect.top + rect.height / 2) {
          target = { index: i, pos: "above" };
          break;
        }
      }
      if (!target) {
        for (let i = rows.length - 1; i >= 0; i--) {
          if (!!noteEntriesRef.current[i]?.tab.pinned === srcPinned) {
            target = { index: i, pos: "below" };
            break;
          }
        }
      }
      if (!target) return;
      setIndicator((prev) =>
        prev && prev.index === target!.index && prev.pos === target!.pos ? prev : target
      );
    };
    const onPointerUp = () => {
      const st = dragState.current;
      dragState.current = null;
      document.body.style.cursor = "";
      if (st?.active) {
        const drop = indicatorRef.current;
        if (drop) {
          const to = drop.index + (drop.pos === "below" ? 1 : 0);
          // moveTab 为 splice 语义（先移除再插入），源在目标之前时插入点前移一位
          reorderTabs(st.index, st.index < to ? to - 1 : to);
        }
        // click 在 pointerup 之后同步派发，异步复位避免误选中拖过的行
        setTimeout(() => { suppressClickRef.current = false; }, 0);
      }
      setIndicator(null);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
    // reorderTabs 为 store 稳定引用；tabs 经 tabsRef 读取，无需随渲染重挂监听
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 便签列表（不含 HTTP 请求文件）；filtered 保留 entry 以便渲染层拿 storeIndex
  const filteredEntries = filter
    ? noteEntries.filter((e) => e.tab.name.toLowerCase().includes(filter.toLowerCase()))
    : noteEntries;

  // 置顶区与普通区之间的分隔线：画在「最后一张置顶便签」与「第一张普通便签」之间
  const showGroupDivider = (i: number) =>
    i > 0 && !filteredEntries[i].tab.pinned && !!filteredEntries[i - 1]?.tab.pinned;

  // 右键菜单「上移/下移」可用性（按所在区边界钳制；不带搜索过滤，与原全量语义一致）
  const menuBounds = contextMenu
    ? tabMoveBounds(noteEntries.map((e) => e.tab), contextMenu.tabId)
    : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      {/* Header（Porcelain）：简洁标题 + 新建下拉 + 常驻即时过滤搜索框 */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "10px 10px 6px 14px", flexShrink: 0,
      }}>
        <span style={{
          fontSize: 12, fontWeight: 600, color: "var(--text-primary)",
          letterSpacing: "-0.01em",
        }}>
          文件与便签
        </span>
        <div style={{ display: "flex", gap: 2, position: "relative" }}>
          <PanelIconButton title="搜索便签" active={showSearch} onClick={() => setShowSearch(!showSearch)}>
            <Search size={13} />
          </PanelIconButton>
          <div style={{ position: "relative" }}>
            <PanelIconButton
              title="新建（下拉选择类型）"
              onClick={() => setNewMenuOpen((v) => !v)}
              active={newMenuOpen}
            >
              <Plus size={14} />
            </PanelIconButton>
            {newMenuOpen && (
              <div
                ref={newMenuRef}
                style={{
                  position: "absolute", top: "100%", right: 0, marginTop: 6, zIndex: 500,
                  minWidth: 168, padding: 4,
                  background: "var(--bg-elevated, var(--glass-bg-strong))",
                  border: "1px solid var(--border-subtle, var(--border))",
                  borderRadius: 8,
                  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 16px rgba(15, 23, 42, 0.06)",
                  animation: "porcelain-slide-up 160ms cubic-bezier(0.16, 1, 0.3, 1) both",
                }}
              >
                {([
                  ["空白便签", () => addTab()],
                  [".http 请求（内存草稿）", () => addTab({ name: "未命名.http", language: "http", content: "### 示例请求\nGET https://httpbin.org/get\n" })],
                  ["打开本地文件", () => { void openPicker(); }],
                ] as const).map(([label, run]) => (
                  <button
                    key={label}
                    onClick={() => { setNewMenuOpen(false); run(); }}
                    style={{
                      display: "block", width: "100%", textAlign: "left",
                      padding: "6px 10px", fontSize: 12, borderRadius: 6,
                      background: "transparent", border: "none", cursor: "pointer",
                      color: "var(--text-primary)",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filter：28px 高、圆角 6、⌘F 提示（即时过滤当前列表） */}
      <div style={{ padding: "0 10px 6px", flexShrink: 0 }}>
        <div style={{ position: "relative" }}>
          <PanelSearchInput value={filter} onChange={setFilter} placeholder="过滤便签…" />
          {!filter && (
            <span
              aria-hidden
              style={{
                position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)",
                fontSize: 10, color: "var(--text-tertiary)",
                border: "1px solid var(--border)", borderRadius: 4, padding: "1px 5px",
                pointerEvents: "none",
              }}
            >
              ⌘F
            </span>
          )}
        </div>
      </div>

      {/* List */}
      <div style={scrollContainerStyle} ref={listRef}>
        {filteredEntries.length === 0 ? (
          <div style={{
            display: "flex", flexDirection: "column", alignItems: "center",
            justifyContent: "center", padding: "16px 0",
            color: "var(--text-secondary)", fontSize: 12, opacity: 0.5,
          }}>
            <span>{filter ? "没有匹配的便签" : "⌘N 新建便签"}</span>
          </div>
        ) : (
          filteredEntries.map(({ tab }, i) => (
            <React.Fragment key={tab.id}>
              {showGroupDivider(i) && (
                <div style={{ height: 1, background: "var(--border)", margin: "3px 10px" }} />
              )}
              <TabItem
                tab={tab}
                isActive={tab.id === activeTabId}
                onSelect={handleSelect}
                onClose={handleClose}
                onRename={handleRename}
                onContextMenu={handleContextMenu}
                dataTabIndex={i}
                dropIndicator={indicator?.index === i ? indicator.pos : null}
                onRowPointerDown={handleRowPointerDown}
              />
            </React.Fragment>
          ))
        )}
      </div>

      {/* Context menu */}
      {contextMenu && (
        <TabContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          tabId={contextMenu.tabId}
          hasFilePath={!!tabs.find((t) => t.id === contextMenu.tabId)?.filePath}
          pinned={!!tabs.find((t) => t.id === contextMenu.tabId)?.pinned}
          onMoveUp={() => moveTabUp(contextMenu.tabId)}
          onMoveDown={() => moveTabDown(contextMenu.tabId)}
          canMoveUp={!!menuBounds?.canMoveUp}
          canMoveDown={!!menuBounds?.canMoveDown}
          onClose={() => setContextMenu(null)}
          onRename={() => {}}
          onTogglePin={() => togglePinTab(contextMenu.tabId)}
          onSetColor={(color: TabColor | undefined) => setTabColor(contextMenu.tabId, color)}
          onCloseTab={() => closeTab(contextMenu.tabId)}
          onCloseOthers={() => closeOthers(contextMenu.tabId)}
          onCloseAll={() => closeAll()}
          onCopyPath={() => {
            const tab = tabs.find((t) => t.id === contextMenu.tabId);
            if (tab?.filePath) navigator.clipboard.writeText(tab.filePath);
          }}
          onReveal={() => {
            const tab = tabs.find((t) => t.id === contextMenu.tabId);
            if (tab?.filePath) {
              import("@tauri-apps/api/core").then(({ invoke }) => {
                invoke("reveal_in_finder", { path: tab.filePath });
              }).catch(() => {});
            }
          }}
          onSave={() => {
            window.dispatchEvent(new CustomEvent("novaedit:save"));
          }}
        />
      )}
    </div>
  );
}

/* ──────────── 文件树区域（多目录工作区：每个打开的目录是一个根节点） ──────────── */

// 文件树行组件：memo + 父级稳定回调。dragOverPath 传字符串而非布尔值，
// 以便嵌套子行也能更新落点高亮（仅拖拽期间会变，不在击键路径上）
interface TreeNodeRowProps {
  node: TreeNode;
  depth: number;
  dragOverPath: string | null;
  onToggle: (node: TreeNode) => void;
  onContextMenu: (e: React.MouseEvent, node: TreeNode) => void;
  onDragStart: (e: React.DragEvent, node: TreeNode) => void;
  onDragEnd: () => void;
  onDragOver: (e: React.DragEvent, node: TreeNode) => void;
  onDragLeave: (node: TreeNode) => void;
  onDrop: (e: React.DragEvent, node: TreeNode) => void;
}

const TreeNodeRow = memo(function TreeNodeRow({
  node,
  depth,
  dragOverPath,
  onToggle,
  onContextMenu,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
}: TreeNodeRowProps) {
  const starry = useStarrySkin();
  // 该行是否就是当前激活标签对应的文件。选择器返回布尔值：只有「选中状态真的翻转」的行会重渲染，
  // 击键替换 tabs 数组不会让文件树跟着重渲染；非星夜皮肤恒为 false，等于没有这次订阅
  const selected = useTabStore((s) =>
    starry && !node.isDir && s.tabs.find((t) => t.id === s.activeTabId)?.filePath === node.path
  );
  // 非星夜时悬停脚本直接往行上写内联 background，而它不在 React 的 style 里——换到星夜时
  // 不会被 React 清掉，残留的内联值会盖掉 .sf-item:hover / .sf-selected 的底色，这里手动清
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (starry && rowRef.current) rowRef.current.style.background = "";
  }, [starry]);

  return (
    <div>
      <div
        ref={rowRef}
        draggable
        onDragStart={(e) => onDragStart(e, node)}
        onDragEnd={onDragEnd}
        onClick={() => onToggle(node)}
        onContextMenu={(e) => onContextMenu(e, node)}
        onDragOver={node.isDir ? (e) => onDragOver(e, node) : undefined}
        onDragLeave={node.isDir ? () => onDragLeave(node) : undefined}
        onDrop={node.isDir ? (e) => onDrop(e, node) : undefined}
        className={starry ? (selected ? "sf-item sf-selected sf-flow-line sf-flow-border" : "sf-item") : undefined}
        style={{
          display: "flex", alignItems: "center", gap: 4,
          padding: "3px 8px 3px " + (8 + depth * 16) + "px",
          fontSize: 13, cursor: "pointer",
          // 星夜：文字色 / 悬停底色交给 .sf-item / .sf-selected
          color: starry ? undefined : "var(--text-primary)",
          borderRadius: 4,
          outline: dragOverPath === node.path && node.isDir ? "1px dashed var(--accent)" : "none",
          outlineOffset: -1,
          // 星夜：流光边框 / 指示线的定位与裁切
          position: starry ? "relative" : undefined,
          overflow: starry ? "hidden" : undefined,
        }}
        onMouseEnter={starry ? undefined : (e) => { if (dragOverPath !== node.path) e.currentTarget.style.background = "var(--bg-hover)"; }}
        onMouseLeave={starry ? undefined : (e) => { if (dragOverPath !== node.path) e.currentTarget.style.background = "none"; }}
      >
        {node.isDir ? (
          node.expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />
        ) : (
          <span style={{ width: 14 }} />
        )}
        {node.isDir ? <FolderOpen size={14} style={{ color: "var(--warning)" }} /> : <FileText size={14} />}
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{node.name}</span>
      </div>
      {node.isDir && node.expanded && node.children?.map((child) => (
        <TreeNodeRow
          key={child.path}
          node={child}
          depth={depth + 1}
          dragOverPath={dragOverPath}
          onToggle={onToggle}
          onContextMenu={onContextMenu}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        />
      ))}
    </div>
  );
});

// 树更新工具（纯函数，模块级）：递归定位目标节点；未命中的子树保留原引用，
// 避免整棵树换新身份击穿 TreeNodeRow 的 memo
function updateTreeNodes(
  nodes: TreeNode[],
  match: (n: TreeNode) => TreeNode | null
): TreeNode[] {
  let changed = false;
  const next = nodes.map((n) => {
    const replaced = match(n);
    if (replaced) {
      changed = true;
      return replaced;
    }
    if (n.children) {
      const nextChildren = updateTreeNodes(n.children, match);
      if (nextChildren !== n.children) {
        changed = true;
        return { ...n, children: nextChildren };
      }
    }
    return n;
  });
  return changed ? next : nodes;
}

function FileTreeSection() {
  const openFolders = useEditorStore((s) => s.openFolders);
  const addOpenFolder = useEditorStore((s) => s.addOpenFolder);
  const removeOpenFolder = useEditorStore((s) => s.removeOpenFolder);
  const addTab = useTabStore((s) => s.addTab);
  // 不再订阅整个 tabs：击键会替换 tabs 数组引用导致整棵文件树重渲染。
  // tabs 仅在删除/拖拽等事件回调里用到，改为 getState() 即时读取
  const closeTab = useTabStore((s) => s.closeTab);
  const [tree, setTree] = useState<TreeNode[]>([]);
  const treeRef = useRef<TreeNode[]>([]);
  treeRef.current = tree;
  const [fileContextMenu, setFileContextMenu] = useState<{ x: number; y: number; node: TreeNode } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<TreeNode | null>(null);
  const [dragOverPath, setDragOverPath] = useState<string | null>(null);
  const [fileSearchQuery, setFileSearchQuery] = useState("");
  const [showFileSearch, setShowFileSearch] = useState(false);
  const [showHidden, setShowHidden] = useState(() => {
    try { return localStorage.getItem("npp-show-hidden") === "true"; } catch { return false; }
  });
  const setFilePath = useTabStore((s) => s.setFilePath);
  const { readFile, detectEncoding } = useTauri();

  const toggleShowHidden = () => {
    setShowHidden((prev) => {
      const next = !prev;
      try { localStorage.setItem("npp-show-hidden", String(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const loadRoot = async (folderPath: string): Promise<TreeNode | null> => {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const entries = await invoke<Array<{ name: string; path: string; is_dir: boolean }>>("list_directory", { path: folderPath });
      // 打开的文件夹本身作为根节点，子项收在其下展开
      return buildFolderRoot(folderPath, entries)[0];
    } catch { return null; /* 文件夹可能已不存在 */ }
  };

  const handleOpenFolder = async () => {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const path = await invoke<string | null>("open_folder_dialog");
      if (path) {
        addOpenFolder(path); // openFolders 变化会触发下方同步 effect 追加根节点
      }
    } catch { /* Dev mode fallback */ }
  };

  // openFolders 变化（打开/拖入/移除目录 / 启动恢复）时同步根节点：
  // 追加新目录的根节点，移除已关闭目录的根节点；已有根节点的展开状态原样保留
  useEffect(() => {
    let cancelled = false;
    setTree((prev) => syncFolderRoots(prev, openFolders).next);
    const { toLoad } = syncFolderRoots(treeRef.current, openFolders);
    const loadMissing = async () => {
      for (const p of toLoad) {
        const root = await loadRoot(p);
        if (cancelled || !root) continue;
        setTree((prev) => (prev.some((r) => r.path === root.path) ? prev : [...prev, root]));
      }
    };
    void loadMissing();
    return () => { cancelled = true; };
    // 仅依赖 openFolders，避免每次渲染重复同步
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openFolders]);

  // 便签重命名磁盘文件后，刷新文件所在的目录，避免文件树显示旧文件名
  useEffect(() => {
    const handler = (e: Event) => {
      const dir = (e as CustomEvent).detail?.dir;
      if (typeof dir === "string") void refreshDir(dir);
    };
    window.addEventListener(FILE_RENAMED_EVENT, handler);
    return () => window.removeEventListener(FILE_RENAMED_EVENT, handler);
    // refreshDir 通过函数式 setTree 更新状态，此处仅需绑定一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 树更新工具：见模块级 updateTreeNodes

  const toggleNode = useCallback(async (node: TreeNode) => {
    if (!node.isDir) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        // 打开前先移除 macOS 隔离属性，避免下载的文件弹出安全警告
        const safety = classifyFileExtension(node.name);
        if (safety !== "caution") {
          invoke("remove_quarantine", { path: node.path, recursive: false }).catch(() => {});
        }
        // 共享打开管线：编码检测（失败回落 UTF-8）+ 语言推断 + addTab
        await openPathAsTab(node.path, { detectEncoding, readFile });
      } catch {
        // 读取失败兜底：建空 tab，保留文件名与语言
        addTab({
          name: node.name,
          filePath: node.path,
          content: "",
          language: languageForPath(node.path),
        });
      }
      return;
    }

    setTree((prev) =>
      updateTreeNodes(prev, (n) => {
        if (n.path !== node.path) return null;
        const expanded = !n.expanded;
        return { ...n, expanded };
      })
    );

    if (!node.expanded && (!node.children || node.children.length === 0)) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const entries = await invoke<Array<{ name: string; path: string; is_dir: boolean }>>("list_directory", { path: node.path });
        setTree((prev) =>
          updateTreeNodes(prev, (n) => {
            if (n.path !== node.path) return null;
            return {
              ...n,
              expanded: true,
              children: entries.map((e) => ({ name: e.name, path: e.path, isDir: e.is_dir, children: e.is_dir ? [] : undefined, expanded: false })),
            };
          })
        );
      } catch { /* ignore */ }
    }
  }, [addTab, detectEncoding, readFile]);

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("delete_file", { path: target.path });
      setTree((prev) => removeNodeByPath(prev, target.path));
      // 删除的是打开的根目录时，同步从工作区移除，避免下次同步又加载回来
      if (openFolders.includes(target.path)) removeOpenFolder(target.path);
      findTabsForDeletion(useTabStore.getState().tabs, target.path, target.isDir).forEach((t) => closeTab(t.id));
    } catch (err) {
      window.alert(`删除失败：${err}`);
    } finally {
      setConfirmDelete(null);
    }
  };

  const refreshDir = useCallback(async (dirPath: string) => {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const entries = await invoke<Array<{ name: string; path: string; is_dir: boolean }>>("list_directory", { path: dirPath });
      setTree((prev) =>
        updateTreeNodes(prev, (n) => {
          if (n.path === dirPath && n.isDir) {
            return { ...n, children: buildFileTreeNodes(entries) };
          }
          return null;
        })
      );
    } catch {
      /* ignore */
    }
  }, []);

  const handleDropOnDir = useCallback(async (e: React.DragEvent, target: TreeNode) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverPath(null);
    const sourcePath = e.dataTransfer.getData("application/x-node-path");
    const sourceIsDir = e.dataTransfer.getData("application/x-node-isdir") === "true";
    if (!sourcePath || sourcePath === target.path) return;
    if (sourceIsDir && isSameOrAncestorPath(sourcePath, target.path)) {
      window.alert("不能将文件夹移动到自身或其子目录中。");
      return;
    }
    const sourceName = sourcePath.split(/[\\/]/).pop() || sourcePath;
    const newPath = buildTargetPath(target.path, sourceName);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const entries = await invoke<Array<{ name: string; path: string; is_dir: boolean }>>("list_directory", { path: target.path });
      if (entries.some((en) => en.name === sourceName)) {
        window.alert(`目标文件夹已存在同名项「${sourceName}」，已取消移动。`);
        return;
      }
      await invoke("rename_file", { oldPath: sourcePath, newPath });
      setTree((prev) => moveNodeInTree(prev, sourcePath, target.path));
      void refreshDir(target.path);
      const sourcePrefix = sourcePath.endsWith("/") ? sourcePath : sourcePath + "/";
      useTabStore
        .getState()
        .tabs.filter((t) => !!t.filePath && (t.filePath === sourcePath || (sourceIsDir && t.filePath.startsWith(sourcePrefix))))
        .forEach((t) => setFilePath(t.id, buildMovedPath(t.filePath!, sourcePath, newPath, sourceIsDir)));
    } catch (err) {
      window.alert(`移动失败：${err}`);
    }
  }, [refreshDir, setFilePath]);

  // 文件树行回调：全部稳定引用，配合 TreeNodeRow 的 memo
  const handleNodeToggle = toggleNode;
  const handleNodeContextMenu = useCallback((e: React.MouseEvent, node: TreeNode) => {
    e.preventDefault();
    e.stopPropagation();
    setFileContextMenu({ x: e.clientX, y: e.clientY, node });
  }, []);
  const handleNodeDragStart = useCallback((e: React.DragEvent, node: TreeNode) => {
    e.dataTransfer.setData("application/x-node-path", node.path);
    e.dataTransfer.setData("application/x-node-isdir", String(node.isDir));
    e.dataTransfer.effectAllowed = "move";
  }, []);
  const handleNodeDragEnd = useCallback(() => setDragOverPath(null), []);
  const handleNodeDragOver = useCallback((e: React.DragEvent, node: TreeNode) => {
    if (!node.isDir) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setDragOverPath((prev) => (prev === node.path ? prev : node.path));
  }, []);
  const handleNodeDragLeave = useCallback((node: TreeNode) => {
    setDragOverPath((prev) => (prev === node.path ? null : prev));
  }, []);
  const handleNodeDrop = handleDropOnDir;

  const renderTreeNodeRow = (node: TreeNode) => (
    <TreeNodeRow
      key={node.path}
      node={node}
      depth={0}
      dragOverPath={dragOverPath}
      onToggle={handleNodeToggle}
      onContextMenu={handleNodeContextMenu}
      onDragStart={handleNodeDragStart}
      onDragEnd={handleNodeDragEnd}
      onDragOver={handleNodeDragOver}
      onDragLeave={handleNodeDragLeave}
      onDrop={handleNodeDrop}
    />
  );

  const filteredTree = (() => {
    let result = tree;
    if (!showHidden) result = filterHiddenPreservingRoot(result);
    if (fileSearchQuery) result = filterTreeByQuery(result, fileSearchQuery);
    return result;
  })();

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      {/* Header */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "8px 10px 6px 12px", flexShrink: 0,
      }}>
        <span style={{
          fontSize: 11, fontWeight: 700, color: "var(--text-secondary)",
          textTransform: "uppercase", letterSpacing: "0.08em",
          display: "flex", alignItems: "center", gap: 4,
        }}>
          <FolderOpen size={12} /> 文件
        </span>
        <div style={{ display: "flex", gap: 2 }}>
          <PanelIconButton
            title="搜索文件"
            active={showFileSearch}
            onClick={() => { setShowFileSearch(!showFileSearch); if (showFileSearch) setFileSearchQuery(""); }}
          >
            <Search size={12} />
          </PanelIconButton>
          <PanelIconButton
            title={showHidden ? "隐藏以点开头的文件" : "显示隐藏文件"}
            active={showHidden}
            onClick={toggleShowHidden}
          >
            {showHidden ? <Eye size={12} /> : <EyeOff size={12} />}
          </PanelIconButton>
          <PanelIconButton title="打开文件夹" onClick={handleOpenFolder}>
            <FolderOpen size={13} />
          </PanelIconButton>
        </div>
      </div>

      {/* Search input */}
      {showFileSearch && tree.length > 0 && (
        <div style={{ padding: "4px 10px", flexShrink: 0 }}>
          <PanelSearchInput
            value={fileSearchQuery}
            onChange={setFileSearchQuery}
            placeholder="搜索文件或文件夹..."
          />
        </div>
      )}

      {/* Tree */}
      <div style={scrollContainerStyle}>
        {tree.length === 0 ? (
          <div style={{
            display: "flex", flexDirection: "column", alignItems: "center",
            justifyContent: "center", padding: "24px 12px", gap: 10,
            color: "var(--text-secondary)", fontSize: 12,
          }}>
            <FolderOpen size={26} style={{ opacity: 0.4 }} />
            <span style={{ opacity: 0.7 }}>未打开文件夹</span>
            <button
              onClick={handleOpenFolder}
              style={{
                padding: "7px 16px", borderRadius: 8, fontSize: 12, fontWeight: 600,
                // 「强调色上的文字」必须是不透明实色：星夜流心下 --bg-solid 是午夜蓝；
                // 其它皮肤未定义 --bg-solid，回落为原来的 #fff
                background: "var(--accent)", color: "var(--bg-solid, #fff)", cursor: "pointer", border: "none",
              }}
            >
              打开文件夹
            </button>
          </div>
        ) : (
          filteredTree.length === 0 ? (
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "center",
              padding: "24px 12px", color: "var(--text-secondary)", fontSize: 12, opacity: 0.6,
            }}>
              没有匹配的文件
            </div>
          ) : (
            filteredTree.map((node) => renderTreeNodeRow(node))
          )
        )}
      </div>

      {fileContextMenu && (
        <ContextMenu
          x={fileContextMenu.x}
          y={fileContextMenu.y}
          items={[
            ...(openFolders.includes(fileContextMenu.node.path)
              ? [{
                  label: "从文件面板移除（不删除磁盘文件）",
                  icon: <FolderMinus size={14} />,
                  action: () => removeOpenFolder(fileContextMenu.node.path),
                }]
              : []),
            {
              label: fileContextMenu.node.isDir ? "清除文件夹隔离属性" : "清除隔离属性",
              icon: <Shield size={14} />,
              action: () => {
                const node = fileContextMenu.node;
                import("@tauri-apps/api/core").then(({ invoke }) => {
                  invoke("remove_quarantine", { path: node.path, recursive: node.isDir })
                    .then(() => {
                      // 静默成功
                    })
                    .catch((err) => {
                      window.alert("清除隔离属性失败：" + err);
                    });
                }).catch(() => {});
              },
            },
            {
              label: fileContextMenu.node.isDir ? "删除文件夹" : "删除文件",
              icon: <Trash2 size={14} />,
              danger: true,
              action: () => setConfirmDelete(fileContextMenu.node),
            },
          ]}
          onClose={() => setFileContextMenu(null)}
        />
      )}

      <Modal
        isOpen={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title={confirmDelete?.isDir ? "删除文件夹" : "删除文件"}
        maxWidth="420px"
        showClose={false}
      >
        <p style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.6, margin: 0 }}>
          确定要删除「{confirmDelete?.name}」吗？此操作不可撤销。
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 20 }}>
          <button
            onClick={() => setConfirmDelete(null)}
            style={{
              padding: "7px 16px", borderRadius: 8, fontSize: 13,
              background: "var(--bg-hover)", color: "var(--text-primary)", cursor: "pointer", border: "none",
            }}
          >
            取消
          </button>
          <button
            onClick={handleConfirmDelete}
            style={{
              padding: "7px 16px", borderRadius: 8, fontSize: 13,
              // 实色按钮上的文字同理：星夜流心下用 --bg-solid（比白色在这个底色上更清晰），其它皮肤回落 #fff
              background: "var(--error)", color: "var(--bg-solid, #fff)", cursor: "pointer", border: "none", fontWeight: 600,
            }}
          >
            删除
          </button>
        </div>
      </Modal>
    </div>
  );
}
