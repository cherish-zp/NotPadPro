import React, { useMemo, useState } from "react";
import { useHttpStore } from "@/store/httpStore";

/** 状态码颜色：2xx 绿 / 3xx 蓝 / 4xx 橙 / 5xx 红 */
function statusColor(status: number): string {
  if (status < 300) return "var(--success)";
  if (status < 400) return "var(--accent)";
  if (status < 500) return "var(--warning)";
  return "var(--error)";
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

/** 尽力格式化 JSON（失败返回原文） */
function prettyBody(body: string): string {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}

const tabBtn = (active: boolean): React.CSSProperties => ({
  padding: "3px 10px",
  fontSize: 12,
  borderRadius: 6,
  cursor: "pointer",
  border: "none",
  background: active ? "var(--accent-soft)" : "transparent",
  color: active ? "var(--accent)" : "var(--text-secondary)",
});

/**
 * HTTP 响应面板（编辑器下方分栏）：状态/耗时/大小 + Body(pretty/raw) / Headers。
 * 数据来自 httpStore（⌘⏎ 发送后写入）。
 */
export default function HttpResultPanel() {
  const sending = useHttpStore((s) => s.sending);
  const lastError = useHttpStore((s) => s.lastError);
  const lastRequestUrl = useHttpStore((s) => s.lastRequestUrl);
  const lastRequestMethod = useHttpStore((s) => s.lastRequestMethod);
  const response = useHttpStore((s) => s.lastResponse);
  const blockName = useHttpStore((s) => s.lastResponseBlockName);
  const clearResponse = useHttpStore((s) => s.clearResponse);
  const [tab, setTab] = useState<"pretty" | "raw" | "headers" | "cookies">("pretty");
  // Cookies：从响应头聚合 Set-Cookie（多值合并；无则空态）
  const cookies = useMemo(
    () => (response ? response.headers.filter(([k]) => k.toLowerCase() === "set-cookie").map(([, v]) => v) : []),
    [response]
  );
  const [copied, setCopied] = useState(false);

  const pretty = useMemo(() => (response ? prettyBody(response.body) : ""), [response]);

  const copyBody = () => {
    if (!response) return;
    void navigator.clipboard.writeText(response.body).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };

  return (
    <div
      style={{
        flexShrink: 0,
        maxHeight: "42%",
        display: "flex",
        flexDirection: "column",
        borderTop: "1px solid var(--border-subtle, var(--border))",
        background: "var(--bg-canvas, var(--bg-secondary))",
        minHeight: 120,
      }}
      className="porcelain-slide-up"
    >
      {/* 头部：标题 + 元信息 + tabs */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "6px 12px",
          borderBottom: "0.5px solid var(--border)",
          flexShrink: 0,
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>响应</span>
        {sending && (
          <span style={{ fontSize: 12, color: "var(--accent)" }}>发送中…</span>
        )}
        {!sending && lastError && (
          <span style={{ fontSize: 12, color: "var(--error)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            请求失败：{lastError}
          </span>
        )}
        {!sending && response && (
          <>
            {blockName && (
              <span style={{ fontSize: 11, color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 220 }} title={blockName}>
                {blockName}
              </span>
            )}
            <span
              style={{
                display: "inline-flex", alignItems: "center",
                padding: "2px 10px", borderRadius: 999,
                fontSize: 12, fontWeight: 700,
                color: statusColor(response.status),
                background: `color-mix(in srgb, ${statusColor(response.status)} 12%, transparent)`,
              }}
            >
              {response.status} {response.statusText}
            </span>
            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>{response.elapsedMs} ms</span>
            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>{formatSize(response.sizeBytes)}</span>
            <span style={{ flex: 1 }} />
            <div style={{ display: "flex", gap: 4 }}>
              <button onClick={() => setTab("pretty")} style={tabBtn(tab === "pretty")}>Body</button>
              <button onClick={() => setTab("raw")} style={tabBtn(tab === "raw")}>Raw</button>
              <button onClick={() => setTab("headers")} style={tabBtn(tab === "headers")}>
                Headers ({response.headers.length})
              </button>
              <button onClick={() => setTab("cookies")} style={tabBtn(tab === "cookies")}>
                Cookies ({cookies.length})
              </button>
              <button onClick={copyBody} style={tabBtn(false)}>{copied ? "已复制" : "复制"}</button>
              <button onClick={clearResponse} title="清除响应" style={tabBtn(false)}>×</button>
            </div>
          </>
        )}
        {!sending && !response && !lastError && (
          <span style={{ fontSize: 12, color: "var(--text-tertiary)" }}>
            光标放在请求内按 ⌘⏎ 发送
          </span>
        )}
        {/* 实际请求地址：{{变量}} 替换后的完整 URL（成功/失败都显示） */}
        {!sending && lastRequestUrl && (
          <span
            title={`${lastRequestMethod} ${lastRequestUrl}`}
            style={{
              fontSize: 11,
              color: "var(--text-secondary)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              flex: 1,
              minWidth: 0,
              fontFamily: "var(--font-mono, Menlo, monospace)",
            }}
          >
            {lastRequestMethod} {lastRequestUrl}
          </span>
        )}
      </div>

      {/* 内容区 */}
      <div style={{ flex: 1, overflow: "auto", padding: "8px 12px", minHeight: 0 }}>
        {!sending && lastError && (
          <div style={{ fontSize: 12, color: "var(--error)", whiteSpace: "pre-wrap" }}>{lastError}</div>
        )}
        {!sending && response && (tab === "pretty" || tab === "raw") && (
          <pre
            style={{
              margin: 0,
              fontSize: 12,
              lineHeight: 1.5,
              fontFamily: "var(--font-mono, Menlo, monospace)",
              color: "var(--text-primary)",
              whiteSpace: "pre-wrap",
              wordBreak: "break-all",
            }}
          >
            {tab === "pretty" ? pretty : response.body}
          </pre>
        )}
        {!sending && response && tab === "cookies" && (
          cookies.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--text-tertiary)" }}>本次响应没有 Set-Cookie</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {cookies.map((c, i) => (
                <div
                  key={i}
                  style={{
                    fontSize: 12,
                    padding: "6px 10px",
                    borderRadius: 8,
                    background: "var(--bg-secondary)",
                    fontFamily: "var(--font-mono, Menlo, monospace)",
                    color: "var(--text-primary)",
                    wordBreak: "break-all",
                  }}
                >
                  {c}
                </div>
              ))}
            </div>
          )
        )}
        {!sending && response && tab === "headers" && (
          <table style={{ fontSize: 12, borderCollapse: "collapse", width: "100%" }}>
            <tbody>
              {response.headers.map(([k, v], i) => (
                <tr key={i}>
                  <td
                    style={{
                      padding: "2px 12px 2px 0",
                      color: "var(--text-secondary)",
                      whiteSpace: "nowrap",
                      verticalAlign: "top",
                      fontFamily: "var(--font-mono, Menlo, monospace)",
                    }}
                  >
                    {k}
                  </td>
                  <td
                    style={{
                      padding: 2,
                      color: "var(--text-primary)",
                      wordBreak: "break-all",
                      fontFamily: "var(--font-mono, Menlo, monospace)",
                    }}
                  >
                    {v}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
