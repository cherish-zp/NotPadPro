import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { useSettingsStore } from "./settingsStore";

// node 环境没有 localStorage，用内存实现 mock（参考 src/utils/updateLogic.test.ts 的 MemStorage 模式）
class MemStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
}

beforeEach(() => {
  vi.stubGlobal("localStorage", new MemStorage());
  // 只重置测试涉及的字段，避免用例间串扰（不触碰需要 DOM 的视觉字段）
  useSettingsStore.setState({ fontSize: 14 });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("settingsStore 持久化防抖", () => {
  it("updateSetting 立即更新内存状态，但不立即写 localStorage", () => {
    vi.useFakeTimers();
    useSettingsStore.getState().updateSetting("fontSize", 18);
    expect(useSettingsStore.getState().fontSize).toBe(18);
    expect(localStorage.getItem("novaedit-settings")).toBeNull();
  });

  it("500ms 防抖窗口内的多次调整合并为一次写入，值为最后调整", () => {
    vi.useFakeTimers();
    const setItemSpy = vi.spyOn(localStorage, "setItem");

    useSettingsStore.getState().updateSetting("fontSize", 16);
    vi.advanceTimersByTime(200);
    useSettingsStore.getState().updateSetting("fontSize", 18); // 重置防抖计时
    vi.advanceTimersByTime(200);
    expect(setItemSpy).not.toHaveBeenCalled(); // 距最后一次调整不足 500ms

    vi.advanceTimersByTime(300); // 距最后一次调整满 500ms
    expect(setItemSpy).toHaveBeenCalledTimes(1);
    const saved = JSON.parse(setItemSpy.mock.calls[0][1]);
    expect(saved.fontSize).toBe(18);
  });

  it("resetDefaults 保持同步写盘（不走防抖）", () => {
    vi.stubGlobal("document", {
      documentElement: {
        classList: { remove: vi.fn(), add: vi.fn(), toggle: vi.fn() },
        style: { setProperty: vi.fn(), removeProperty: vi.fn() },
      },
      body: { style: {} },
    });
    useSettingsStore.setState({ fontSize: 20 });
    useSettingsStore.getState().resetDefaults();
    const saved = JSON.parse(localStorage.getItem("novaedit-settings")!);
    expect(saved.fontSize).toBe(14); // DEFAULTS.fontSize
  });

  it("saveSettings 直接调用仍同步写盘", () => {
    useSettingsStore.getState().saveSettings();
    const saved = JSON.parse(localStorage.getItem("novaedit-settings")!);
    expect(saved.fontSize).toBe(14);
  });
});

describe("loadSettings 旧版本遗留键清理", () => {
  const stubDoc = () =>
    vi.stubGlobal("document", {
      documentElement: {
        classList: { remove: vi.fn(), add: vi.fn(), toggle: vi.fn() },
        style: { setProperty: vi.fn(), removeProperty: vi.fn() },
      },
      body: { style: {} },
    });

  it("忽略旧 localStorage 残留的 sidebarWidth 键，不将其混入 state", () => {
    // loadSettings 内部会调用 apply* 系列写 documentElement/body，需按 resetDefaults 用例的方式 stub document
    stubDoc();
    localStorage.setItem("novaedit-settings", JSON.stringify({ fontSize: 18, sidebarWidth: 999 }));
    useSettingsStore.getState().loadSettings();
    const state = useSettingsStore.getState() as unknown as Record<string, unknown>;
    expect(state.fontSize).toBe(18); // 正常键照常生效
    expect("sidebarWidth" in state).toBe(false); // 遗留键被防御性删除
  });
});

describe("loadSettings 设置结构版本迁移", () => {
  const stubDoc = () =>
    vi.stubGlobal("document", {
      documentElement: {
        classList: { remove: vi.fn(), add: vi.fn(), toggle: vi.fn() },
        style: { setProperty: vi.fn(), removeProperty: vi.fn() },
      },
      body: { style: {} },
    });

  it("旧版数据（无 settingsVersion）的 showLineEndings:false 是旧系统默认而非用户选择——迁移后采用新默认 true", () => {
    stubDoc();
    localStorage.setItem(
      "novaedit-settings",
      JSON.stringify({ fontSize: 18, showLineEndings: false })
    );
    useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().showLineEndings).toBe(true);
  });

  it("新版数据（settingsVersion:1）的 showLineEndings:false 是用户主动选择——保留不覆盖", () => {
    stubDoc();
    localStorage.setItem(
      "novaedit-settings",
      JSON.stringify({ fontSize: 18, showLineEndings: false, settingsVersion: 1 })
    );
    useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().showLineEndings).toBe(false);
  });

  it("saveSettings 写盘带上 settingsVersion，之后用户的选择不再被迁移改写", () => {
    useSettingsStore.getState().saveSettings();
    const saved = JSON.parse(localStorage.getItem("novaedit-settings")!);
    expect(saved.settingsVersion).toBe(2);
  });

  it("backdropSkin：旧数据缺失字段拿默认 inherit；updateSetting 生效并写盘", () => {
    stubDoc();
    localStorage.setItem("novaedit-settings", JSON.stringify({ fontSize: 12 }));
    useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().backdropSkin).toBe("inherit");
    useSettingsStore.getState().updateSetting("backdropSkin", "wave");
    expect(useSettingsStore.getState().backdropSkin).toBe("wave");
    useSettingsStore.getState().saveSettings();
    const saved = JSON.parse(localStorage.getItem("novaedit-settings")!);
    expect(saved.backdropSkin).toBe("wave");
  });

  it("httpRootDir：旧数据缺失字段拿默认空串；updateSetting 生效并写盘", () => {
    stubDoc();
    localStorage.setItem("novaedit-settings", JSON.stringify({ fontSize: 12 }));
    useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().httpRootDir).toBe("");
    useSettingsStore.getState().updateSetting("httpRootDir", "/tmp/http-workspace");
    expect(useSettingsStore.getState().httpRootDir).toBe("/tmp/http-workspace");
    useSettingsStore.getState().saveSettings();
    const saved = JSON.parse(localStorage.getItem("novaedit-settings")!);
    expect(saved.httpRootDir).toBe("/tmp/http-workspace");
  });

  it("v1→v2 迁移：旧默认皮肤 default 自动升级到 starryFlow", () => {
    stubDoc();
    localStorage.setItem(
      "novaedit-settings",
      JSON.stringify({ fontSize: 14, skin: "default", settingsVersion: 1 })
    );
    useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().skin).toBe("starryFlow");
  });

  it("v1→v2 迁移：用户显式选过 pink 保持不变", () => {
    stubDoc();
    localStorage.setItem(
      "novaedit-settings",
      JSON.stringify({ fontSize: 14, skin: "pink", settingsVersion: 1 })
    );
    useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().skin).toBe("pink");
  });
});

