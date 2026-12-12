import React, { useEffect, useRef, useState } from "react";
import { Plus, Eye, EyeOff, Save, Settings2, WrapText, Pilcrow, Minus, Square, X, Play, FileText, Columns2 } from "lucide-react";
import Dropdown from "@/components/Common/Dropdown";
import UpdateButton from "@/components/Update/UpdateButton";
import { useTabStore } from "@/store/tabStore";
import { useSettingsStore } from "@/store/settingsStore";
import { useEditorStore } from "@/store/editorStore";
import { useHttpStore } from "@/store/httpStore";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import { useRipple } from "@/components/Common/Ripple";
import { ENCODING_LIST, LANGUAGE_LIST } from "@/utils/encoding";
import { MIN_FONT_SIZE, MAX_FONT_SIZE } from "@/hooks/useKeyboard";
import { useTauri } from "@/hooks/useTauri";
import { resolveTitleText } from "@/utils/titleText";
import { fileTypeMeta } from "@/utils/fileMeta";

// 自绘顶栏（v0.2.2 后：原生标题栏与工具栏合并为一行，编辑区净增一整行高度）：
// macOS 用 Overlay 标题栏（系统红绿灯浮在顶栏左上，预留 78px 不可点区），
// Windows 由 lib.rs 关掉装饰条、右侧自绘最小化/最大化/关闭。
// 顶栏空白处可拖动窗口（data-tauri-drag-region），双击最大化。

const IS_MAC = typeof navigator !== "undefined" && navigator.userAgent.includes("Mac");
const IS_TAURI = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function winAction(action: "minimize" | "toggleMaximize" | "close") {
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const win = getCurrentWindow();
    if (action === "minimize") await win.minimize();
    else if (action === "toggleMaximize") await win.toggleMaximize();
    else await win.close();
  } catch {
    // 非 Tauri 环境静默
  }
}

/** Windows 自绘窗口控制（macOS 走系统红绿灯，不渲染） */
function WindowControls() {
  if (IS_MAC || !IS_TAURI) return null;
  const btn = (icon: React.ReactNode, action: "minimize" | "toggleMaximize" | "close", title: string, isClose = false) => (
    <button
      key={action}
      title={title}
      onClick={() => void winAction(action)}
      style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        width: 44, height: "100%", color: "var(--text-secondary)",
        background: "transparent", cursor: "default", flexShrink: 0,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = isClose ? "#e81123" : "var(--bg-hover)";
        if (isClose) e.currentTarget.style.color = "#fff";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = "transparent";
        if (isClose) e.currentTarget.style.color = "var(--text-secondary)";
      }}
    >
      {icon}
    </button>
  );
  return (
    <div style={{ display: "flex", height: "100%", flexShrink: 0 }}>
      {btn(<Minus size={14} />, "minimize", "最小化")}
      {btn(<Square size={12} />, "toggleMaximize", "最大化 / 还原")}
      {btn(<X size={16} />, "close", "关闭", true)}
    </div>
  );
}

const rowStyle: React.CSSProperties = { display: "flex", alignItems: "center", gap: 8, padding: "3px 0" };
const captionStyle: React.CSSProperties = {
  fontSize: 10.5, color: "var(--text-tertiary)", letterSpacing: "0.04em",
  margin: "6px 0 2px", display: "flex", alignItems: "center", gap: 6,
};
const groupDivider: React.CSSProperties = { flex: 1, height: 1, background: "var(--divider)" };

/**
 * 顶栏 / 设置面板内的按钮，三种形态（非星夜皮肤下内联样式的键序与改造前逐项一致）：
 *   icon    26×26 方形图标钮（新建 / 保存 / 设置 / 字号加减）
 *   pill    图标 + 短文案胶囊钮（Markdown 预览切换）
 *   toggle  面板内 28×24 开关钮（自动换行 / 显示换行符）
 *
 * 星夜流心：挂 sf-icon-btn + 点击光波——悬停发光、按下缩放、focus 光环全由类提供，
 * 所以不再内联 color / background、不挂悬停脚本（内联样式优先级高于类，写了就会盖掉动效）；
 * 开启 / 选中态改挂 sf-active。其它皮肤保持原样：内联灰蓝字 + 悬停脚本铺 var(--bg-hover) 底。
 */
type BarShape = "icon" | "pill" | "toggle";

