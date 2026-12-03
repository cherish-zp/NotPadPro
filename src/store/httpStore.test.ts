import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { useHttpStore, parseEnvJson } from "./httpStore";
import type { HttpResponseData } from "@/utils/http/types";

// node 环境没有 localStorage，用内存实现 mock（参考 settingsStore.test.ts 的 MemStorage 模式）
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

// vi.hoisted 保证 mock 函数在 vi.mock 工厂提升执行前已存在
const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

const RESP: HttpResponseData = {
  status: 200,
  statusText: "OK",
  headers: [["content-type", "application/json"]],
  body: '{"ok":true}',
  finalUrl: "http://x/api",
  elapsedMs: 12,
  sizeBytes: 11,
};

const GET_BLOCK = {
  name: "示例请求",
  method: "GET",
  url: "http://x/api/users",
  headers: [["Accept", "{{ct}}"] as [string, string]],
  body: null,
};

beforeEach(() => {
  vi.stubGlobal("localStorage", new MemStorage());
  invokeMock.mockReset();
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

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("parseEnvJson 容忍 JetBrains SSLConfiguration 对象值", () => {
  it("环境内的非字符串值（SSLConfiguration 对象）跳过该键，字符串键保留", () => {
    const json = JSON.stringify({
      local: {
        SSLConfiguration: { verifyHostCertificate: false },
        baseUrl: "http://localhost:8445",
      },
      dev: {
        SSLConfiguration: { verifyHostCertificate: false },
        baseUrl: "https://10.128.9.126:8445",
      },
    });
    const r = parseEnvJson(json);
    expect(Object.keys(r).sort()).toEqual(["dev", "local"]);
    expect(r.local).toEqual({ baseUrl: "http://localhost:8445" });
    expect(r.dev).toEqual({ baseUrl: "https://10.128.9.126:8445" });
  });

  it("全部值为非字符串的环境仍保留（空变量表）但无可用键", () => {
    const json = JSON.stringify({ only: { flag: { a: 1 } } });
    const r = parseEnvJson(json);
    expect(r.only).toEqual({});
  });
});

describe("httpStore.send", () => {
  it("发送成功：变量替换后调 invoke，写入 lastResponse 与块名，sending 归位 false", async () => {
    invokeMock.mockResolvedValue(RESP);
    await useHttpStore.getState().send(GET_BLOCK, (t) =>
      t.replace("{{baseUrl}}", "http://x").replace("{{ct}}", "application/json")
    );
    expect(invokeMock).toHaveBeenCalledWith("http_request", {
      method: "GET",
      url: "http://x/api/users",
      headers: [["Accept", "application/json"]],
      body: null,
      timeoutSecs: 30,
      verifySsl: true,
    });
    expect(useHttpStore.getState().lastResponse).toEqual(RESP);
    expect(useHttpStore.getState().lastResponseBlockName).toBe("示例请求");
    expect(useHttpStore.getState().sending).toBe(false);
    expect(useHttpStore.getState().lastError).toBeNull();
  });

  it("请求体存在：body 经 applyVars 替换后随参数传出", async () => {
    invokeMock.mockResolvedValue(RESP);
    await useHttpStore.getState().send(
      { name: "n", method: "POST", url: "http://u/x", headers: [], body: '{"k":"{{token}}"}' },
      (t) => t.replace("{{token}}", "t1")
    );
    expect(invokeMock).toHaveBeenCalledWith(
      "http_request",
      expect.objectContaining({ body: '{"k":"t1"}' })
    );
  });

  it("发送失败：lastError 记录消息、lastResponse 置空、sending 归位 false", async () => {
    invokeMock.mockRejectedValue(new Error("连接被拒绝"));
    await useHttpStore.getState().send(GET_BLOCK, (t) => t);
    expect(useHttpStore.getState().lastError).toBe("连接被拒绝");
    expect(useHttpStore.getState().lastResponse).toBeNull();
    expect(useHttpStore.getState().lastResponseBlockName).toBe("");
    expect(useHttpStore.getState().sending).toBe(false);
  });

  it("非 Tauri 环境（window 存在但无 __TAURI_INTERNALS__）：lastError 为可读提示", async () => {
    vi.stubGlobal("window", {}); // 无 __TAURI_INTERNALS__，模拟纯浏览器 dev server
    invokeMock.mockRejectedValue(new TypeError("Cannot read properties of undefined"));
    await useHttpStore.getState().send(GET_BLOCK, (t) => t);
    expect(useHttpStore.getState().lastError).toBe("非 Tauri 环境");
  });

  it("sending 状态流转：请求挂起期间为 true，resolve 后为 false", async () => {
    let resolveFn!: (v: HttpResponseData) => void;
    invokeMock.mockImplementation(
      () => new Promise<HttpResponseData>((res) => (resolveFn = res))
    );
    const pending = useHttpStore.getState().send(GET_BLOCK, (t) => t);
    // send 在 invoke 前有 await import（微任务），先让执行推进到 invoke 挂起点
    await new Promise((r) => setTimeout(r, 0));
    expect(useHttpStore.getState().sending).toBe(true);
    resolveFn(RESP);
    await pending;
    expect(useHttpStore.getState().sending).toBe(false);
  });

  it("clearResponse 清空响应、块名与错误", async () => {
    invokeMock.mockResolvedValue(RESP);
    await useHttpStore.getState().send(GET_BLOCK, (t) => t);
    useHttpStore.getState().clearResponse();
    expect(useHttpStore.getState().lastResponse).toBeNull();
    expect(useHttpStore.getState().lastResponseBlockName).toBe("");
    expect(useHttpStore.getState().lastError).toBeNull();
  });
});

describe("httpStore 环境管理（按文件夹作用域）", () => {
  it("loadEnvFile 按 dir 解析：顶层键为环境名，envsByDir[dir] 同步更新", () => {
    useHttpStore.getState().loadEnvFile(
      "/root",
      JSON.stringify({ dev: { baseUrl: "http://a" }, prod: { baseUrl: "http://b" } })
    );
    expect(useHttpStore.getState().envsByDir["/root"]).toEqual({
      dev: { baseUrl: "http://a" },
      prod: { baseUrl: "http://b" },
    });
  });

  it("loadEnvFile 损坏内容：envsByDir 不受影响，不抛错", () => {
    useHttpStore.getState().loadEnvFile("/root", "{broken");
    expect(useHttpStore.getState().envsByDir["/root"]).toEqual({});
  });

  it("loadEnvFile 同目录重复加载：同名环境覆盖，异名环境合并", () => {
    useHttpStore.getState().loadEnvFile("/root", JSON.stringify({ dev: { a: "1" } }));
    useHttpStore.getState().loadEnvFile("/root", JSON.stringify({ dev: { a: "2" }, staging: {} }));
    expect(useHttpStore.getState().envsByDir["/root"].dev.a).toBe("2");
    expect(Object.keys(useHttpStore.getState().envsByDir["/root"])).toEqual(["dev", "staging"]);
  });

  it("activateEnv 选定环境，防抖写盘后 localStorage 里有值", () => {
    vi.useFakeTimers();
    useHttpStore.getState().activateEnv("/root", "dev");
    useHttpStore.getState().activateEnv("/root", "prod"); // 防抖窗口内合并为最后一次
    vi.advanceTimersByTime(300);
    const raw = localStorage.getItem("novaedit-http");
    expect(raw).not.toBeNull();
    const saved = JSON.parse(raw as string);
    expect(saved.activeEnvDir).toBe("/root");
    expect(saved.activeEnvName).toBe("prod");
  });
});

describe("parseEnvJson", () => {
  it("合法环境文件：返回 环境名→变量表 映射", () => {
    expect(parseEnvJson('{"dev":{"baseUrl":"http://a","token":"t"}}')).toEqual({
      dev: { baseUrl: "http://a", token: "t" },
    });
  });

  it("JSON 解析失败返回 {}", () => {
    expect(parseEnvJson("not json")).toEqual({});
  });

  it("顶层非对象（字符串/数组/null）返回 {}", () => {
    expect(parseEnvJson('"str"')).toEqual({});
    expect(parseEnvJson("[1,2]")).toEqual({});
    expect(parseEnvJson("null")).toEqual({});
  });

  it("非字符串变量键跳过但环境保留（兼容 JetBrains SSLConfiguration 节）", () => {
    expect(parseEnvJson('{"bad":{"a":1},"good":{"b":"x"}}')).toEqual({
      bad: {},
      good: { b: "x" },
    });
    expect(parseEnvJson('{"arr":["x"]}')).toEqual({});
  });
});

describe("按文件夹作用域的环境（envsByDir / activateEnv / getActiveVars）", () => {
  beforeEach(() => {
    useHttpStore.setState({
      envs: {},
      envNames: [],
      currentEnv: "",
      envsByDir: {},
      activeEnvDir: "",
      activeEnvName: "",
    } as Partial<ReturnType<typeof useHttpStore.getState>>);
  });

  it("loadEnvFile 按 dir 写入 envsByDir；同名环境互不覆盖（不同文件夹）", () => {
    useHttpStore.getState().loadEnvFile("/root", '{"dev":{"baseUrl":"http://root"}}');
    useHttpStore.getState().loadEnvFile("/root/sub", '{"dev":{"baseUrl":"http://sub"}}');
    const s = useHttpStore.getState();
    expect(s.envsByDir["/root"]).toEqual({ dev: { baseUrl: "http://root" } });
    expect(s.envsByDir["/root/sub"]).toEqual({ dev: { baseUrl: "http://sub" } });
  });

  it("activateEnv 选定作用域；getActiveVars 返回该目录该环境的变量", () => {
    useHttpStore.getState().loadEnvFile("/root", '{"dev":{"baseUrl":"http://root"},"local":{"baseUrl":"http://l"}}');
    useHttpStore.getState().activateEnv("/root", "dev");
    expect(useHttpStore.getState().getActiveVars()).toEqual({ baseUrl: "http://root" });
    useHttpStore.getState().activateEnv("/root", "local");
    expect(useHttpStore.getState().getActiveVars()).toEqual({ baseUrl: "http://l" });
  });

  it("未激活或目录/环境不存在 → getActiveVars 返回空对象", () => {
    expect(useHttpStore.getState().getActiveVars()).toEqual({});
    useHttpStore.getState().loadEnvFile("/root", '{"dev":{"baseUrl":"http://root"}}');
    useHttpStore.getState().activateEnv("/root", "dev");
    useHttpStore.getState().loadEnvFile("/other", '{"dev":{"baseUrl":"http://other"}}');
    useHttpStore.getState().activateEnv("/other", "dev");
    expect(useHttpStore.getState().getActiveVars()).toEqual({ baseUrl: "http://other" });
    useHttpStore.getState().activateEnv("/missing", "dev");
    expect(useHttpStore.getState().getActiveVars()).toEqual({});
  });

  it("activateEnv 持久化（防抖写盘含 activeEnvDir/activeEnvName），hydrate 恢复", () => {
    vi.useFakeTimers();
    useHttpStore.getState().loadEnvFile("/root", '{"dev":{"baseUrl":"http://root"}}');
    useHttpStore.getState().activateEnv("/root", "dev");
    vi.advanceTimersByTime(400);
    const saved = JSON.parse(localStorage.getItem("novaedit-http")!);
    expect(saved.activeEnvDir).toBe("/root");
    expect(saved.activeEnvName).toBe("dev");
    // 模拟重启：清空内存后 hydrate 恢复
    useHttpStore.setState({ activeEnvDir: "", activeEnvName: "" });
    useHttpStore.getState().hydrate();
    expect(useHttpStore.getState().activeEnvDir).toBe("/root");
    expect(useHttpStore.getState().activeEnvName).toBe("dev");
    vi.useRealTimers();
  });
});

describe("发送前 URL 校验与实际地址记录", () => {
  it("替换后仍是相对地址（{{baseUrl}} 未配置）：不调 invoke，报可读错误", async () => {
    await useHttpStore.getState().send(
      { name: "n", method: "POST", url: "{{baseUrl}}/api/x", headers: [], body: null },
      (t) => t // 环境里没有 baseUrl，原样保留
    );
    expect(invokeMock).not.toHaveBeenCalled();
    const err = useHttpStore.getState().lastError ?? "";
    expect(err).toContain("请求地址无效");
    expect(err).toContain("{{baseUrl}}");
    expect(useHttpStore.getState().sending).toBe(false);
  });

  it("发送成功：lastRequestUrl 记录替换后的完整地址", async () => {
    invokeMock.mockResolvedValue(RESP);
    await useHttpStore.getState().send(
      { name: "n", method: "POST", url: "{{baseUrl}}/api/x", headers: [], body: null },
      (t) => t.replace("{{baseUrl}}", "http://localhost:8445")
    );
    expect(useHttpStore.getState().lastRequestUrl).toBe("http://localhost:8445/api/x");
  });

  it("发送失败（网络层）：lastRequestUrl 仍记录尝试过的地址", async () => {
    invokeMock.mockRejectedValue(new Error("连接被拒绝"));
    await useHttpStore.getState().send(
      { name: "n", method: "GET", url: "http://10.0.0.1/x", headers: [], body: null },
      (t) => t
    );
    expect(useHttpStore.getState().lastRequestUrl).toBe("http://10.0.0.1/x");
  });
});

describe("ensureVarsAvailable（发送前自动补载环境，重启/未开面板场景）", () => {
  const ENV_CONTENT = JSON.stringify({
    dev: { baseUrl: "http://dev-host" },
    local: { baseUrl: "http://local-host" },
  });

  /** 构造带 invoke 的 store 环境：dir 下有 http-client.env.json */
  function setupDir(dir: string) {
    return invokeMock.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === "list_directory" && args?.path === dir) {
        return [{ name: "http-client.env.json", path: `${dir}/http-client.env.json`, is_dir: false, size: 1, modified: "", extension: "json" }];
      }
      if (cmd === "read_file") return { content: ENV_CONTENT, encoding: "UTF-8", line_count: 8 };
      return [];
    });
  }

  it("已激活且有缓存变量 → 直接返回，不触发 IO", async () => {
    useHttpStore.getState().loadEnvFile("/root", ENV_CONTENT);
    useHttpStore.getState().activateEnv("/root", "dev");
    const io = setupDir("/root");
    const vars = await useHttpStore.getState().ensureVarsAvailable("/root");
    expect(vars).toEqual({ baseUrl: "http://dev-host" });
    expect(io).toHaveBeenCalledTimes(0);
  });

  it("激活了环境但缓存为空（重启后）→ 从磁盘重载该目录后返回变量", async () => {
    useHttpStore.getState().activateEnv("/root", "dev"); // 持久化恢复，但 envsByDir 空
    const io = setupDir("/root");
    const vars = await useHttpStore.getState().ensureVarsAvailable("/root");
    expect(vars).toEqual({ baseUrl: "http://dev-host" });
    expect(io).toHaveBeenCalled();
  });

  it("从未激活环境 → 自动发现请求文件所在目录的环境并激活第一个", async () => {
    const io = setupDir("/root");
    const vars = await useHttpStore.getState().ensureVarsAvailable("/root");
    expect(vars).toEqual({ baseUrl: "http://dev-host" });
    expect(useHttpStore.getState().activeEnvDir).toBe("/root");
    expect(useHttpStore.getState().activeEnvName).toBe("dev");
    expect(io).toHaveBeenCalled();
  });

  it("目录里没有 env 文件 → 返回空对象（不报错）", async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === "list_directory") return [];
      return null;
    });
    const vars = await useHttpStore.getState().ensureVarsAvailable("/empty");
    expect(vars).toEqual({});
  });
});

