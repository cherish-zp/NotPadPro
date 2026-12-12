import { create } from "zustand";
import type { HttpResponseData } from "@/utils/http/types";

const STORAGE_KEY = "novaedit-http";
// 写盘防抖：与 tabStore 的 schedulePersist 同模式
const PERSIST_DEBOUNCE_MS = 300;

/**
 * 发送一个请求所需的字段（解析器产出的 HttpRequestBlock 的发送子集）。
 * 面板只依赖该子集，不 import parser（解析由编辑器集成任务负责）。
 */
export interface HttpSendBlock {
  name: string;
  method: string;
  url: string;
  headers: [string, string][];
  body: string | null;
  /** `< @file` 引用：文件内容不做变量替换 */
  bodyNoSub?: boolean;
  /** 是否校验 SSL 证书；false = 接受自签名/私有 CA（来自环境 SSLConfiguration） */
  verifySsl?: boolean;
}

/**
 * 最小环境文件解析：http-client.env.json 格式（顶层键=环境名，值=字符串变量表）。
 * JSON 解析失败或顶层不是对象返回 {}；某个环境的值不是纯字符串变量表时跳过该环境。
 * 自带实现而不 import utils/http/variables，避免对并行产出文件的构建期依赖。
 */
export function parseEnvJson(json: string): Record<string, Record<string, string>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
  const result: Record<string, Record<string, string>> = {};
  for (const [envName, vars] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof vars !== "object" || vars === null || Array.isArray(vars)) continue;
    // JetBrains 官方 env 文件常混入非字符串配置节（如 SSLConfiguration 对象）——
    // 只跳过该键，环境本身保留（此前「一票否决丢整个环境」会把 local/dev 全弄没）
    const record: Record<string, string> = {};
    for (const [k, v] of Object.entries(vars as Record<string, unknown>)) {
      if (typeof v !== "string") continue;
      record[k] = v;
    }
    result[envName] = record;
  }
  return result;
}

/**
 * 解析 JetBrains SSLConfiguration 节：verifyHostCertificate === false 的环境
 * 标记为「不校验证书」（内网自签名/私有 CA 场景）。返回 环境名 → noVerify。
 */
export function parseEnvSslOptions(json: string): Record<string, boolean> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
  const result: Record<string, boolean> = {};
  for (const [envName, vars] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof vars !== "object" || vars === null || Array.isArray(vars)) continue;
    const ssl = (vars as Record<string, unknown>).SSLConfiguration;
    if (
      typeof ssl === "object" &&
      ssl !== null &&
      !Array.isArray(ssl) &&
      (ssl as Record<string, unknown>).verifyHostCertificate === false
    ) {
      result[envName] = true;
    }
  }
  return result;
}

// ---------------- 持久化（300ms 防抖；只落 currentEnv） ----------------
// envs/envNames 是 env 文件的解析缓存，文件在磁盘上随时可重新发现读取，不落盘。
interface PersistedHttpState {
  activeEnvDir: string;
  activeEnvName: string;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function schedulePersist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const s = useHttpStore.getState();
      const snapshot: PersistedHttpState = { activeEnvDir: s.activeEnvDir, activeEnvName: s.activeEnvName };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch (e) {
      console.error("保存 HTTP 面板状态失败:", e);
    }
  }, PERSIST_DEBOUNCE_MS);
}

function loadFromStorage(): PersistedHttpState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedHttpState;
  } catch {
    return null;
  }
}

