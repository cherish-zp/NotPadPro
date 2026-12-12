import React, { useMemo } from "react";
import { parseHttpFile } from "@/utils/http/parser";
import { useEditorStore } from "@/store/editorStore";

interface HttpBlockBarProps {
  content: string;
}

/**
 * .http 文件的请求块导航条：显示当前文件全部请求块（名称取 ### 注释首行），
 * 点击跳转（设置编辑器光标到该块请求行并滚动到可见）。发送响应面板会显示当前块名。
 */
export default function HttpBlockBar({ content }: HttpBlockBarProps) {
  const blocks = useMemo(() => parseHttpFile(content), [content]);
  const editorView = useEditorStore((s) => s.editorView);

  if (blocks.length === 0) return null;

  const jump = (requestLine: number) => {
    if (!editorView) return;
    const line = editorView.state.doc.line(requestLine);
    editorView.dispatch({
      selection: { anchor: line.from },
      scrollIntoView: true,
    });
    editorView.focus();
  };

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 12px",
        borderBottom: "0.5px solid var(--border)",
        overflowX: "auto",
        flexShrink: 0,
        background: "var(--bg-secondary)",
      }}
    >
      <span style={{ fontSize: 11, color: "var(--text-tertiary)", flexShrink: 0 }}>
        请求 ({blocks.length})
      </span>
      {blocks.map((b, i) => (
        <button
          key={`${b.startLine}-${i}`}
          onClick={() => jump(b.requestLine)}
          title={b.name}
          style={{
            flexShrink: 0,
            maxWidth: 180,
            padding: "2px 10px",
            fontSize: 11,
            borderRadius: 10,
            cursor: "pointer",
            border: "1px solid var(--border)",
            background: "var(--bg-hover)",
            color: "var(--text-secondary)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          <span style={{ color: "var(--accent)", fontWeight: 600, marginRight: 4 }}>
            {b.method}
          </span>
          {b.name}
        </button>
      ))}
    </div>
  );
}
