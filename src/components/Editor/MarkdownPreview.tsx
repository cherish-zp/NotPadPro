import React, { useEffect, useState, useDeferredValue } from "react";
import { renderMarkdown } from "@/utils/markdown";
import { dirname } from "@/utils/imagePaste";
import { resolvePreviewImagesAsync } from "@/utils/imageLoader";
import { EDITOR_SURFACE_BACKGROUND } from "./editorTheme";

interface MarkdownPreviewProps {
  content: string;
  /** 关联的文档路径；用于把图片相对路径解析为本地绝对路径 */
  filePath?: string;
  /** 分屏模式：滚动由外层容器按比例同步，根容器不滚动（高度撑满交给外层） */
  scrollSyncDisabled?: boolean;
}

export default function MarkdownPreview({ content, filePath, scrollSyncDisabled = false }: MarkdownPreviewProps) {
  const [html, setHtml] = useState("");
  // useDeferredValue 让击键渲染保持高优先级；再叠加 300ms 防抖，
  // 避免连续输入时每次全量重解析 Markdown
  const deferredContent = useDeferredValue(content);
  const [renderedContent, setRenderedContent] = useState(content);

  useEffect(() => {
    const timer = setTimeout(() => setRenderedContent(deferredContent), 300);
    return () => clearTimeout(timer);
  }, [deferredContent]);

  useEffect(() => {
    const raw = renderMarkdown(renderedContent);
    // 图片路径解析同样基于防抖后的内容（renderedContent），不在击键路径上
    const baseDir = filePath ? dirname(filePath) : null;
    let cancelled = false;
    resolvePreviewImagesAsync(raw, baseDir).then((out) => {
      if (!cancelled) setHtml(out);
    });
    return () => {
      cancelled = true;
    };
  }, [renderedContent, filePath]);

  return (
    <div
      className="md-preview"
      style={{
        flex: 1,
        overflow: scrollSyncDisabled ? "visible" : "auto",
        padding: "24px 32px",
        // 星夜流心：编辑区薄纱（文字可读、留白透出星空）；其它皮肤回落不透明 --bg-primary
        background: EDITOR_SURFACE_BACKGROUND,
        color: "var(--text-primary)",
        fontSize: 14,
        lineHeight: 1.7,
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
      }}
    >
      <style>{`
        .md-preview .md-h1 { font-size: 1.9em; font-weight: 700; margin: 0.6em 0 0.35em; border-bottom: 1px solid var(--border-subtle, var(--border)); padding-bottom: 0.3em; letter-spacing: -0.015em; }
        .md-preview .md-h2 { font-size: 1.5em; font-weight: 700; margin: 1.2em 0 0.4em; border-bottom: 1px solid var(--border); padding-bottom: 0.2em; }
        .md-preview .md-h3 { font-size: 1.25em; font-weight: 600; margin: 1em 0 0.4em; }
        .md-preview .md-h4 { font-size: 1.1em; font-weight: 600; margin: 1em 0 0.4em; }
        .md-preview .md-h5 { font-size: 1em;   font-weight: 600; margin: 1em 0 0.4em; }
        .md-preview .md-h6 { font-size: 0.95em; font-weight: 600; color: var(--text-secondary); margin: 1em 0 0.4em; }
        .md-preview .md-p { margin: 0.6em 0; white-space: pre-wrap; word-wrap: break-word; }
        .md-preview a { color: var(--accent); text-decoration: none; }
        .md-preview a:hover { text-decoration: underline; }
        .md-preview .md-code-inline {
          padding: 2px 6px;
          background: rgba(15, 23, 42, 0.05);
          border-radius: 5px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 0.9em;
        }
        .md-preview .md-pre {
          /* 柔和浅灰代码块卡片（Craft/Notion 风）：弱化边框、加弥散浅底 */
          padding: 14px 16px;
          background: rgba(15, 23, 42, 0.035);
          border: none;
          border-radius: 8px;
          overflow-x: auto;
          margin: 0.8em 0;
        }
        .md-preview .md-pre code {
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 0.9em;
          background: transparent;
          padding: 0;
          border: none;
          color: var(--text-primary);
          white-space: pre;
        }
        .md-preview .md-quote {
          /* 引用块：左侧细蓝条 + 极浅蓝底 */
          margin: 0.9em 0;
          padding: 8px 16px;
          border-left: 3px solid var(--accent);
          background: var(--bg-selected-card, var(--bg-secondary));
          color: var(--text-secondary);
          border-radius: 0 8px 8px 0;
        }
        .md-preview .md-ul, .md-preview .md-ol {
          margin: 0.5em 0;
          padding-left: 1.6em;
        }
        .md-preview .md-ul li, .md-preview .md-ol li {
          margin: 0.2em 0;
        }
        .md-preview .md-task { list-style: none; margin-left: -1.4em; }
        .md-preview .md-task input { margin-right: 6px; }
        .md-preview .md-hr {
          border: 0;
          border-top: 1px solid var(--border);
          margin: 1.5em 0;
        }
        .md-preview .md-table {
          border-collapse: collapse;
          margin: 0.8em 0;
          width: 100%;
          font-size: 0.95em;
        }
        .md-preview .md-table th, .md-preview .md-table td {
          /* 精致表格：横向 hairline，去掉重边框 */
          border: none;
          border-bottom: 1px solid var(--border-subtle, var(--border));
          padding: 8px 12px;
        }
        .md-preview .md-table th {
          background: transparent;
          font-weight: 600;
          color: var(--text-secondary);
          border-bottom: 1.5px solid var(--border-strong, var(--border));
        }
        .md-preview .md-table tr:nth-child(even) td {
          background: rgba(15, 23, 42, 0.02);
        }
        .md-preview .md-img {
          max-width: 100%;
          border-radius: 6px;
        }
      `}</style>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
