import { EditorView } from "@codemirror/view";

/**
 * 「高级白 Porcelain」CodeMirror 6 专属主题（默认浅色皮肤使用）。
 *
 * 与全局 index.css / novaHighlight（--hl-* 令牌）分工：
 * - 本文件：编辑器布局面（画布 / 行号槽 / 当前行 / 选区 / 排版节奏），EditorView.theme 特异度高，
 *   集中在此易于维护；颜色全部来自 Porcelain 色板（index.css :root）。
 * - novaHighlight：语法高亮（--hl-* 令牌，Porcelain 专业低饱和配色）。
 *
 * 由 CodeEditor 在「浅色皮肤（default / pink 且无 .dark）」时挂入 themeCompartment；
 * 深色（.dark / 星夜流心）时仅用 makeTheme() + 全局 CSS / 皮肤覆盖。
 */
export const porcelainEditorTheme = EditorView.theme({
  // 画布透明：宿主 div 提供温润瓷白（--bg-canvas），避免双层底色
  "&": { backgroundColor: "transparent" },
  ".cm-scroller": {
    // 行高放宽至 1.65：密集配置文件（JDBC URL、Kafka 集群地址）不再压抑
    lineHeight: "1.65",
  },
  ".cm-content": {
    // 顶部留白 12px：首行不贴边
    padding: "12px 0 24px",
    caretColor: "var(--accent)",
  },
  // 行号槽：与编辑区同色、去掉生硬竖线，行号极淡灰右对齐
  ".cm-gutters": {
    backgroundColor: "transparent",
    borderRight: "none",
    color: "#B8C0CC",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "transparent",
    color: "#344054",
  },
  // 当前行：极微弱高亮带
  ".cm-activeLine": {
    backgroundColor: "#F4F7FB",
  },
  // 选区：清透钴蓝 14%
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
    backgroundColor: "rgba(37, 99, 235, 0.14) !important",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--accent)",
  },
});
