import { Download, Trash2, ToggleLeft, ToggleRight } from "lucide-react";
import { usePluginStore } from "@/store/pluginStore";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import { useRipple } from "@/components/Common/Ripple";
import type { CSSProperties } from "react";

export default function PluginPanel() {
  const { installed, available, install, uninstall, toggle } = usePluginStore();
  const starry = useStarrySkin();
  // 星夜皮肤：开关 / 卸载按钮的点击光波（其它皮肤零 DOM）
  const ripple = useRipple(starry);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 12px", borderBottom: "1px solid var(--border)" }}>
        <span
          className={starry ? "sf-text-shadow" : undefined}
          style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}
        >
          插件
        </span>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
        {installed.length > 0 && (
          <div style={{ marginBottom: 12 }}>
            <span
              className={starry ? "sf-text-shadow" : undefined}
              style={{ fontSize: 11, color: "var(--text-secondary)", padding: "4px 8px", display: "block", textTransform: "uppercase" }}
            >
              已安装
            </span>
            {installed.map((plugin) => (
              <div key={plugin.id} style={pluginCardStyle(starry)}>
                <span style={{ fontSize: 20 }}>{plugin.icon || "🧩"}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, color: "var(--text-primary)" }}>{plugin.name}</div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{plugin.description}</div>
                </div>
                <button
                  onClick={() => toggle(plugin.id)}
                  onPointerDown={ripple.onPointerDown}
                  title={plugin.enabled ? "已启用，点击禁用" : "已禁用，点击启用"}
                  className={starry ? "sf-icon-btn" : undefined}
                  // 星夜：按钮文字色 / 悬停反馈由 .sf-icon-btn 负责，成功色只留在图标上；
                  // 其它皮肤：保持原来的内联文字色
                  style={starry
                    ? { padding: 4, cursor: "pointer" }
                    : { padding: 4, color: plugin.enabled ? "var(--success)" : "var(--text-secondary)", cursor: "pointer" }}
                >
                  {plugin.enabled ? <ToggleRight size={20} style={starry ? { color: "var(--success)" } : undefined} /> : <ToggleLeft size={20} />}
                  {ripple.layer}
                </button>
                <button
                  onClick={() => uninstall(plugin.id)}
                  onPointerDown={ripple.onPointerDown}
                  title="卸载"
                  className={starry ? "sf-icon-btn" : undefined}
                  style={starry ? { padding: 4, cursor: "pointer" } : { padding: 4, color: "var(--text-secondary)", cursor: "pointer" }}
                >
                  <Trash2 size={14} />
                  {ripple.layer}
                </button>
              </div>
            ))}
          </div>
        )}

        <div>
          <span
            className={starry ? "sf-text-shadow" : undefined}
            style={{ fontSize: 11, color: "var(--text-secondary)", padding: "4px 8px", display: "block", textTransform: "uppercase" }}
          >
            可用插件
          </span>
          {available.map((plugin) => (
            <div key={plugin.id} style={pluginCardStyle(starry)}>
              <span style={{ fontSize: 20 }}>{plugin.icon || "🧩"}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, color: "var(--text-primary)" }}>{plugin.name}</div>
                <div style={{ fontSize: 11, color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{plugin.description}</div>
                <div style={{ fontSize: 10, color: "var(--text-secondary)", opacity: 0.6 }}>{plugin.author} · v{plugin.version}</div>
              </div>
              <button
                onClick={() => install(plugin)}
                className={starry ? "sf-btn-accent" : undefined}
                style={{
                  display: "flex", alignItems: "center", gap: 4,
                  padding: "4px 10px", borderRadius: 6, fontSize: 11, cursor: "pointer",
                  // 星夜：蓝紫渐变底 / 光晕 / 文字色由 .sf-btn-accent 提供；
                  // 其它皮肤：保持内联强调色底，文字用带回退的实色（约束 2，计算值与原 var(--bg-primary) 相同）
                  ...(starry ? {} : { background: "var(--accent)", color: "var(--bg-solid, var(--bg-primary))" }),
                }}
              >
                <Download size={12} /> 安装
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 插件卡片：星夜 = 轻玻璃（半透明次背景底 + 0.5px 蓝紫细边，星空隐约透出）；其它皮肤 = 原实色表面 */
function pluginCardStyle(starry: boolean): CSSProperties {
  return {
    display: "flex", alignItems: "center", gap: 8,
    padding: 8, borderRadius: 8, marginBottom: 4,
    ...(starry
      ? { background: "var(--bg-secondary)", border: "0.5px solid var(--sf-border)" }
      : { background: "var(--bg-surface)" }),
  };
}
