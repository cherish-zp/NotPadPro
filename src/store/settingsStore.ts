import { create } from "zustand";
import type { AppSettings } from "@/types";
import { darkenHex, hexToRgb, normalizeHex } from "@/utils/color";
import { isDarkSkin } from "@/utils/skin/skinTheme";

const SETTINGS_KEY = "novaedit-settings";
// 设置结构版本：loadSettings 依赖它区分「旧系统默认值」与「用户主动选择」。
// 新增设置项且默认值与旧版默认不同时，必须 +1 并在 loadSettings 里做迁移，
// 否则旧数据里的旧默认会覆盖新默认（showLineEndings 就吃过这个亏）。
const SETTINGS_VERSION = 2;

interface SettingsStore extends AppSettings {
  updateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  resetDefaults: () => void;
  loadSettings: () => void;
  saveSettings: () => void;
}

const DEFAULTS: AppSettings = {
  theme: "dark",
  skin: "starryFlow",
  backgroundImage: "",
  backgroundDim: 0.45,
  backgroundBlur: 0,
  fontSize: 14,
  fontFamily: "'JetBrains Mono', 'SF Mono', 'Fira Code', 'PingFang SC', Menlo, Monaco, Consolas, monospace",
  lineHeight: 1.65,
  tabSize: 2,
  wordWrap: false,
  autoSave: true,
  autoSaveInterval: 30000,
  showLineNumbers: true,
  showLineEndings: true,
  backdropSkin: "inherit",
  accentColor: "#2563EB",
  windowOpacity: 1,
  httpRootDir: "",
};

// 设置写盘防抖（500ms）：updateSetting 在滑杆拖动时每 tick 触发一次，
// 全部同步写 localStorage 会造成高频串行化；合并为停止调整后写一次。
// saveSettings 本身保持同步写（resetDefaults / 退出冲写 / 外部直调不受影响）。
let settingsSaveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSettingsSave() {
  if (settingsSaveTimer) clearTimeout(settingsSaveTimer);
  settingsSaveTimer = setTimeout(() => {
    settingsSaveTimer = null;
    useSettingsStore.getState().saveSettings();
  }, 500);
}

function cancelScheduledSettingsSave() {
  if (settingsSaveTimer) {
    clearTimeout(settingsSaveTimer);
    settingsSaveTimer = null;
  }
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  ...DEFAULTS,

  updateSetting: (key, value) => {
    set({ [key]: value } as any);
    if (key === "theme") {
      applyTheme(value as string, get().skin);
    }
    if (key === "skin") {
      // 皮肤自带强调色/明暗：挂 class 的同时同步 .dark（星夜流心强制深色）
      applySkin(value as string, get().accentColor);
      applyTheme(get().theme, value as string);
    }
    if (key === "backgroundImage") {
      applyBackgroundImage(value as string);
    }
    if (key === "accentColor") {
      // 接管型皮肤（少女粉/星夜流心）期间只存值，切回默认皮肤时才写内联变量
      applyAccentColor(value as string, get().skin);
    }
    if (key === "windowOpacity") {
      applyWindowOpacity(value as number);
    }
    // 写盘走防抖：滑杆/选色器拖动每 tick 都会进来，同步写 localStorage 太频繁
    scheduleSettingsSave();
  },

  resetDefaults: () => {
    // 取消未触发的防抖写入后同步落盘，保持 reset 即时生效的原行为
    cancelScheduledSettingsSave();
    set(DEFAULTS);
    applyAccentColor(DEFAULTS.accentColor, DEFAULTS.skin);
    applySkin(DEFAULTS.skin, DEFAULTS.accentColor);
    applyTheme(DEFAULTS.theme, DEFAULTS.skin);
    applyBackgroundImage(DEFAULTS.backgroundImage);
    applyWindowOpacity(DEFAULTS.windowOpacity);
    get().saveSettings();
  },

  loadSettings: () => {
    try {
      // 确保 Tauri 原生窗口底层透明（只需一次），CSS opacity 才能透出桌面
      import("@tauri-apps/api/window").then(({ getCurrentWindow }) => {
        getCurrentWindow().setBackgroundColor("transparent");
      }).catch(() => {});

      const saved = localStorage.getItem(SETTINGS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        // 旧版本遗留键清理：sidebarWidth 已是 MainLayout 本地 state，不再属于设置项，
        // 防止旧 localStorage 残留的键经 {...DEFAULTS, ...parsed} 混入未类型化 state
        delete (parsed as Record<string, unknown>).sidebarWidth;
        // 结构版本迁移：无版本号的旧数据里 showLineEndings 是当时的系统默认（false），
        // 不是用户选择——丢弃之让新默认（true）生效，并补上版本号；
        // 带版本号的数据表示用户已做过选择（或已迁移过），原样保留
        const raw = parsed as Record<string, unknown>;
        if (raw.settingsVersion === undefined) {
          delete raw.showLineEndings;
          raw.settingsVersion = SETTINGS_VERSION;
        }
        // v1 → v2：默认皮肤从 "default" 换为 "starryFlow"（星夜流心）。
        // 旧版本没主动选过皮肤的用户（skin === "default"）自动升级到星夜流心；
        // 显式选过 pink 的用户保持不变。
        if ((raw.settingsVersion as number) < 2) {
          if (raw.skin === "default") {
            raw.skin = "starryFlow";
          }
          raw.settingsVersion = 2;
        }
        set({ ...DEFAULTS, ...parsed });
        const skin = parsed.skin || DEFAULTS.skin;
        const accent = parsed.accentColor || DEFAULTS.accentColor;
        applyTheme(parsed.theme || DEFAULTS.theme, skin);
        // 顺序不能反：先写强调色，再挂皮肤 class——少女粉/星夜流心会清掉内联强调色变量。
        // 原先是 applySkin 之后又 applyAccentColor，把皮肤令牌盖回了用户强调色
        applyAccentColor(accent, skin);
        applySkin(skin, accent);
        applyBackgroundImage(parsed.backgroundImage || DEFAULTS.backgroundImage);
        applyWindowOpacity(parsed.windowOpacity ?? DEFAULTS.windowOpacity);
      } else {
        // 没有存档也要挂默认皮肤 class：否则 store 是星夜流心、html 却不带任何皮肤 class
        applyAccentColor(DEFAULTS.accentColor, DEFAULTS.skin);
        applySkin(DEFAULTS.skin, DEFAULTS.accentColor);
        applyTheme(DEFAULTS.theme, DEFAULTS.skin);
      }
    } catch {
      // ignore
    }
  },

  saveSettings: () => {
    try {
      const state = get();
      const settings: AppSettings & { settingsVersion: number } = {
        theme: state.theme,
        skin: state.skin,
        backgroundImage: state.backgroundImage,
        backgroundDim: state.backgroundDim,
        backgroundBlur: state.backgroundBlur,
        fontSize: state.fontSize,
        fontFamily: state.fontFamily,
        lineHeight: state.lineHeight,
        tabSize: state.tabSize,
        wordWrap: state.wordWrap,
        autoSave: state.autoSave,
        autoSaveInterval: state.autoSaveInterval,
        showLineNumbers: state.showLineNumbers,
        showLineEndings: state.showLineEndings,
        backdropSkin: state.backdropSkin,
        accentColor: state.accentColor,
        windowOpacity: state.windowOpacity,
        httpRootDir: state.httpRootDir,
        settingsVersion: SETTINGS_VERSION,
      };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  },
}));

