import React from "react";
import { useTabStore, getTabLineCount } from "@/store/tabStore";
import { useEditorStore } from "@/store/editorStore";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import { getEncodingLabel } from "@/utils/encoding";
import {
  formatFileSize,
  formatFileSizeTooltip,
} from "@/utils/fileSize";
import { useFileSize } from "@/hooks/useFileSize";

export default function StatusBar() {
  const activeTabId = useTabStore((s) => s.activeTabId);
  const tab = useTabStore((s) => s.tabs.find((t) => t.id === activeTabId));
  const cursorPos = useEditorStore((s) => s.cursorPositions[activeTabId || ""]);
  // 星夜流心：容器 / 分隔线 / 关键状态改挂 sf- 工具类，并去掉会盖住类样式的内联值
  const starry = useStarrySkin();

  // tab id / 路径 / dirty 状态任一变化时重新获取文件大小
  // （保存、重置、重命名、另存/打开都会改变这些字段）
  const size = useFileSize(
    tab?.filePath,
    `${tab?.id ?? ""}:${tab?.filePath ?? ""}:${tab?.dirty ? 1 : 0}`
  );
  const sizeLabel = formatFileSize(size);
  const sizeTooltip = formatFileSizeTooltip(size);

  // 状态项之间的分隔：统一 1px 竖线（星夜流心用 sf-sep 渐变细线，其它皮肤用 --border 实线竖条）
  const sep = () =>
    starry ? (
      <span className="sf-sep" />
    ) : (
      <span
        aria-hidden
        style={{ width: 1, height: 10, background: "var(--border-strong, var(--border))", opacity: 0.6, flexShrink: 0 }}
      />
    );
  // 关键状态（行列位置 / 编码 / 换行符）：星夜流心挂 sf-status-key——青蓝微光，颜色变化按
  // --sf-dur-base + --sf-ease 平滑过渡；其它皮肤按原透明度显示次级文字
  const keyProps = (opacity: number): React.HTMLAttributes<HTMLSpanElement> =>
    starry ? { className: "sf-status-key" } : { style: { opacity } };

  return (
    <div
      className={starry ? "sf-statusbar" : undefined}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        height: 26, // Porcelain：26px
        padding: "0 14px",
        fontSize: 11.5,
        background: starry ? undefined : "var(--bg-rail)",
        borderTop: starry ? undefined : "1px solid var(--border-subtle, var(--border))",
        color: starry ? undefined : "var(--text-secondary)",
        flexShrink: 0,
        fontVariantNumeric: "tabular-nums",
        zIndex: 10,
        position: "relative",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
        {/* 左侧：文件路径（点击复制）/ 本地保存状态 */}
        {tab?.filePath ? (
          <span
            title={`点击复制完整路径\n${tab.filePath}`}
            onClick={() => {
              const path = tab.filePath;
              if (!path) return;
              void navigator.clipboard.writeText(path);
              import("@/utils/toast").then(({ toast }) => toast("已复制完整路径"));
            }}
            style={{
              fontSize: 11,
              color: "var(--text-muted, var(--text-tertiary))",
              cursor: "pointer",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              minWidth: 0,
            }}
          >
            {tab.filePath}
          </span>
        ) : (
          <span {...keyProps(0.6)}>已保存于本地</span>
        )}
        {cursorPos && (
          <span aria-hidden style={{ width: 1, height: 10, background: "var(--border-strong, var(--border))", opacity: 0.6, flexShrink: 0 }} />
        )}
        {cursorPos && (
          <span {...keyProps(0.7)}>行 {cursorPos.line}</span>
        )}
        {cursorPos && (
          <span {...keyProps(0.7)}>列 {cursorPos.column}</span>
        )}
        {tab && sep()}
        {tab && (
          <span style={{ opacity: 0.7 }}>
            {(getTabLineCount?.(tab.id) ?? tab.content.split("\n").length)} 行
          </span>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {tab?.filePath && sizeLabel && (
          <span
            style={{ opacity: 0.6 }}
            title={sizeTooltip ?? undefined}
          >
            {sizeLabel}
          </span>
        )}
        {tab?.filePath && sizeLabel && sep()}
        {tab && <span {...keyProps(0.6)}>{getEncodingLabel(tab.encoding)}</span>}
        {tab && sep()}
        {tab && (
          <span
            {...keyProps(0.8)}
            title={tab.lineEnding === "CRLF"
              ? "换行符：CRLF（\\r\\n，Windows 风格换行）"
              : "换行符：LF（\\n，Mac/Linux 风格换行）\n可在顶栏 ⚙ 面板切换或开启「显示换行符」在行尾看到标记"}
          >
            {tab.lineEnding}
          </span>
        )}
        {tab && sep()}
        {tab && <span style={{ opacity: 0.6 }}>{tab.indentType === "tab" ? "Tab" : `${tab.indentSize} 空格`}</span>}
      </div>
    </div>
  );
}