interface HttpStore {
  /** 按文件夹作用域的环境缓存：目录路径 → 环境名 → 变量表（每个文件夹自己的 env.json） */
  envsByDir: Record<string, Record<string, Record<string, string>>>;
  /** 按文件夹作用域的环境选项：目录 → 环境名 → 选项（noVerify=不校验 SSL 证书） */
  envOptionsByDir: Record<string, Record<string, { noVerify: boolean }>>;
  /** 当前生效的环境作用域（用户点选的文件夹 + 环境名） */
  activeEnvDir: string;
  activeEnvName: string;
  lastResponse: HttpResponseData | null;
  lastResponseBlockName: string;
  /** 最近一次尝试的请求地址（{{变量}} 替换后的完整 URL；成功/失败都记录） */
  lastRequestUrl: string | null;
  lastRequestMethod: string;
  sending: boolean;
  lastError: string | null;
  /** 启动时从 localStorage 恢复激活环境（面板挂载时调用） */
  hydrate: () => void;
  /** 选定生效环境：所在目录 + 环境名（文件夹顶部环境条点选） */
  activateEnv: (dir: string, name: string) => void;
  /** 解析 env 文件内容并入该目录缓存（同名覆盖）；解析后无字符串键的环境保留空表 */
  loadEnvFile: (dir: string, content: string) => void;
  /** 当前生效环境的变量表（未激活/不存在 → 空对象；send 与 UI 用） */
  getActiveVars: () => Record<string, string>;
  /** 当前生效环境的选项（noVerify 等；未激活 → {}） */
  getActiveEnvOptions: () => { noVerify: boolean };
  /**
   * 发送前确保环境变量可用（重启后 envsByDir 缓存为空、或从未选过环境的场景）：
   * 1) 已激活且有缓存 → 直接返回；2) 已激活但缓存空 → 从磁盘重载该目录；
   * 3) 从未激活 → 自动发现 dirHint（请求文件所在目录）的 env 文件并激活第一个。
   * 拿不到返回 {}。invokeFn 注入便于测试，生产用 Tauri invoke。
   */
  ensureVarsAvailable: (
    dirHint: string,
    invokeFn?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>
  ) => Promise<Record<string, string>>;
  /** 变量替换后经 Rust http_request 发送；结果/错误写入 lastResponse/lastError */
  send: (block: HttpSendBlock, applyVars: (text: string) => string) => Promise<void>;
  /** 运行全部：按给定顺序逐块发送（顶栏「▶ 运行全部」按钮，.http 文件专用） */
  runAllBlocks: (blocks: HttpSendBlock[], applyVars: (text: string) => string) => Promise<void>;
  /** ... HttpSendBlock.verifySsl=false 时 Rust 侧不校验证书 */
  clearResponse: () => void;
}