describe("SSLConfiguration 解析与 verify_ssl 透传", () => {
  const ENV_SSL = JSON.stringify({
    dev: {
      SSLConfiguration: { verifyHostCertificate: false },
      baseUrl: "https://10.128.9.126:8445",
    },
    prod: { baseUrl: "https://prod-host" },
  });

  it("loadEnvFile 记录 verifyHostCertificate:false 的环境为不校验证书", () => {
    useHttpStore.getState().loadEnvFile("/root", ENV_SSL);
    useHttpStore.getState().activateEnv("/root", "dev");
    expect(useHttpStore.getState().getActiveEnvOptions()).toEqual({ noVerify: true });
    useHttpStore.getState().activateEnv("/root", "prod");
    expect(useHttpStore.getState().getActiveEnvOptions()).toEqual({ noVerify: false });
  });

  it("send 传 verify_ssl:false（不校验证书环境）", async () => {
    useHttpStore.getState().loadEnvFile("/root", ENV_SSL);
    useHttpStore.getState().activateEnv("/root", "dev");
    invokeMock.mockResolvedValue(RESP);
    await useHttpStore.getState().send(
      { name: "n", method: "GET", url: "{{baseUrl}}/x", headers: [], body: null, verifySsl: false },
      (t) => t.replace("{{baseUrl}}", "https://10.128.9.126:8445")
    );
    expect(invokeMock).toHaveBeenCalledWith(
      "http_request",
      expect.objectContaining({ verifySsl: false })
    );
  });

  it("默认环境（无 SSL 配置）send 传 verify_ssl:true", async () => {
    invokeMock.mockResolvedValue(RESP);
    await useHttpStore.getState().send(
      { name: "n", method: "GET", url: "http://x/y", headers: [], body: null },
      (t) => t
    );
    expect(invokeMock).toHaveBeenCalledWith(
      "http_request",
      expect.objectContaining({ verifySsl: true })
    );
  });
});
