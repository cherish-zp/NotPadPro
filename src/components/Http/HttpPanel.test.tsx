// @vitest-environment happy-dom
// HttpPanel 渲染冒烟测试：未设根目录 → 选择按钮；选择目录 → 写入 settings；
// 已设根目录 → 列出文件树并点击文件走 openPathAsTab 打开。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import HttpPanel from "./HttpPanel";
import { useSettingsStore } from "@/store/settingsStore";
import { useHttpStore } from "@/store/httpStore";

// React 19 要求在 act 环境中显式标记
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const { invokeMock, dialogOpenMock, openPathAsTabMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
  dialogOpenMock: vi.fn(),
  openPathAsTabMock: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: (...args: unknown[]) => dialogOpenMock(...args),
}));

vi.mock("@/utils/openFile", () => ({
  openPathAsTab: (...args: unknown[]) => openPathAsTabMock(...args),
}));

// useTauri 内部有自己的非 Tauri 守卫（mock @tauri-apps/api/core 拦不到 read_file），整 hook mock 掉。
// 引用必须模块级稳定：HttpPanel 的 loadDir/useEffect 依赖 readFile 引用，
// 每渲染新建函数会触发 effect 无限循环（真实 useTauri 有 useCallback 故无此问题）
vi.mock("@/hooks/useTauri", () => {
  const detectEncoding = async () => "UTF-8";
  const readFile = async (path: string, encoding?: string) =>
    invokeMock("read_file", { path, encoding });
  return {
    useTauri: () => ({ detectEncoding, readFile }),
  };
});

const DIR_SUB = {
  name: "sub",
  path: "/tmp/http-test/sub",
  is_dir: true,
  size: 0,
  modified: "",
  extension: "",
};

/** React 受控 input 的测试辅助：用原生 value setter 绕过 React 劫持，再派发 input 事件 */
function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value"
  )!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const FILE_A = {
  name: "a.http",
  path: "/tmp/http-test/a.http",
  is_dir: false,
  size: 10,
  modified: "",
  extension: "http",
};


const ENV_FILE = {
  name: "http-client.env.json",
  path: "/tmp/http-test/http-client.env.json",
  is_dir: false,
  size: 259,
  modified: "",
  extension: "json",
};

const ENV_JSON_WITH_SSL = JSON.stringify({
  local: { SSLConfiguration: { verifyHostCertificate: false }, baseUrl: "http://localhost:8445" },
  dev: { SSLConfiguration: { verifyHostCertificate: false }, baseUrl: "https://10.128.9.126:8445" },
});

let root: Root | null = null;
let container: HTMLElement | null = null;

async function renderPanel() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<HttpPanel />);
  });
}

beforeEach(() => {
  invokeMock.mockReset();
  dialogOpenMock.mockReset();
  openPathAsTabMock.mockReset();
  // zustand 全局单例：测试间手动重置组件依赖的字段
  useSettingsStore.setState({ httpRootDir: "" });
  useHttpStore.setState({
    envsByDir: {},
    activeEnvDir: "",
    activeEnvName: "",
    lastResponse: null,
    lastResponseBlockName: "",
    sending: false,
    lastError: null,
  });
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = null;
  }
  container?.remove();
  container = null;
});

