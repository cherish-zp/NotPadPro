import React, { useState } from "react";
import { useTabStore } from "@/store/tabStore";
import { hexToRgb, normalizeHex, rgbToHsl } from "@/utils/color";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import { useRipple } from "@/components/Common/Ripple";

const TOOLS = [
  { id: "json", label: "JSON 格式化" },
  { id: "base64", label: "Base64" },
  { id: "timestamp", label: "时间戳" },
  { id: "color", label: "颜色" },
  { id: "regex", label: "正则" },
];

/**
 * 工具页签。星夜流心：挂 sf-icon-btn + 点击光波，当前页签加 sf-active（蓝紫渐变底）——
 * 底色 / 文字色由类提供，不再内联。其它皮肤保持原样：当前页签强调色底 + 实色字，其余次级底。
 */
function ToolChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  const starry = useStarrySkin();
  const ripple = useRipple(starry);
  return (
    <button
      className={starry ? (active ? "sf-icon-btn sf-active" : "sf-icon-btn") : undefined}
      onPointerDown={starry ? ripple.onPointerDown : undefined}
      onClick={onClick}
      style={{
        padding: "4px 10px", borderRadius: 6, fontSize: 11,
        background: starry ? undefined : active ? "var(--accent)" : "var(--bg-secondary)",
        // 强调色底上的文字用带回退的实色：星夜流心下页面底色令牌是透明的，直接用会看不见字
        color: starry ? undefined : active ? "var(--bg-solid, #fff)" : "var(--text-secondary)",
        cursor: "pointer",
      }}
    >
      {children}
      {ripple.layer}
    </button>
  );
}