describe("皮肤链路：皮肤 class / 强调色接管 / 强制深色", () => {
  /** stub document 并交出 spy，便于断言 classList / 内联变量 */
  function stubDocWithSpies() {
    const classList = { remove: vi.fn(), add: vi.fn(), toggle: vi.fn() };
    const style = { setProperty: vi.fn(), removeProperty: vi.fn() };
    vi.stubGlobal("document", { documentElement: { classList, style }, body: { style: {} } });
    return { classList, style };
  }
  const toggles = (classList: { toggle: ReturnType<typeof vi.fn> }, cls: string) =>
    classList.toggle.mock.calls.filter((c) => c[0] === cls).map((c) => c[1]);
  const setNames = (style: { setProperty: ReturnType<typeof vi.fn> }) =>
    style.setProperty.mock.calls.map((c) => c[0]);

  it("星夜流心：挂皮肤 class，且不再写入内联 --accent/--selection/--accent-glow（皮肤令牌接管强调色）", () => {
    const { classList, style } = stubDocWithSpies();
    localStorage.setItem(
      "novaedit-settings",
      JSON.stringify({ skin: "starryFlow", accentColor: "#f38ba8", theme: "light", settingsVersion: 2 })
    );
    useSettingsStore.getState().loadSettings();
    expect(toggles(classList, "skin-starry-flow")).toEqual([true]);
    expect(setNames(style)).not.toContain("--accent");
    expect(setNames(style)).not.toContain("--selection");
    expect(setNames(style)).not.toContain("--accent-glow");
  });

  it("默认皮肤：照常把用户强调色写成内联变量", () => {
    const { classList, style } = stubDocWithSpies();
    localStorage.setItem(
      "novaedit-settings",
      JSON.stringify({ skin: "default", accentColor: "#f38ba8", theme: "light", settingsVersion: 2 })
    );
    useSettingsStore.getState().loadSettings();
    expect(toggles(classList, "skin-starry-flow")).toEqual([false]);
    const accent = style.setProperty.mock.calls.find((c) => c[0] === "--accent");
    expect(accent?.[1]).toMatch(/#f38ba8/i);
  });

  it("从星夜流心切回默认皮肤：恢复用户强调色的内联变量", () => {
    const { style } = stubDocWithSpies();
    useSettingsStore.setState({ skin: "starryFlow", accentColor: "#f38ba8" });
    useSettingsStore.getState().updateSetting("skin", "default");
    const accent = style.setProperty.mock.calls.find((c) => c[0] === "--accent");
    expect(accent?.[1]).toMatch(/#f38ba8/i);
  });

  it("皮肤接管强调色期间修改强调色：先存下来，不写内联变量", () => {
    const { style } = stubDocWithSpies();
    useSettingsStore.setState({ skin: "starryFlow", accentColor: "#f38ba8" });
    useSettingsStore.getState().updateSetting("accentColor", "#ec4899");
    expect(useSettingsStore.getState().accentColor).toBe("#ec4899");
    expect(setNames(style)).not.toContain("--accent");
  });

  it("星夜流心强制深色：theme=light 也挂 .dark（表单控件 / CodeMirror 基础主题走深色）", () => {
    const { classList } = stubDocWithSpies();
    localStorage.setItem(
      "novaedit-settings",
      JSON.stringify({ skin: "starryFlow", theme: "light", settingsVersion: 2 })
    );
    useSettingsStore.getState().loadSettings();
    expect(classList.add).toHaveBeenCalledWith("dark");
  });

  it("没有设置存档时也挂上默认皮肤 class（原先 html 不带任何皮肤 class）", () => {
    const { classList } = stubDocWithSpies();
    useSettingsStore.getState().loadSettings();
    expect(toggles(classList, "skin-starry-flow")).toEqual([true]);
  });
});
