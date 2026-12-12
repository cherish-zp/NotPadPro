import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEditorStore } from "@/store/editorStore";
import { useSettingsStore } from "@/store/settingsStore";
import { useTabStore } from "@/store/tabStore";
import { backgroundToCssUrl } from "@/utils/background";
import { SKIN_SPECS } from "@/utils/skin/skinPlans";
import { resolveBackdropLayers } from "@/utils/skin/backdropResolve";
import {
  readBuyingSkinSelection,
  getCachedInheritedSkin,
  type InheritedSkin,
} from "@/utils/skin/skinInheritance";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import type { QualityLevel } from "@/utils/starryFlow";
import { SidebarRail, SidebarContent } from "./Sidebar";
import TitleBar from "./TitleBar";
import StatusBar from "./StatusBar";
import BackgroundLayer from "./BackgroundLayer";
import FlowingGlass from "./FlowingGlass";
import StarryFlowBackdrop from "./StarryFlowBackdrop";
import EditorContainer from "@/components/Editor/EditorContainer";
import FindReplace from "@/components/Search/FindReplace";
import DiffView from "@/components/Diff/DiffView";
import CommandPalette from "@/components/CommandPalette/CommandPalette";
import QuickOpen from "@/components/Search/QuickOpen";
import GoToLine from "@/components/Search/GoToLine";
// SettingsPanel 较重（含关于/更新检查等），lazy 分包避免进主 chunk；
// 打开设置时才加载，加载期间由下方 Suspense fallback 显示占位卡片
const SettingsPanel = lazy(() => import("@/components/Settings/SettingsPanel"));

/** 大文件阈值：活动标签内容超过 500KB 时背景动画降级为静态，保证编辑流畅 */
const BIG_FILE_LIMIT = 500_000;
/**
 * 星夜流心下叠加「流光星云着色层」时，宇宙渐变层压到的不透明度：
 * 流光皮肤铺在星空之下，只透出光斑的颜色氛围，星空 / 流星 / 极光始终在最上面。
 */
const TINT_BASE_OPACITY = 0.45;
/** 切换文件时编辑区的过渡时长（ms），与样式表里的 --sf-dur-switch 一致 */
const SWITCH_DURATION = 240;