export default function ToolsPanel() {
  const [activeTool, setActiveTool] = useState("json");
  const [jsonInput, setJsonInput] = useState("");
  const [jsonError, setJsonError] = useState("");
  const [b64Input, setB64Input] = useState("");
  const [tsInput, setTsInput] = useState("");
  const [colorHex, setColorHex] = useState("#2563EB");
  // 星夜流心：页签 / 输入框 / 强调色按钮改挂 sf- 工具类，并去掉会盖住类样式的内联值
  const starry = useStarrySkin();
  // 内嵌卡片用轻玻璃（--bg-secondary 底 + 0.5px 蓝紫细边），让星空隐约透出；其它皮肤保持 1px 常规边
  const cardBorder = starry ? "0.5px solid var(--sf-border)" : "1px solid var(--border)";
  // 星夜流心下 --bg-primary 是透明的：小控件原本用它做底，改用半透明的 --bg-tertiary
  const chipBg = starry ? "var(--bg-tertiary)" : "var(--bg-primary)";
  // 面板不铺底色、星空透出：说明文字靠投影保证可读
  const textShadow = starry ? "sf-text-shadow" : undefined;

  const addTab = useTabStore((s) => s.addTab);

  // 把结果输出到右侧编辑器（新建标签）
  const outputToEditor = (content: string, name: string, language: string = "plaintext") => {
    addTab({
      name,
      content,
      language,
      encoding: "UTF-8",
    });
  };

  const handleJsonFormat = (minify: boolean = false) => {
    try {
      const parsed = JSON.parse(jsonInput);
      const formatted = minify ? JSON.stringify(parsed) : JSON.stringify(parsed, null, 2);
      setJsonError("");
      outputToEditor(formatted, minify ? "压缩.json" : "格式化.json", "json");
    } catch (e) {
      setJsonError((e as Error).message);
    }
  };

  const handleJsonValidate = () => {
    try {
      JSON.parse(jsonInput);
      setJsonError("✓ 有效的 JSON");
    } catch (e) {
      setJsonError("✗ " + (e as Error).message);
    }
  };

  const handleBase64 = (encode: boolean) => {
    try {
      const result = encode
        ? btoa(unescape(encodeURIComponent(b64Input)))
        : decodeURIComponent(escape(atob(b64Input)));
      outputToEditor(result, encode ? "编码.txt" : "解码.txt");
    } catch {
      outputToEditor("解码失败：无效的 Base64 内容", "错误.txt");
    }
  };

  const handleTimestamp = () => {
    try {
      const d = new Date(parseInt(tsInput) * 1000);
      outputToEditor(
        `时间戳: ${tsInput}\n本地时间: ${d.toLocaleString("zh-CN")}\nISO 时间: ${d.toISOString()}\nUTC 时间: ${d.toUTCString()}`,
        "时间戳转换.txt"
      );
    } catch {
      // ignore
    }
  };

  const handleColorInfo = () => {
    const hex = normalizeHex(colorHex);
    const { r, g, b } = hexToRgb(hex);
    const { h, s, l } = rgbToHsl(r, g, b);
    outputToEditor(
      `HEX:  ${hex}\nRGB:  rgb(${r}, ${g}, ${b})\nRGBA: rgba(${r}, ${g}, ${b}, 1)\nHSL:  hsl(${h}, ${s}%, ${l}%)`,
      "颜色信息.txt"
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 12px", borderBottom: "1px solid var(--border)" }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          工具箱
        </span>
      </div>
      <div style={{ display: "flex", gap: 2, padding: "4px 8px", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
        {TOOLS.map((tool) => (
          <ToolChip key={tool.id} active={activeTool === tool.id} onClick={() => setActiveTool(tool.id)}>
            {tool.label}
          </ToolChip>
        ))}
      </div>

      <div style={{ flex: 1, overflow: "auto", padding: 12, display: "flex", flexDirection: "column" }}>
        {activeTool === "json" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
            <div className={textShadow} style={{ fontSize: 11, color: "var(--text-secondary)" }}>
              输入 JSON，结果将打开新标签显示
            </div>
            <textarea
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder="粘贴 JSON 内容..."
              className={starry ? "sf-input" : undefined}
              style={{ flex: 1, width: "100%", minHeight: 180, padding: 8, fontSize: 12, fontFamily: "monospace", background: starry ? undefined : "var(--bg-primary)", border: starry ? undefined : "1px solid var(--border)", borderRadius: 6, color: starry ? undefined : "var(--text-primary)", resize: "none" }}
            />
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              <button
                onClick={() => handleJsonFormat(false)}
                className={starry ? "sf-btn-accent" : undefined}
                style={{ padding: "6px 14px", borderRadius: 6, fontSize: 12, background: starry ? undefined : "var(--accent)", color: starry ? undefined : "var(--bg-solid, #fff)", cursor: "pointer", fontWeight: 500 }}
              >
                格式化
              </button>
              <button
                onClick={() => handleJsonFormat(true)}
                style={{ padding: "6px 14px", borderRadius: 6, fontSize: 12, background: "var(--bg-secondary)", color: "var(--text-primary)", cursor: "pointer", border: "1px solid var(--border)" }}
              >
                压缩
              </button>
              <button
                onClick={handleJsonValidate}
                style={{ padding: "6px 14px", borderRadius: 6, fontSize: 12, background: "var(--bg-secondary)", color: "var(--text-primary)", cursor: "pointer", border: "1px solid var(--border)" }}
              >
                验证
              </button>
            </div>
            {jsonError && (
              <div style={{
                fontSize: 12,
                color: jsonError.startsWith("✓") ? "var(--success)" : "var(--error)",
                padding: 8,
                background: "var(--bg-secondary)",
                borderRadius: 6,
                border: cardBorder
              }}>
                {jsonError}
              </div>
            )}
          </div>
        )}

        {activeTool === "base64" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
            <div className={textShadow} style={{ fontSize: 11, color: "var(--text-secondary)" }}>
              输入文本，结果将打开新标签显示
            </div>
            <textarea
              value={b64Input}
              onChange={(e) => setB64Input(e.target.value)}
              placeholder="输入文本..."
              className={starry ? "sf-input" : undefined}
              style={{ flex: 1, width: "100%", minHeight: 150, padding: 8, fontSize: 12, fontFamily: "monospace", background: starry ? undefined : "var(--bg-primary)", border: starry ? undefined : "1px solid var(--border)", borderRadius: 6, color: starry ? undefined : "var(--text-primary)", resize: "none" }}
            />
            <div style={{ display: "flex", gap: 4 }}>
              <button
                onClick={() => handleBase64(true)}
                className={starry ? "sf-btn-accent" : undefined}
                style={{ padding: "6px 14px", borderRadius: 6, fontSize: 12, background: starry ? undefined : "var(--accent)", color: starry ? undefined : "var(--bg-solid, #fff)", cursor: "pointer", fontWeight: 500 }}
              >
                编码
              </button>
              <button
                onClick={() => handleBase64(false)}
                style={{ padding: "6px 14px", borderRadius: 6, fontSize: 12, background: "var(--bg-secondary)", color: "var(--text-primary)", cursor: "pointer", border: "1px solid var(--border)" }}
              >
                解码
              </button>
            </div>
          </div>
        )}

        {activeTool === "timestamp" && (
          <div className={textShadow} style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 12 }}>
            <div>
              当前时间戳: <span style={{ fontFamily: "monospace", color: "var(--accent)" }}>{Math.floor(Date.now() / 1000)}</span>
            </div>
            <input
              value={tsInput}
              onChange={(e) => setTsInput(e.target.value)}
              placeholder="输入时间戳..."
              className={starry ? "sf-input" : undefined}
              style={{ padding: "6px 8px", background: starry ? undefined : "var(--bg-primary)", border: starry ? undefined : "1px solid var(--border)", borderRadius: 6, color: starry ? undefined : "var(--text-primary)", fontFamily: "monospace" }}
            />
            <button
              onClick={handleTimestamp}
              className={starry ? "sf-btn-accent" : undefined}
              style={{ padding: "6px 14px", borderRadius: 6, fontSize: 12, background: starry ? undefined : "var(--accent)", color: starry ? undefined : "var(--bg-solid, #fff)", cursor: "pointer", alignSelf: "flex-start", fontWeight: 500 }}
            >
              转换为日期
            </button>
          </div>
        )}

        {activeTool === "color" && (() => {
          const hex = normalizeHex(colorHex);
          const { r, g, b } = hexToRgb(hex);
          const { h, s, l } = rgbToHsl(r, g, b);
          const copy = (text: string) => {
            navigator.clipboard?.writeText(text).catch(() => {});
          };
          const rowStyle: React.CSSProperties = {
            display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: "6px 10px", borderRadius: 6,
            background: "var(--bg-secondary)", border: cardBorder,
            fontSize: 12,
          };
          const codeStyle: React.CSSProperties = {
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
            color: "var(--text-primary)",
          };
          const copyBtn = (text: string) => (
            <button
              onClick={() => copy(text)}
              title="复制"
              style={{
                padding: "2px 8px", borderRadius: 4, fontSize: 11,
                background: chipBg, color: "var(--text-secondary)",
                border: "1px solid var(--border)", cursor: "pointer",
              }}
            >
              复制
            </button>
          );
          return (
            <div className={textShadow} style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 12 }}>
              {/* 颜色预览块 + 选色器 */}
              <div
                style={{
                  position: "relative",
                  width: "100%", height: 90, borderRadius: 8,
                  background: hex, border: cardBorder,
                  overflow: "hidden",
                }}
              >
                <input
                  type="color"
                  value={hex}
                  onChange={(e) => setColorHex(e.target.value)}
                  title="点击任意位置选取颜色"
                  style={{
                    position: "absolute", inset: 0,
                    width: "100%", height: "100%",
                    opacity: 0, cursor: "pointer", border: "none", padding: 0,
                  }}
                />
              </div>

              {/* HEX 手动输入 */}
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ color: "var(--text-secondary)", width: 36 }}>HEX</span>
                <input
                  value={colorHex}
                  onChange={(e) => setColorHex(e.target.value)}
                  onBlur={() => setColorHex(normalizeHex(colorHex))}
                  placeholder="#2563EB"
                  className={starry ? "sf-input" : undefined}
                  style={{
                    flex: 1, padding: "4px 8px",
                    background: starry ? undefined : "var(--bg-primary)", border: starry ? undefined : "1px solid var(--border)",
                    borderRadius: 6, color: starry ? undefined : "var(--text-primary)",
                    fontFamily: "ui-monospace, monospace", fontSize: 12,
                  }}
                />
                {copyBtn(hex)}
              </div>

              {/* RGB */}
              <div style={rowStyle}>
                <span style={codeStyle}>rgb({r}, {g}, {b})</span>
                {copyBtn(`rgb(${r}, ${g}, ${b})`)}
              </div>

              {/* HSL */}
              <div style={rowStyle}>
                <span style={codeStyle}>hsl({h}, {s}%, {l}%)</span>
                {copyBtn(`hsl(${h}, ${s}%, ${l}%)`)}
              </div>

              {/* RGBA */}
              <div style={rowStyle}>
                <span style={codeStyle}>rgba({r}, {g}, {b}, 1)</span>
                {copyBtn(`rgba(${r}, ${g}, ${b}, 1)`)}
              </div>

              <button
                onClick={handleColorInfo}
                className={starry ? "sf-btn-accent" : undefined}
                style={{
                  padding: "6px 14px", borderRadius: 6, fontSize: 12,
                  background: starry ? undefined : "var(--accent)", color: starry ? undefined : "var(--bg-solid, #fff)",
                  cursor: "pointer", alignSelf: "flex-start", fontWeight: 500,
                }}
              >
                导出到新标签
              </button>
            </div>
          );
        })()}

        {activeTool === "regex" && (
          <div className={textShadow} style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            <p>正则表达式测试工具开发中...</p>
          </div>
        )}
      </div>
    </div>
  );
}