function BarButton({
  shape, title, onClick, children, active = false, tone = "cyan",
}: {
  shape: BarShape;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
  /** 开启 / 选中态：其它皮肤 = 强调色字 + 悬停底；星夜流心 = sf-active 蓝紫渐变底 */
  active?: boolean;
  /** 星夜流心的悬停色调：极光青（默认）或星河紫 */
  tone?: "cyan" | "purple";
}) {
  const starry = useStarrySkin();
  const ripple = useRipple(starry);
  const color = active ? "var(--accent)" : "var(--text-secondary)";
  const background = active ? "var(--bg-hover)" : "transparent";
  const style: React.CSSProperties =
    shape === "icon"
      ? {
          display: "flex", alignItems: "center", justifyContent: "center",
          width: 26, height: 26, borderRadius: 6,
          color: starry ? undefined : color, background: starry ? undefined : background,
          cursor: "pointer", flexShrink: 0,
        }
      : shape === "pill"
        ? {
            display: "flex", alignItems: "center", gap: 4, padding: "4px 8px",
            borderRadius: 6, fontSize: 12, flexShrink: 0,
            color: starry ? undefined : color, background: starry ? undefined : background,
            cursor: "pointer",
          }
        : {
            display: "flex", alignItems: "center", justifyContent: "center",
            width: 28, height: 24, borderRadius: 4,
            color: starry ? undefined : color, background: starry ? undefined : background,
            cursor: "pointer",
          };
  // 胶囊钮在开启态移出后保留悬停底；其余形态移出一律还原透明（改造前即如此）
  const leaveBackground = shape === "pill" && active ? "var(--bg-hover)" : "transparent";
  return (
    <button
      className={starry ? (active ? "sf-icon-btn sf-active" : "sf-icon-btn") : undefined}
      data-tone={starry && tone === "purple" ? "purple" : undefined}
      onPointerDown={starry ? ripple.onPointerDown : undefined}
      onClick={onClick}
      title={title}
      style={style}
      onMouseEnter={starry ? undefined : (e) => (e.currentTarget.style.background = "var(--bg-hover)")}
      onMouseLeave={shape === "toggle" || starry ? undefined : (e) => (e.currentTarget.style.background = leaveBackground)}
    >
      {children}
      {ripple.layer}
    </button>
  );
}

/** ⚙ 面板·当前标签组：编码/语言/换行符/缩进（含切换编码的重读/转码逻辑，自 EditorToolbar 原样迁移） */
function TabSettingsSection() {
  const tabId = useTabStore((s) => s.activeTabId);
  const tab = useTabStore((s) => (s.activeTabId ? s.tabs.find((t) => t.id === s.activeTabId) : undefined));
  const setTabEncoding = useTabStore((s) => s.setTabEncoding);
  const setTabLanguage = useTabStore((s) => s.setTabLanguage);
  const setTabLineEnding = useTabStore((s) => s.setTabLineEnding);
  const setTabIndent = useTabStore((s) => s.setTabIndent);
  const updateContent = useTabStore((s) => s.updateContent);
  const markClean = useTabStore((s) => s.markClean);
  const { readFile, transcodeText } = useTauri();

  // 切换编码时：
  // - 有文件路径：用新编码重新读取文件
  // - 无文件路径（工具箱输出、未保存的新标签）：把现有文本按旧编码回写字节，再用新编码解码
  const handleEncodingChange = async (newEncoding: string) => {
    if (!tab || !tabId) return;
    const oldEncoding = tab.encoding || "UTF-8";
    if (oldEncoding === newEncoding) return;

    setTabEncoding(tabId, newEncoding);

    if (tab.filePath) {
      try {
        const result = await readFile(tab.filePath, newEncoding);
        updateContent(tabId, result.content);
        markClean(tabId);
      } catch (err) {
        console.error("用新编码读取文件失败:", err);
      }
      return;
    }

    // 无文件路径：转码当前文本
    if (!tab.content) return;
    try {
      const transcoded = await transcodeText(tab.content, oldEncoding, newEncoding);
      updateContent(tabId, transcoded);
    } catch (err) {
      console.error("转码失败:", err);
    }
  };

  if (!tab || !tabId) return null;
  return (
    <>
      <div style={captionStyle}>当前标签<span style={groupDivider} /></div>
      <div style={rowStyle}>
        <span style={{ flex: 1, fontSize: 12, color: "var(--text-secondary)" }}>编码</span>
        <Dropdown
          value={tab.encoding}
          options={ENCODING_LIST.map((e) => ({ value: e.name, label: e.label }))}
          onChange={(v) => void handleEncodingChange(v)}
          width={130}
        />
      </div>
      <div style={rowStyle}>
        <span style={{ flex: 1, fontSize: 12, color: "var(--text-secondary)" }}>语言</span>
        <Dropdown
          value={tab.language}
          options={LANGUAGE_LIST.map((l) => ({ value: l.id, label: l.name }))}
          onChange={(v) => setTabLanguage(tabId, v)}
          width={130}
        />
      </div>
      <div style={rowStyle}>
        <span style={{ flex: 1, fontSize: 12, color: "var(--text-secondary)" }}>换行符</span>
        <Dropdown
          value={tab.lineEnding}
          options={[
            { value: "LF", label: "LF — Mac / Linux" },
            { value: "CRLF", label: "CRLF — Windows" },
          ]}
          onChange={(v) => setTabLineEnding(tabId, v as "LF" | "CRLF")}
          title={"LF = \\n（Mac/Linux 换行）\nCRLF = \\r\\n（Windows 换行）\n切换时正文同步转换，保存按此写盘"}
          width={140}
        />
      </div>
      <div style={rowStyle}>
        <span style={{ flex: 1, fontSize: 12, color: "var(--text-secondary)" }}>缩进</span>
        <Dropdown
          value={`${tab.indentType === "tab" ? "Tab" : tab.indentSize}`}
          options={[
            { value: "Tab", label: "制表符" },
            { value: "2", label: "2 空格" },
            { value: "4", label: "4 空格" },
            { value: "8", label: "8 空格" },
          ]}
          onChange={(v) => {
            if (v === "Tab") setTabIndent(tabId, 4, "tab");
            else setTabIndent(tabId, parseInt(v), "spaces");
          }}
          width={130}
        />
      </div>
    </>
  );
}

