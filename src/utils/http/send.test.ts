// @vitest-environment happy-dom
// sendFromEditor 集成：环境 SSLConfiguration → verify_ssl 透传到 Rust 引擎
import { describe, expect, it, beforeEach, vi } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { sendFromEditor } from "./send";
import { useHttpStore } from "@/store/httpStore";
import { useTabStore } from "@/store/tabStore";

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

const ENV_SSL = JSON.stringify({
  dev: {
    SSLConfiguration: { verifyHostCertificate: false },
    baseUrl: "https://10.128.9.126:8445",
  },
});

const DOC = "### 自签名用例\nPOST {{baseUrl}}/api/x\nContent-Type: application/json\n\n{}\n";

function createView(doc: string): EditorView {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const state = EditorState.create({ doc });
  return new EditorView({ state, parent: el });
}

beforeEach(() => {
  invokeMock.mockReset();
  invokeMock.mockResolvedValue({ status: 200, statusText: "OK", headers: [], body: "{}", finalUrl: "", elapsedMs: 1, sizeBytes: 2 });
  useHttpStore.setState({
    envsByDir: {},
    envOptionsByDir: {},
    activeEnvDir: "",
    activeEnvName: "",
    lastResponse: null,
    lastResponseBlockName: "",
    lastRequestUrl: null,
    lastRequestMethod: "",
    sending: false,
    lastError: null,
  });
  useTabStore.setState({
    activeTabId: "t1",
    tabs: [{ id: "t1", name: "a.http", kind: "file", content: DOC, language: "http", encoding: "UTF-8", lineEnding: "LF", indentSize: 2, indentType: "spaces", dirty: false, createdAt: 1, filePath: "/tmp/http-test/a.http" } as never],
  });
});

describe("sendFromEditor 的 SSL 配置透传", () => {
  it("dev 环境带 verifyHostCertificate:false → invoke 收到 verify_ssl:false（普通发送路径）", async () => {
    useHttpStore.getState().loadEnvFile("/tmp/http-test", ENV_SSL);
    useHttpStore.getState().activateEnv("/tmp/http-test", "dev");
    const view = createView(DOC);
    expect(sendFromEditor(view)).toBe(true);
    // 等待异步发送链完成
    await vi.waitFor(() => expect(invokeMock).toHaveBeenCalled());
    const args = invokeMock.mock.calls.find((c) => c[0] === "http_request")?.[1] as Record<string, unknown>;
    expect(args?.url).toBe("https://10.128.9.126:8445/api/x");
    expect(args?.verifySsl).toBe(false);
    view.destroy();
  });

  it("重启后缓存为空：发送前自动补载环境并保留 noVerify", async () => {
    // 不预先 loadEnvFile——模拟重启后 envsByDir 空，发送时自动从磁盘补载
    invokeMock.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === "http_request") {
        return { status: 200, statusText: "OK", headers: [], body: "{}", finalUrl: "", elapsedMs: 1, sizeBytes: 2 };
      }
      if (cmd === "list_directory" && args?.path === "/tmp/http-test") {
        return [{ name: "http-client.env.json", path: "/tmp/http-test/http-client.env.json", is_dir: false, size: 1, modified: "", extension: "json" }];
      }
      if (cmd === "read_file") return { content: ENV_SSL, encoding: "UTF-8", line_count: 8 };
      return [];
    });
    // activeEnv 已持久化恢复，但 envsByDir 空
    useHttpStore.setState({ activeEnvDir: "/tmp/http-test", activeEnvName: "dev" });
    const view = createView(DOC);
    expect(sendFromEditor(view)).toBe(true);
    await vi.waitFor(() => expect(invokeMock).toHaveBeenCalledWith("http_request", expect.anything()));
    const args = invokeMock.mock.calls.find((c) => c[0] === "http_request")?.[1] as Record<string, unknown>;
    expect(args?.verifySsl).toBe(false);
    view.destroy();
  });
});