export default function MainLayout() {
  const sidebarVisible = useEditorStore((s) => s.sidebarVisible);
  const settingsOpen = useEditorStore((s) => s.settingsOpen);
  const commandPaletteOpen = useEditorStore((s) => s.commandPaletteOpen);
  const quickOpenOpen = useEditorStore((s) => s.quickOpenOpen);
  const goToLineOpen = useEditorStore((s) => s.goToLineOpen);
  const diffViewOpen = useEditorStore((s) => s.diffViewOpen);
  const skin = useSettingsStore((s) => s.skin);
  const backgroundImage = useSettingsStore((s) => s.backgroundImage);
  const backgroundDim = useSettingsStore((s) => s.backgroundDim);
  const backgroundBlur = useSettingsStore((s) => s.backgroundBlur);
  const backdropSkin = useSettingsStore((s) => s.backdropSkin);
  const activeTabId = useTabStore((s) => s.activeTabId);
  const hasImage = !!backgroundImage;
  const isStarryFlow = skin === "starryFlow";

  // 大文件降级：订阅「是否超过阈值」这个布尔值——内容长度每敲一个字都变，布尔值很少变
  const bigFile = useTabStore(
    (s) => (s.tabs.find((t) => t.id === s.activeTabId)?.content.length ?? 0) >= BIG_FILE_LIMIT
  );
  // 系统「减弱动态效果」或大文件：背景降级为静态
  const reducedMotion = useReducedMotion();
  const animated = !reducedMotion && !bigFile;

  // 背景层组合：背景图 > 星夜流心星空层（皮肤是星夜流心时恒显）+ 可选的流光星云着色层。
  // resolveBackdropLayers 对 "random" 会掷一次随机，放在 useMemo 里只在取值变化时重算。
  const [inherited, setInherited] = useState<InheritedSkin | null>(getCachedInheritedSkin());
  const layers = useMemo(
    () => resolveBackdropLayers({ skin, backdropSkin, inherited, hasImage }),
    [skin, backdropSkin, inherited, hasImage]
  );

  // 星空画布引擎自动降级到 low / static 时挂 sf-low-perf：关闭全部毛玻璃，把省下的算力留给编辑器
  const handleQualityChange = useCallback((level: QualityLevel) => {
    document.documentElement.classList.toggle("sf-low-perf", level === "low" || level === "static");
  }, []);
  useEffect(() => {
    if (!layers.starry) document.documentElement.classList.remove("sf-low-perf");
  }, [layers.starry]);
  useEffect(() => () => document.documentElement.classList.remove("sf-low-perf"), []);

  const [panelWidth, setPanelWidth] = useState(300);
  const [isResizing, setIsResizing] = useState(false);
  // 拖拽侧边栏：mousemove 高频触发，用 rAF 节流为每帧最多一次 setState
  const resizeRafRef = useRef<number | null>(null);
  const pendingWidthRef = useRef<number | null>(null);
  // 切换文件时编辑区的平滑过渡（不重挂载编辑器，只在容器上播一段入场动画）
  const editorAreaRef = useRef<HTMLDivElement>(null);
  const lastAnimatedTabRef = useRef<string | null>(null);

  // 继承捕影皮肤：启动读一次 plist（模块层缓存，后续调用零 IPC）
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const inh = await readBuyingSkinSelection((cmd) => invoke<string | null>(cmd));
        if (alive) setInherited(inh);
      } catch {
        // 非 Tauri 环境：保持 null → 回落 aurora
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 卸载时取消未执行的 rAF，避免对已卸载组件 setState
  useEffect(() => {
    return () => {
      if (resizeRafRef.current !== null) cancelAnimationFrame(resizeRafRef.current);
    };
  }, []);

  // 切换文件：编辑区淡入上浮（180–300ms）。首次挂载不播。
  useEffect(() => {
    const el = editorAreaRef.current;
    const previous = lastAnimatedTabRef.current;
    lastAnimatedTabRef.current = activeTabId;
    if (!el || previous === null || previous === activeTabId) return;
    if (!isStarryFlow || reducedMotion) return;
    if (typeof el.animate !== "function") return;
    try {
      // 上一次还没播完就又切换：先取消，避免叠在一起越叠越暗
      el.getAnimations().forEach((anim) => anim.cancel());
      el.animate(
        [
          { opacity: 0.25, transform: "translateY(4px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: SWITCH_DURATION, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
      );
    } catch {
      // 动画 API 不可用：直接显示，不影响功能
    }
  }, [activeTabId, isStarryFlow, reducedMotion]);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
    const startX = e.clientX;
    const startWidth = panelWidth;

    const onMouseMove = (e: MouseEvent) => {
      const diff = e.clientX - startX;
      pendingWidthRef.current = Math.max(220, Math.min(600, startWidth + diff));
      if (resizeRafRef.current === null) {
        resizeRafRef.current = requestAnimationFrame(() => {
          resizeRafRef.current = null;
          if (pendingWidthRef.current !== null) {
            setPanelWidth(pendingWidthRef.current);
            pendingWidthRef.current = null;
          }
        });
      }
    };

    const onMouseUp = () => {
      // 松手时把最后一帧之后累积的宽度落掉，避免停在中间值
      if (resizeRafRef.current !== null) {
        cancelAnimationFrame(resizeRafRef.current);
        resizeRafRef.current = null;
      }
      if (pendingWidthRef.current !== null) {
        setPanelWidth(pendingWidthRef.current);
        pendingWidthRef.current = null;
      }
      setIsResizing(false);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100vw", height: "100vh", overflow: "hidden", background: "transparent" }}>
      {/* 背景层（fixed 全屏、负 z-index，位于内容之下），按优先级从后到前：
          ① 背景图 → 直接铺图；
          ② 星夜流心皮肤：星空层恒显（Canvas：星空 / 星河 / 星尘 / 流星 / 极光流心），
             选了流光皮肤时在其下方再铺一层「星云着色层」，宇宙渐变压到 45% 让星云色透上来；
          ③ 其它皮肤：流光背景独立呈现；没选则回落纯色 / 粉色渐变 */}
      {hasImage && (
        <BackgroundLayer url={backgroundToCssUrl(backgroundImage)} dim={backgroundDim} blur={backgroundBlur} />
      )}
      {!hasImage && layers.starry && layers.tint && layers.flowing && (
        <FlowingGlass spec={SKIN_SPECS[layers.flowing]} transparentBase />
      )}
      {!hasImage && layers.starry && (
        <StarryFlowBackdrop
          animated={animated}
          baseOpacity={layers.tint ? TINT_BASE_OPACITY : 1}
          onQualityChange={handleQualityChange}
        />
      )}
      {!hasImage && !layers.starry && layers.flowing && <FlowingGlass spec={SKIN_SPECS[layers.flowing]} />}
      {!hasImage && !layers.starry && !layers.flowing && (
        <div style={{ position: "fixed", inset: 0, zIndex: -1, background: skin === "pink" ? "linear-gradient(168deg, #FFF7FA 0%, #FFE9F2 55%, #FFDFEA 100%)" : "var(--bg-primary)" }} />
      )}

      {/* 自绘顶栏（全宽）：标题 + 高频动作 + ⚙ 设置，替代原生标题栏 + 工具栏两行 */}
      <TitleBar />

      <div style={{ display: "flex", flex: 1, overflow: "hidden", position: "relative" }}>
        {/* 固定左侧图标栏：始终可见 */}
        <SidebarRail />

        {/* 侧边栏内容面板：可折叠（⌘B） */}
        {sidebarVisible && (
          <div
            style={{
              width: panelWidth, flexShrink: 0,
              display: "flex", overflow: "hidden",
              animation: "slideInLeft 250ms cubic-bezier(0.4, 0, 0.2, 1)",
            }}
          >
            <SidebarContent />
          </div>
        )}

        {/* Resize handle：星夜流心皮肤时是「流心竖条」——亮头自上而下坠落的流光 */}
        {sidebarVisible && (
          <div
            onMouseDown={handleMouseDown}
            className={isStarryFlow ? `sf-streak${isResizing ? " sf-resizing" : ""}` : undefined}
            style={{
              width: 4, cursor: "col-resize", flexShrink: 0,
              background: isResizing ? "var(--accent)" : "transparent",
              transition: isResizing ? "none" : "background 0.2s ease",
              borderRadius: 2,
              zIndex: 20,
              position: "relative",
              overflow: "hidden",
            }}
            onMouseEnter={(e) => {
              // 星夜皮肤下竖条的增亮由样式表负责（.sf-streak:hover），内联写背景会把流光盖住
              if (!isResizing && !isStarryFlow) e.currentTarget.style.background = "var(--border-strong)";
            }}
            onMouseLeave={(e) => {
              if (!isResizing && !isStarryFlow) e.currentTarget.style.background = "transparent";
            }}
          />
        )}

        {/* Main area */}
        <div ref={editorAreaRef} style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 }}>
          {/* Search bar overlay */}
          <FindReplace />

          {/* 主体：编辑器 / Diff */}
          {diffViewOpen ? <DiffView /> : <EditorContainer />}
        </div>
      </div>

      {/* Status bar */}
      <StatusBar />

      {/* Modals */}
      {commandPaletteOpen && <CommandPalette />}
      {quickOpenOpen && <QuickOpen />}
      {goToLineOpen && <GoToLine />}
      {settingsOpen && (
        <Suspense
          fallback={
            // 占位卡片：对齐 SettingsPanel 弹窗的位置与尺寸，只用主题变量随主题走；
            // 不放遮罩层，避免与真实面板自带的 Modal 遮罩叠加闪屏
            <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <div style={{ width: 640, height: 480, background: "var(--bg-surface)", borderRadius: 16 }} />
            </div>
          }
        >
          <SettingsPanel />
        </Suspense>
      )}
    </div>
  );
}