export default function TitleBar() {
  // 标量 selector：击键（content 更新）不会触发顶栏重渲染
  const activeTab = useTabStore((s) => s.tabs.find((t) => t.id === s.activeTabId));
  const title = useTabStore((s) => resolveTitleText(s.tabs, s.activeTabId));
  const dirty = activeTab?.dirty ?? false;
  const isMarkdown = activeTab?.language === "markdown";
  const isHttp = activeTab?.language === "http";
  const filePath = activeTab?.filePath ?? "";
  // 面包屑：简短父目录（低对比小字，点击复制完整路径）
  const parentDir = filePath ? (filePath.split(/[\\/]/).slice(0, -1).pop() ?? "") : "";
  const addTab = useTabStore((s) => s.addTab);
  const mdViewMode = useEditorStore((s) => s.mdViewMode);
  const setMdViewMode = useEditorStore((s) => s.setMdViewMode);
  const httpSending = useHttpStore((s) => s.sending);
  const runAllBlocks = useHttpStore((s) => s.runAllBlocks);
  const httpRootDir = useSettingsStore((s) => s.httpRootDir);
  const fontSize = useSettingsStore((s) => s.fontSize);
  const wordWrap = useSettingsStore((s) => s.wordWrap);
  const showLineEndings = useSettingsStore((s) => s.showLineEndings);
  const updateSetting = useSettingsStore((s) => s.updateSetting);
  // 星夜流心：容器 / 按钮 / 设置面板改挂 sf- 工具类，并去掉会盖住类样式的内联值
  const starry = useStarrySkin();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // 点面板外关闭（与 Dropdown 同款模式）
  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [menuOpen]);

  const handleSave = () => {
    window.dispatchEvent(new CustomEvent("novaedit:save"));
  };

  // .http 文件：按当前内容解析全部请求块，顺序执行（JetBrains HTTP Client 风格「运行全部」）
  const handleRunAll = () => {
    if (!activeTab || httpSending) return;
    void (async () => {
      const { parseHttpFile } = await import("@/utils/http/parser");
      const { getActiveVars } = useHttpStore.getState();
      const applyVars = (text: string) => {
        const vars = getActiveVars();
        // ${name} 变量替换（无环境时原样返回）
        return text.replace(/\$\{([\w.-]+)\}/g, (raw, key: string) => vars?.[key] ?? raw);
      };
      const blocks = parseHttpFile(activeTab.content)
        .map((b) => ({
          name: b.name,
          method: b.method,
          url: b.url,
          headers: b.headers,
          body: b.body ?? null,
        }));
      if (blocks.length === 0) return;
      await runAllBlocks(blocks, applyVars);
    })();
  };

  const fontSizeOptions = [];
  for (let i = MIN_FONT_SIZE; i <= MAX_FONT_SIZE; i++) {
    fontSizeOptions.push({ value: String(i), label: `${i}px` });
  }

  return (
    <div
      data-tauri-drag-region=""
      className={starry ? "sf-titlebar" : undefined}
      style={{
        display: "flex", alignItems: "center", height: 40, flexShrink: 0,
        paddingLeft: IS_MAC ? 0 : 12, paddingRight: IS_MAC ? 8 : 0,
        background: starry ? undefined : "var(--glass-bg)",
        WebkitBackdropFilter: starry ? undefined : "var(--glass-blur)",
        backdropFilter: starry ? undefined : "var(--glass-blur)",
        borderBottom: starry ? undefined : "0.5px solid var(--border)",
        // position 必须保留：星夜流心的星云流动伪元素靠它定位
        position: "relative", zIndex: 100, userSelect: "none",
      }}
    >
      {/* macOS 红绿灯保留区（不可放可点元素） */}
      {IS_MAC && <div data-tauri-drag-region="" style={{ width: 78, flexShrink: 0 }} />}

      {/* 文件类型微图标（低饱和识别色） */}
      {activeTab && (
        <span
          aria-hidden
          style={{ display: "flex", alignItems: "center", marginRight: 6, flexShrink: 0 }}
        >
          <FileText
            size={13}
            style={{ color: fileTypeMeta(activeTab.name).color, flexShrink: 0 }}
          />
        </span>
      )}

      {/* 标题：当前标签名 / 应用名（星夜流心下文字带投影，在流动星云上保持清晰） */}
      <span
        data-tauri-drag-region=""
        title={title}
        className={starry ? "sf-text-shadow" : undefined}
        style={{
          maxWidth: "34%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          fontSize: 12.5, fontWeight: 600, letterSpacing: "-0.01em",
          color: "var(--text-primary)", flexShrink: 0,
        }}
      >
        {title}
      </span>

      {/* 面包屑：简短父目录（低对比小字；点击复制完整路径） */}
      {parentDir && (
        <span
          title={`点击复制完整路径\n${filePath}`}
          onClick={() => {
            void navigator.clipboard.writeText(filePath);
            import("@/utils/toast").then(({ toast }) => toast("已复制完整路径"));
          }}
          style={{
            maxWidth: "18%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            fontSize: 11, color: "var(--text-tertiary)", cursor: "pointer", flexShrink: 1,
          }}
        >
          {parentDir}
        </span>
      )}

      {/* 中间纯拖拽区 */}
      <div data-tauri-drag-region="" style={{ flex: 1 }} />

      {/* 右侧动作区（图标钮的悬停色调在极光青 / 星河紫之间交替） */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
        <BarButton shape="icon" title="新建便签 (⌘N)" onClick={() => addTab()}>
          <Plus size={15} style={{ color: "var(--accent)" }} />
        </BarButton>

        {isMarkdown && (
          // 三段式胶囊切换器（源码 / 分屏 / 预览）——Segmented Control
          <div
            role="tablist"
            aria-label="Markdown 视图模式"
            style={{
              display: "flex", alignItems: "center", gap: 2, padding: 2,
              background: "var(--bg-hover)", borderRadius: 7, flexShrink: 0,
            }}
          >
            {([["source", "源码"], ["split", "分屏"], ["preview", "预览"]] as const).map(([mode, label]) => {
              const on = mdViewMode === mode;
              return (
                <button
                  key={mode}
                  role="tab"
                  aria-selected={on}
                  title={`${label}模式`}
                  onClick={() => setMdViewMode(mode)}
                  style={{
                    display: "flex", alignItems: "center", gap: 4, padding: "3px 9px",
                    borderRadius: 5, fontSize: 11.5, border: "none", cursor: "pointer",
                    background: on ? "var(--bg-elevated)" : "transparent",
                    color: on ? "var(--accent)" : "var(--text-secondary)",
                    boxShadow: on ? "0 1px 2px rgba(15, 23, 42, 0.08)" : "none",
                    fontWeight: on ? 600 : 400,
                    transition: "all 150ms ease",
                  }}
                >
                  {mode === "preview" ? <Eye size={12} /> : mode === "split" ? <Columns2 size={12} /> : <FileText size={12} />}
                  {label}
                </button>
              );
            })}
          </div>
        )}

        {isHttp && (
          <BarButton
            shape="pill"
            title={httpSending ? "请求执行中…" : "运行全部请求（按当前文件顺序执行）"}
            onClick={handleRunAll}
            active={!httpSending}
          >
            <Play size={13} />
            <span style={{ fontSize: 11 }}>{httpSending ? "执行中" : "运行全部"}</span>
          </BarButton>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          {dirty && (
            <span
              className="porcelain-dot-breathe"
              style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--warning)", flexShrink: 0 }}
              title="未保存"
            />
          )}
          <BarButton shape="icon" tone="purple" title="保存 (⌘S)" onClick={handleSave}>
            <Save size={15} />
          </BarButton>
        </div>

        <UpdateButton />

        {/* ⚙ 折叠面板：低频设置（当前标签 + 全局） */}
        <div ref={menuRef} style={{ position: "relative", flexShrink: 0 }}>
          <BarButton shape="icon" title="编辑设置" onClick={() => setMenuOpen((v) => !v)} active={menuOpen}>
            <Settings2 size={15} />
          </BarButton>
          {menuOpen && (
            <div
              className={starry ? "sf-glass-card sf-enter" : undefined}
              style={{
                position: "absolute", top: "100%", right: 0, marginTop: 6,
                width: 300, padding: "8px 14px 12px",
                background: starry ? undefined : "var(--glass-bg-strong)",
                WebkitBackdropFilter: starry ? undefined : "var(--glass-blur)",
                backdropFilter: starry ? undefined : "var(--glass-blur)",
                border: starry ? undefined : "0.5px solid var(--border-strong)",
                borderRadius: 10, boxShadow: starry ? undefined : "var(--shadow-lg)",
                zIndex: 500, animation: starry ? undefined : "slideDown 0.12s ease",
              }}
            >
              <TabSettingsSection />

              <div style={captionStyle}>全局<span style={groupDivider} /></div>
              <div style={rowStyle}>
                <span style={{ flex: 1, fontSize: 12, color: "var(--text-secondary)" }}>字号</span>
                <BarButton shape="icon" title="缩小字体 (⌘-)" onClick={() => updateSetting("fontSize", Math.max(fontSize - 1, MIN_FONT_SIZE))}>
                  <Minus size={12} />
                </BarButton>
                <Dropdown
                  value={String(fontSize)}
                  options={fontSizeOptions}
                  onChange={(v) => updateSetting("fontSize", parseInt(v))}
                  width={68}
                />
                <BarButton shape="icon" title="放大字体 (⌘+)" onClick={() => updateSetting("fontSize", Math.min(fontSize + 1, MAX_FONT_SIZE))}>
                  <Plus size={12} />
                </BarButton>
              </div>
              <div style={rowStyle}>
                <span style={{ flex: 1, fontSize: 12, color: "var(--text-secondary)" }}>自动换行</span>
                <BarButton
                  shape="toggle"
                  title={wordWrap ? "已开启自动换行（点击关闭）" : "已关闭自动换行（点击开启）"}
                  onClick={() => updateSetting("wordWrap", !wordWrap)}
                  active={wordWrap}
                >
                  <WrapText size={14} />
                </BarButton>
              </div>
              <div style={rowStyle}>
                <span style={{ flex: 1, fontSize: 12, color: "var(--text-secondary)" }}>显示换行符</span>
                <BarButton
                  shape="toggle"
                  title={showLineEndings
                    ? "已显示换行符：行尾 CRLF = Windows 换行，LF = Mac/Linux 换行（点击关闭）"
                    : "已隐藏换行符（点击开启后每行行尾显示 CRLF / LF 字样）"}
                  onClick={() => updateSetting("showLineEndings", !showLineEndings)}
                  active={showLineEndings}
                >
                  <Pilcrow size={14} />
                </BarButton>
              </div>
            </div>
          )}
        </div>
      </div>

      <WindowControls />
    </div>
  );
}
