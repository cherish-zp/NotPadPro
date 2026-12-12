import React, { useMemo } from "react";
import { Copy, Play } from "lucide-react";
import { parseHttpFile } from "@/utils/http/parser";
import { toCurl } from "@/utils/http/curl";
import { useEditorStore } from "@/store/editorStore";
import { useHttpStore } from "@/store/httpStore";
import { toast } from "@/utils/toast";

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
  const send = useHttpStore((s) => s.send);
  const getActiveVars = useHttpStore((s) => s.getActiveVars);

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

  // 发送单块（等同 gutter ▶ 按钮）：解析块 → 环境变量替换 → httpStore.send
  const sendBlock = (index: number) => {
    const b = blocks[index];
    if (!b) return;
    const vars = getActiveVars();
    void send(
      {
        name: b.name,
        method: b.method,
        url: b.url,
        headers: b.headers,
        body: b.body ?? null,
      },
      (text) => text.replace(/\$\{([\w.-]+)\}/g, (raw, key: string) => vars?.[key] ?? raw)
    );
  };

  const copyCurl = (index: number) => {
    const b = blocks[index];
    if (!b) return;
    const vars = getActiveVars();
    const apply = (text: string) => text.replace(/\$\{([\w.-]+)\}/g, (raw, key: string) => vars?.[key] ?? raw);
    void navigator.clipboard
      .writeText(
        toCurl({
          name: b.name,
          method: b.method,
          url: apply(b.url),
          headers: b.headers.map(([k, v]) => [k, apply(v)] as [string, string]),
          body: b.body != null ? apply(b.body) : null,
        })
      )
      .then(() => toast("已复制 cURL"));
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
        <span key={`ops-${i}`} style={{ display: "contents" }}>
          <button
            onClick={() => sendBlock(i)}
            title={`发送「${b.name}」`}
            style={{
              display: "flex", alignItems: "center", gap: 3, flexShrink: 0,
              padding: "2px 8px", fontSize: 10.5, borderRadius: 999,
              cursor: "pointer", border: "none",
              background: "color-mix(in srgb, var(--http-get, #059669) 12%, transparent)",
              color: "var(--http-get, #059669)",
              fontWeight: 600,
            }}
          >
            <Play size={9} /> 发送
          </button>
          <button
            onClick={() => copyCurl(i)}
            title={`复制「${b.name}」的 cURL`}
            style={{
              display: "flex", alignItems: "center", gap: 3, flexShrink: 0,
              padding: "2px 8px", fontSize: 10.5, borderRadius: 999,
              cursor: "pointer", border: "none",
              background: "var(--bg-hover)",
              color: "var(--text-secondary)",
            }}
          >
            <Copy size={9} /> cURL
          </button>
        </span>
      ))}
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
          {/* Method 语义徽章：低饱和高级感（GET 翠绿 / POST 琥珀 / PUT 蓝 / DELETE 玫红） */}
          <span
            className="http-method-badge"
            data-method={b.method.toUpperCase()}
            style={{ fontWeight: 700, marginRight: 4 }}
          >
            {b.method}
          </span>
          {b.name}
        </button>
      ))}
    </div>
  );
}