describe("HttpPanel 渲染冒烟", () => {
  it("未设置根目录：渲染出「选择 HTTP 工作区目录」按钮，不列文件", async () => {
    await renderPanel();
    const btn = [...container!.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("选择 HTTP 工作区目录")
    );
    expect(btn).toBeTruthy();
    expect(container!.textContent).not.toContain("a.http");
  });

  it("点击选择按钮：dialog 返回目录后 settings.httpRootDir 更新", async () => {
    dialogOpenMock.mockResolvedValue("/tmp/http-test");
    await renderPanel();
    const btn = [...container!.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("选择 HTTP 工作区目录")
    );
    await act(async () => {
      btn!.click();
    });
    expect(dialogOpenMock).toHaveBeenCalledTimes(1);
    expect(useSettingsStore.getState().httpRootDir).toBe("/tmp/http-test");
    // 目录名展示替换了选择按钮
    expect(container!.textContent).toContain("http-test");
  });

  it("根目录已设：渲染出文件夹与 .http 文件，点击文件走 openPathAsTab", async () => {
    useSettingsStore.setState({ httpRootDir: "/tmp/http-test" });
    invokeMock.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === "list_directory" && args?.path === "/tmp/http-test") {
        return [DIR_SUB, FILE_A];
      }
      return [];
    });
    await renderPanel();
    expect(container!.textContent).toContain("sub");
    expect(container!.textContent).toContain("a.http");

    const fileRow = container!.querySelector(
      '[data-path="/tmp/http-test/a.http"]'
    ) as HTMLElement;
    expect(fileRow).toBeTruthy();
    await act(async () => {
      fileRow.click();
    });
    expect(openPathAsTabMock).toHaveBeenCalledWith(
      "/tmp/http-test/a.http",
      expect.objectContaining({
        detectEncoding: expect.any(Function),
        readFile: expect.any(Function),
      })
    );
  });

  it("点击文件夹行：懒加载调用 list_directory 拉子目录", async () => {
    useSettingsStore.setState({ httpRootDir: "/tmp/http-test" });
    invokeMock.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === "list_directory" && args?.path === "/tmp/http-test") {
        return [DIR_SUB];
      }
      if (cmd === "list_directory" && args?.path === "/tmp/http-test/sub") {
        return [FILE_A];
      }
      return [];
    });
    await renderPanel();
    const dirRow = container!.querySelector('[data-path="/tmp/http-test/sub"]') as HTMLElement;
    await act(async () => {
      dirRow.click();
    });
    // 展开后子目录内容（懒加载）出现
    expect(container!.textContent).toContain("a.http");
  });

  it("重命名文件：hover 行点重命名 → 行内输入新名回车 → rename_file 被调且刷新目录", async () => {
    useSettingsStore.setState({ httpRootDir: "/tmp/http-test" });
    invokeMock.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === "list_directory" && args?.path === "/tmp/http-test") {
        return [FILE_A];
      }
      return [];
    });
    await renderPanel();
    // hover 行让操作按钮出现（opacity 由 hover 控制，但按钮始终在 DOM 中，直接按 title 找）
    const renameBtn = [...container!.querySelectorAll("button")].find(
      (b) => b.getAttribute("title") === "重命名"
    );
    expect(renameBtn).toBeTruthy();
    await act(async () => {
      renameBtn!.click();
    });
    // 行内出现输入框（预填旧名）
    const input = container!.querySelector<HTMLInputElement>(
      'input[aria-label="重命名"]'
    )!;
    expect(input).toBeTruthy();
    expect(input.value).toBe("a.http");
    // 输入新名并回车
    invokeMock.mockClear();
    await act(async () => {
      setInputValue(input, "b.http");
    });
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(invokeMock).toHaveBeenCalledWith("rename_file", {
      oldPath: "/tmp/http-test/a.http",
      newPath: "/tmp/http-test/b.http",
    });
  });

  it("重命名校验：含路径分隔符的名字不调用 rename_file", async () => {
    useSettingsStore.setState({ httpRootDir: "/tmp/http-test" });
    invokeMock.mockImplementation(async (cmd: string) => (cmd === "list_directory" ? [FILE_A] : []));
    await renderPanel();
    const renameBtn = [...container!.querySelectorAll("button")].find(
      (b) => b.getAttribute("title") === "重命名"
    )!;
    await act(async () => {
      renameBtn.click();
    });
    const input = container!.querySelector<HTMLInputElement>(
      'input[aria-label="重命名"]'
    )!;
    invokeMock.mockClear();
    await act(async () => {
      setInputValue(input, "evil/../name");
    });
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(invokeMock).not.toHaveBeenCalled();
    // 输入框仍处于编辑态（未确认）
    expect(container!.querySelector('input[aria-label="重命名"]')).toBeTruthy();
  });

  it("根目录 env 文件自动发现：环境出现且自动选中第一个（SSLConfiguration 被容忍）", async () => {
    useSettingsStore.setState({ httpRootDir: "/tmp/http-test" });
    invokeMock.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === "list_directory" && args?.path === "/tmp/http-test") return [ENV_FILE];
      if (cmd === "read_file") return { content: ENV_JSON_WITH_SSL, encoding: "UTF-8", line_count: 12 };
      return [];
    });
    await renderPanel();
    // 等待异步读文件 + 自动选中完成
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(useHttpStore.getState().envsByDir["/tmp/http-test"]).toEqual({
      local: { baseUrl: "http://localhost:8445" },
      dev: { baseUrl: "https://10.128.9.126:8445" },
    });
    // 自动选中 JSON 键序第一个环境
    expect(useHttpStore.getState().activeEnvDir).toBe("/tmp/http-test");
    expect(useHttpStore.getState().activeEnvName).toBe("local");
  });

  it("子目录 env.json 按自身文件夹作用域加载，且不会抢根目录的自动选中", async () => {
    useSettingsStore.setState({ httpRootDir: "/tmp/http-test" });
    const envInSub = { ...ENV_FILE, path: "/tmp/http-test/sub/http-client.env.json" };
    invokeMock.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === "list_directory" && args?.path === "/tmp/http-test") return [DIR_SUB];
      if (cmd === "list_directory" && args?.path === "/tmp/http-test/sub") return [envInSub];
      if (cmd === "read_file") return { content: ENV_JSON_WITH_SSL, encoding: "UTF-8", line_count: 12 };
      return [];
    });
    await renderPanel();
    const dirRow = container!.querySelector('[data-path="/tmp/http-test/sub"]') as HTMLElement;
    await act(async () => {
      dirRow.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    // 子目录环境按自身文件夹作用域入缓存
    expect(useHttpStore.getState().envsByDir["/tmp/http-test/sub"]).toEqual({
      local: { baseUrl: "http://localhost:8445" },
      dev: { baseUrl: "https://10.128.9.126:8445" },
    });
    // 自动选中只发生在根目录：子目录环境不会抢占激活作用域
    expect(useHttpStore.getState().activeEnvDir).toBe("");
    expect(useHttpStore.getState().activeEnvName).toBe("");
  });
});