// 防抖窗口内退出（关闭窗口/刷新页面）时冲写一次，避免丢掉最后一次调整
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (settingsSaveTimer) {
      cancelScheduledSettingsSave();
      useSettingsStore.getState().saveSettings();
    }
  });
}

// :root 默认就是冷白，只有深色模式才加 .dark。
// skin 参与：星夜流心这类自带明暗的皮肤强制深色（见 utils/skin/skinTheme.ts）
function applyTheme(theme: string, skin?: string) {
  const root = document.documentElement;
  root.classList.remove("dark");
  if (isDarkSkin(skin) || theme === "dark") {
    root.classList.add("dark");
    return;
  }
  if (theme === "system") {
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    if (prefersDark) {
      root.classList.add("dark");
    }
  }
  // "light" 不需要加任何类，:root 就是冷白
}

// 少女粉 / 星夜流心自带强调色令牌：接管期间不往 html 写内联强调色变量
function skinTakesOverAccent(skin?: string): boolean {
  return skin === "pink" || skin === "starryFlow";
}

// 把强调色写到 CSS 变量上，让全局 var(--accent) / var(--accent-hover) / var(--selection) 跟随
function applyAccentColor(color: string, skin?: string) {
  if (!color) return;
  if (skinTakesOverAccent(skin)) return;
  const hex = normalizeHex(color, "#2563eb");
  const hover = darkenHex(hex, 0.12, "#2563eb");
  const { r, g, b } = hexToRgb(hex, "#2563eb");
  const root = document.documentElement;
  root.style.setProperty("--accent", hex);
  root.style.setProperty("--accent-hover", hover);
  root.style.setProperty("--selection", `rgba(${r}, ${g}, ${b}, 0.16)`);

  // 亮白强调色：浅色背景下纯白会消失，给它加发光晕，让"自发光"感保留
  const isPureWhite = hex === "#ffffff";
  if (isPureWhite) {
    root.style.setProperty("--accent-glow", "0 0 8px rgba(255,255,255,0.95), 0 0 16px rgba(255,255,255,0.7)");
    // 浅色模式下被白色淹没，加深底色对比
    root.style.setProperty("--selection", "rgba(148, 163, 184, 0.35)");
  } else {
    root.style.setProperty("--accent-glow", "none");
  }
}

// 皮肤：在 documentElement 上挂 class（与 .dark 同机制）；少女粉皮肤接管强调色，
// 清掉 applyAccentColor 写的内联变量，让 .skin-pink 的 token 生效；切回默认时恢复用户强调色
function applySkin(skin: string, accentColor: string) {
  const root = document.documentElement;
  root.classList.toggle("skin-pink", skin === "pink");
  root.classList.toggle("skin-starry-flow", skin === "starryFlow");
  if (skin === "pink") {
    // 少女粉皮肤接管强调色，清掉 applyAccentColor 写的内联变量
    root.style.removeProperty("--accent");
    root.style.removeProperty("--accent-hover");
    root.style.removeProperty("--selection");
    root.style.removeProperty("--accent-glow");
  } else if (skin === "starryFlow") {
    // 星夜流心皮肤同样接管强调色，让 .skin-starry-flow 的 token 生效
    root.style.removeProperty("--accent");
    root.style.removeProperty("--accent-hover");
    root.style.removeProperty("--selection");
    root.style.removeProperty("--accent-glow");
  } else {
    applyAccentColor(accentColor);
  }
}

// 背景图：挂 class 让 html/body/#root 透出 BackgroundLayer（CSS 规则见 index.css）
function applyBackgroundImage(path: string) {
  document.documentElement.classList.toggle("has-bg-image", !!path);
}

function applyWindowOpacity(opacity: number) {
  document.body.style.opacity = String(opacity);
}