export const useHttpStore = create<HttpStore>((set, get) => ({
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

  hydrate: () => {
    const stored = loadFromStorage();
    if (stored) {
      set({
        activeEnvDir: typeof stored.activeEnvDir === "string" ? stored.activeEnvDir : "",
        activeEnvName: typeof stored.activeEnvName === "string" ? stored.activeEnvName : "",
      });
    }
  },

  activateEnv: (dir, name) => {
    set({ activeEnvDir: dir, activeEnvName: name });
    schedulePersist();
  },

  loadEnvFile: (dir, content) => {
    const parsed = parseEnvJson(content);
    const ssl = parseEnvSslOptions(content);
    set((state) => ({
      envsByDir: { ...state.envsByDir, [dir]: { ...(state.envsByDir[dir] ?? {}), ...parsed } },
      envOptionsByDir: {
        ...state.envOptionsByDir,
        [dir]: { ...(state.envOptionsByDir[dir] ?? {}), ...Object.fromEntries(
          Object.keys(parsed).map((name) => [name, { noVerify: ssl[name] === true }])
        ) },
      },
    }));
  },

  getActiveVars: () => {
    const { envsByDir, activeEnvDir, activeEnvName } = get();
    if (!activeEnvDir || !activeEnvName) return {};
    return envsByDir[activeEnvDir]?.[activeEnvName] ?? {};
  },

  getActiveEnvOptions: () => {
    const { envOptionsByDir, activeEnvDir, activeEnvName } = get();
    if (!activeEnvDir || !activeEnvName) return { noVerify: false };
    return envOptionsByDir[activeEnvDir]?.[activeEnvName] ?? { noVerify: false };
  },

  ensureVarsAvailable: async (dirHint, invokeFn) => {
    const tauriInvoke = invokeFn ?? (async (cmd: string, args?: Record<string, unknown>) => {
      const { invoke } = await import("@tauri-apps/api/core");
      return invoke(cmd, args);
    });
    // 1) 已激活且有缓存
    const cached = get().getActiveVars();
    if (Object.keys(cached).length > 0) return cached;
    // 2) 已激活但缓存空（重启后）：从磁盘重载该目录
    const loadDirEnv = async (dir: string) => {
      try {
        const entries = await tauriInvoke("list_directory", { path: dir });
        if (!Array.isArray(entries)) return;
        for (const e of entries as Array<{ name: string; is_dir: boolean; path: string }>) {
          if (e.is_dir || !e.name.toLowerCase().endsWith(".env.json")) continue;
          const content = await tauriInvoke("read_file", { path: e.path, encoding: "UTF-8" });
          const c = (content as { content?: string })?.content;
          if (typeof c === "string") get().loadEnvFile(dir, c);
        }
      } catch (err) {
        console.error("加载目录环境失败:", dir, err);
      }
    };
    if (get().activeEnvDir) {
      await loadDirEnv(get().activeEnvDir);
      const vars = get().getActiveVars();
      if (Object.keys(vars).length > 0) return vars;
    }
    // 3) 从未激活：自动发现请求文件所在目录的环境并激活第一个
    if (dirHint) {
      await loadDirEnv(dirHint);
      const names = Object.keys(get().envsByDir[dirHint] ?? {});
      if (names.length > 0) {
        get().activateEnv(dirHint, names[0]);
        return get().getActiveVars();
      }
    }
    return {};
  },

  runAllBlocks: async (blocks, applyVars) => {
    // 顺序执行：与 JetBrains HTTP Client 一致；每块结果经 send 写入 last* 状态，
    // 面板最终展示最后一块（过程中 sending 一直为 true）
    const { send } = get();
    for (const block of blocks) {
      await send(block, applyVars);
    }
  },

  send: async (block, applyVars) => {
    set({ sending: true, lastError: null });
    // 变量替换后的完整请求地址（成功/失败都记录，响应面板展示）
    const requestUrl = applyVars(block.url);
    const setLastUrl = (url: string) => set({ lastRequestUrl: url, lastRequestMethod: block.method });
    if (!/^https?:\/\//i.test(requestUrl)) {
      const hint = requestUrl.includes("{{")
        ? `请求地址无效：${requestUrl} —— 其中的 {{变量}} 未配置。请在工作区 env 文件里定义并在环境条中选中，或直接写完整 http(s):// 地址`
        : `请求地址无效：${requestUrl || "(空)"} —— URL 需以 http:// 或 https:// 开头`;
      setLastUrl(requestUrl);
      set({ lastError: hint, lastResponse: null, sending: false });
      return;
    }
    setLastUrl(requestUrl);
    try {
      const url = requestUrl;
      const headers = block.headers.map(([k, v]) => [k, applyVars(v)] as [string, string]);
      const body =
        block.bodyNoSub === true ? block.body : block.body === null ? null : applyVars(block.body);
      const { invoke } = await import("@tauri-apps/api/core");
      const response = await invoke<HttpResponseData>("http_request", {
        method: block.method,
        url,
        headers,
        body,
        // Tauri 2 命令参数约定为 camelCase：Rust 的 timeout_secs/verify_ssl 对应 timeoutSecs/verifySsl
        timeoutSecs: 30,
        verifySsl: block.verifySsl ?? true,
      });
      set({ lastResponse: response, lastResponseBlockName: block.name });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      // 纯浏览器 dev server（无 Tauri runtime）下 invoke 必然失败，给可读提示而非堆栈
      const notTauri = typeof window !== "undefined" && !("__TAURI_INTERNALS__" in window);
      set({ lastError: notTauri ? "非 Tauri 环境" : message, lastResponse: null });
    } finally {
      set({ sending: false });
    }
  },

  clearResponse: () => {
    set({ lastResponse: null, lastResponseBlockName: "", lastError: null });
  },
}));
