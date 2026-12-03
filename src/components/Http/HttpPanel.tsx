import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  Pencil,
  Trash2,
} from "lucide-react";
import { useSettingsStore } from "@/store/settingsStore";
import { useHttpStore } from "@/store/httpStore";
import { useTauri } from "@/hooks/useTauri";
import { openPathAsTab } from "@/utils/openFile";

/** 新建 .http 文件的模板内容 */
const NEW_HTTP_TEMPLATE = `### 示例请求 - 获取用户列表
# 说明：把 {{baseUrl}} 换成你的服务地址，或在 http-client.env.json 配置环境
GET {{baseUrl}}/api/users?page=1
Accept: application/json

###
`;

/** list_directory 返回的目录条目（镜像 Rust DirEntry DTO，前端本地类型） */
interface HttpDirEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
  modified: string;
  extension: string;
}

/** 请求文件扩展名（大小写不敏感） */
const REQUEST_EXTS = new Set(["http", "rest"]);

function isRequestFile(entry: HttpDirEntry): boolean {
  return !entry.is_dir && REQUEST_EXTS.has(entry.extension.toLowerCase());
}

/** 环境文件（http-client.env.json 等 *.env.json），发现后读入环境缓存 */
function isEnvFile(entry: HttpDirEntry): boolean {
  return !entry.is_dir && entry.name.toLowerCase().endsWith(".env.json");
}

/** 目录 + 请求文件名拼接（HTTP 工作区是本地 POSIX 目录） */
function joinPath(dir: string, name: string): string {
  return dir.endsWith("/") ? `${dir}${name}` : `${dir}/${name}`;
}

/** 路径的父目录（去掉最后一段） */
function parentOf(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx > 0 ? path.slice(0, idx) : path;
}

/** 在已有条目名中生成不重名的名字：base.ext / base-2.ext / base-3.ext ... */
function uniqueName(existing: Set<string>, base: string, ext: string): string {
  let name = `${base}${ext}`;
  let n = 2;
  while (existing.has(name.toLowerCase())) {
    name = `${base}-${n}${ext}`;
    n += 1;
  }
  return name;
}

/** 文件树里可见的条目：文件夹 + .http/.rest 请求文件（env 文件不进树，走环境下拉） */
function isVisibleEntry(entry: HttpDirEntry): boolean {
  return entry.is_dir || isRequestFile(entry);
}

/**
 * HTTP 工具侧栏面板：工作区目录选择、请求文件树（懒加载展开）、
 * 环境选择（env 文件自动发现）与文件/文件夹的增删。
 * 请求块的解析与发送在编辑器集成层（store 提供 httpStore.send）。
 */
export default function HttpPanel() {
  const httpRootDir = useSettingsStore((s) => s.httpRootDir);
  const updateSetting = useSettingsStore((s) => s.updateSetting);
  const envsByDir = useHttpStore((s) => s.envsByDir);
  const activeEnvDir = useHttpStore((s) => s.activeEnvDir);
  const activeEnvName = useHttpStore((s) => s.activeEnvName);
  const activateEnv = useHttpStore((s) => s.activateEnv);
  const hydrate = useHttpStore((s) => s.hydrate);
  const { detectEncoding, readFile } = useTauri();

  const [rootEntries, setRootEntries] = useState<HttpDirEntry[] | null>(null);
  /** 懒加载的子目录条目缓存，键=目录路径 */
  const [childEntries, setChildEntries] = useState<Record<string, HttpDirEntry[]>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [hoveredPath, setHoveredPath] = useState<string | null>(null);
  /** 行内重命名：正在改名的条目路径；值走非受控 input（ref 读值），避免每键
      重渲染打断中文输入法组合（候选窗漂移/丢字） */
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  /** 已读入环境缓存的 env 文件路径，防重复读盘 */
  const loadedEnvPathsRef = useRef<Set<string>>(new Set());
  /** 首次发现环境时自动选中第一个环境的一次性标记（用户手动切换后不再干预） */
  const autoPickedRef = useRef(false);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const discoverEnvFiles = useCallback(
    (entries: HttpDirEntry[], dir: string) => {
      for (const entry of entries) {
        if (!isEnvFile(entry) || loadedEnvPathsRef.current.has(entry.path)) continue;
        loadedEnvPathsRef.current.add(entry.path);
        readFile(entry.path, "UTF-8")
          .then((r) => {
            if (typeof r?.content === "string") {
              useHttpStore.getState().loadEnvFile(dir, r.content);
            }
          })
          .catch((err) => {
            console.error("读取环境文件失败:", entry.path, err);
            loadedEnvPathsRef.current.delete(entry.path); // 失败允许重试
          });
      }
    },
    [readFile]
  );

  /** 列目录（过滤出可见条目）并写入对应层级 state；返回可见条目供调用方续用 */
  const loadDir = useCallback(
    async (dir: string, isRoot: boolean): Promise<HttpDirEntry[]> => {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const entries = await invoke<HttpDirEntry[]>("list_directory", { path: dir });
        const safe = Array.isArray(entries) ? entries : [];
        const visible = safe.filter(isVisibleEntry);
        if (isRoot) {
          setRootEntries(visible);
        } else {
          setChildEntries((m) => ({ ...m, [dir]: visible }));
        }
        // 每个文件夹发现自己直属的 env 文件，作用域=该文件夹（文件夹内部顶部环境条）
        discoverEnvFiles(safe, dir);
        return visible;
      } catch (err) {
        console.error("读取目录失败:", dir, err);
        if (isRoot) setRootEntries([]);
        return [];
      }
    },
    [discoverEnvFiles]
  );

  useEffect(() => {
    if (!httpRootDir) {
      setRootEntries(null);
      setChildEntries({});
      setExpanded({});
      return;
    }
    loadedEnvPathsRef.current.clear();
    autoPickedRef.current = false; // 换工作区后允许再次自动选中
    loadDir(httpRootDir, true);
  }, [httpRootDir, loadDir]);

  // 根目录环境自动选中：首次发现且尚未激活任何环境时，自动启用第一个
  const rootEnvNames = Object.keys(envsByDir[httpRootDir ?? ""] ?? {});
  useEffect(() => {
    if (!autoPickedRef.current && rootEnvNames.length > 0 && !activeEnvDir) {
      autoPickedRef.current = true;
      activateEnv(httpRootDir as string, rootEnvNames[0]);
    }
  }, [rootEnvNames, activeEnvDir, activateEnv, httpRootDir]);

  /** 刷新包含 path 的目录（根目录或某个已展开的子目录） */
  const refreshDirOf = useCallback(
    (dir: string) => {
      if (!httpRootDir) return;
      if (dir === httpRootDir) {
        loadDir(dir, true);
      } else {
        loadDir(dir, false);
      }
    },
    [httpRootDir, loadDir]
  );

  const chooseRoot = async () => {
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const picked = await open({ directory: true });
      if (typeof picked === "string" && picked) {
        updateSetting("httpRootDir", picked);
      }
    } catch (err) {
      console.error("选择目录失败:", err);
    }
  };

  const toggleDir = (entry: HttpDirEntry) => {
    const willOpen = !expanded[entry.path];
    setExpanded((m) => ({ ...m, [entry.path]: willOpen }));
    // 懒加载：首次展开才拉子目录；收起后再展开不重复拉（增删操作会主动刷新）
    if (willOpen && !childEntries[entry.path]) {
      loadDir(entry.path, false);
    }
  };

  const openRequestFile = async (entry: HttpDirEntry) => {
    try {
      await openPathAsTab(entry.path, { detectEncoding, readFile });
    } catch (err) {
      console.error("打开文件失败:", entry.path, err);
    }
  };

  const createHttpFile = async (dir: string) => {
    try {
      const siblings =
        childEntries[dir] ?? (dir === httpRootDir ? rootEntries : null) ?? (await loadDir(dir, false));
      const names = new Set(siblings.map((e) => e.name.toLowerCase()));
      const name = uniqueName(names, "新建请求", ".http");
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("write_file", { path: joinPath(dir, name), content: NEW_HTTP_TEMPLATE, encoding: "UTF-8" });
      refreshDirOf(dir);
    } catch (err) {
      console.error("新建 .http 文件失败:", err);
    }
  };

  const createSubFolder = async (dir: string) => {
    try {
      const siblings =
        childEntries[dir] ?? (dir === httpRootDir ? rootEntries : null) ?? (await loadDir(dir, false));
      const names = new Set(siblings.map((e) => e.name.toLowerCase()));
      const name = uniqueName(names, "新建文件夹", "");
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("ensure_dir", { path: joinPath(dir, name) });
      refreshDirOf(dir);
    } catch (err) {
      console.error("新建文件夹失败:", err);
    }
  };

  const removeEntry = async (entry: HttpDirEntry) => {
    const kind = entry.is_dir ? "文件夹" : "文件";
    const extra = entry.is_dir ? "（将递归删除其中全部内容）" : "";
    if (!window.confirm(`确定删除${kind}「${entry.name}」？${extra}`)) return;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("delete_file", { path: entry.path });
      refreshDirOf(parentOf(entry.path));
    } catch (err) {
      console.error("删除失败:", entry.path, err);
    }
  };

  const startRename = (entry: HttpDirEntry, e: React.MouseEvent) => {
    e.stopPropagation();
    setHoveredPath(null);
    setRenamingPath(entry.path);
  };

  const cancelRename = () => {
    setRenamingPath(null);
  };

  /** 确认重命名：名字非空、不含路径分隔符、与旧名不同才调用 rename_file；非法时保持编辑态便于改正 */
  const confirmRename = async (entry: HttpDirEntry) => {
    const newName = (renameInputRef.current?.value ?? "").trim();
    if (!newName || newName === entry.name || newName.includes("/") || newName.includes("\\")) {
      return;
    }
    const parent = parentOf(entry.path);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("rename_file", { oldPath: entry.path, newPath: joinPath(parent, newName) });
      cancelRename();
      refreshDirOf(parent);
    } catch (err) {
      console.error("重命名失败:", entry.path, err);
      // 失败保持编辑态便于改正（如同名冲突）
    }
  };

  const onRenameKeyDown = (entry: HttpDirEntry, e: React.KeyboardEvent<HTMLInputElement>) => {
    // 中文输入法组合期间（拼音候选）Enter 是选字，不确认
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      void confirmRename(entry);
    } else if (e.key === "Escape") {
      cancelRename();
    }
  };

  const iconBtn = (title: string, onClick: (e: React.MouseEvent) => void) => ({
    title,
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      onClick(e);
    },
    style: {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: 3,
      borderRadius: 5,
      border: "none",
      background: "transparent",
      color: "var(--text-secondary)",
      cursor: "pointer",
    } as React.CSSProperties,
  });

  const renderEntry = (entry: HttpDirEntry, depth: number): React.ReactNode => {
    const isOpen = !!expanded[entry.path];
    const children = childEntries[entry.path];
    const hovered = hoveredPath === entry.path;
    return (
      <div key={entry.path}>
        <div
          data-path={entry.path}
          onClick={() => (entry.is_dir ? toggleDir(entry) : openRequestFile(entry))}
          onMouseEnter={() => setHoveredPath(entry.path)}
          onMouseLeave={() => setHoveredPath((p) => (p === entry.path ? null : p))}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            paddingLeft: 8 + depth * 14,
            paddingRight: 6,
            height: 28,
            borderRadius: 6,
            cursor: "pointer",
            color: "var(--text-primary)",
            fontSize: 13,
            background: hovered ? "var(--bg-hover)" : "transparent",
          }}
        >
          {entry.is_dir ? (
            isOpen ? (
              <ChevronDown size={13} strokeWidth={1.8} style={{ flexShrink: 0, color: "var(--text-secondary)" }} />
            ) : (
              <ChevronRight size={13} strokeWidth={1.8} style={{ flexShrink: 0, color: "var(--text-secondary)" }} />
            )
          ) : (
            <FileText size={13} strokeWidth={1.8} style={{ flexShrink: 0, color: "var(--text-secondary)" }} />
          )}
          {renamingPath === entry.path ? (
            <input
              aria-label="重命名"
              autoFocus
              ref={renameInputRef}
              defaultValue={entry.name}
              onBlur={() => void confirmRename(entry)}
              onKeyDown={(e) => onRenameKeyDown(entry, e)}
              onClick={(e) => e.stopPropagation()}
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: 13,
                padding: "2px 6px",
                borderRadius: 5,
                border: "1px solid var(--accent)",
                background: "var(--bg-primary)",
                color: "var(--text-primary)",
                outline: "none",
              }}
            />
          ) : (
            <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {entry.name}
            </span>
          )}
          <span
            style={{
              display: "flex",
              alignItems: "center",
              gap: 2,
              opacity: hovered ? 1 : 0,
              transition: "opacity 120ms",
            }}
          >
            {entry.is_dir && renamingPath !== entry.path && (
              <>
                <button {...iconBtn("新建 .http", () => createHttpFile(entry.path))}>
                  <FilePlus size={13} strokeWidth={1.8} />
                </button>
                <button {...iconBtn("新建子文件夹", () => createSubFolder(entry.path))}>
                  <FolderPlus size={13} strokeWidth={1.8} />
                </button>
              </>
            )}
            {renamingPath !== entry.path && (
              <button {...iconBtn("重命名", (e) => startRename(entry, e))}>
                <Pencil size={13} strokeWidth={1.8} />
              </button>
            )}
            <button {...iconBtn("删除", () => removeEntry(entry))}>
              <Trash2 size={13} strokeWidth={1.8} />
            </button>
          </span>
        </div>
        {entry.is_dir && isOpen && (
          <>
            {envsByDir[entry.path] && Object.keys(envsByDir[entry.path]).length > 0 && (
              <div style={{ paddingLeft: 8 + (depth + 1) * 14, paddingTop: 2, paddingBottom: 2 }}>
                <EnvChips
                  dir={entry.path}
                  envsByDir={envsByDir}
                  activeEnvDir={activeEnvDir}
                  activeEnvName={activeEnvName}
                  onPick={activateEnv}
                />
              </div>
            )}
            {children?.map((c) => renderEntry(c, depth + 1))}
          </>
        )}
      </div>
    );
  };

  const rootName = httpRootDir ? httpRootDir.split(/[\\/]/).filter(Boolean).pop() || httpRootDir : "";

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {/* 标题行：面板名 + 新建根级文件夹 */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 12px",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: "var(--text-secondary)",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
          }}
        >
          HTTP 请求
        </span>
        {httpRootDir && (
          <button
            title="新建根级文件夹"
            onClick={() => createSubFolder(httpRootDir)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 3,
              borderRadius: 5,
              border: "none",
              background: "transparent",
              color: "var(--text-secondary)",
              cursor: "pointer",
            }}
          >
            <FolderPlus size={14} strokeWidth={1.8} />
          </button>
        )}
      </div>

      {/* 工作区根目录 */}
      <div style={{ padding: "8px 12px", borderBottom: "1px solid var(--border)" }}>
        {httpRootDir ? (
          <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
            <Folder size={14} strokeWidth={1.8} style={{ flexShrink: 0, color: "var(--accent)" }} />
            <span
              title={httpRootDir}
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: 12,
                color: "var(--text-primary)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {rootName}
            </span>
            <button
              onClick={chooseRoot}
              style={{
                flexShrink: 0,
                padding: "2px 8px",
                fontSize: 11,
                borderRadius: 6,
                border: "1px solid var(--border)",
                background: "transparent",
                color: "var(--text-secondary)",
                cursor: "pointer",
              }}
            >
              更改
            </button>
          </div>
        ) : (
          <button
            onClick={chooseRoot}
            style={{
              width: "100%",
              padding: "8px 10px",
              fontSize: 12,
              borderRadius: 8,
              border: "1px dashed var(--border)",
              background: "transparent",
              color: "var(--text-secondary)",
              cursor: "pointer",
            }}
          >
            选择 HTTP 工作区目录
          </button>
        )}
      </div>

      {/* 根目录环境条（当前工作区直属 env 文件的环境） */}
      {httpRootDir && (
        <div style={{ padding: "6px 12px", borderBottom: "1px solid var(--border)" }}>
          <EnvChips dir={httpRootDir} envsByDir={envsByDir} activeEnvDir={activeEnvDir} activeEnvName={activeEnvName} onPick={activateEnv} />
        </div>
      )}

      {/* 文件树 */}
      <div style={{ flex: 1, overflowY: "auto", padding: 6 }}>
        {!httpRootDir ? (
          <div style={{ padding: "16px 8px", fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.6 }}>
            选择一个工作区目录后，这里的 .http / .rest 请求文件即可管理；
            目录中的 *.env.json 会自动读入环境。
          </div>
        ) : rootEntries === null ? (
          <div style={{ padding: "16px 8px", fontSize: 12, color: "var(--text-secondary)" }}>加载中…</div>
        ) : rootEntries.length === 0 ? (
          <div style={{ padding: "16px 8px", fontSize: 12, color: "var(--text-secondary)" }}>
            目录里还没有 .http / .rest 请求文件
          </div>
        ) : (
          rootEntries.map((entry) => renderEntry(entry, 0))
        )}
      </div>
    </div>
  );
}

/** 目录环境条：该文件夹 env 文件里的环境名 chips，点选生效（当前生效高亮） */
function EnvChips(props: {
  dir: string;
  envsByDir: Record<string, Record<string, Record<string, string>>>;
  activeEnvDir: string;
  activeEnvName: string;
  onPick: (dir: string, name: string) => void;
}) {
  const names = Object.keys(props.envsByDir[props.dir] ?? {});
  if (names.length === 0) return null;
  const isActive = (name: string) =>
    props.activeEnvDir === props.dir && props.activeEnvName === name;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
      <span
        style={{ fontSize: 10, color: "var(--text-tertiary)", flexShrink: 0 }}
        title="该文件夹 env 文件里的环境；点选后发送请求时 {{变量}} 用它的值替换"
      >
        环境
      </span>
      {names.map((name) => (
        <button
          key={name}
          onClick={(e) => {
            e.stopPropagation();
            props.onPick(props.dir, name);
          }}
          title={`启用环境 ${name}（${props.dir.split(/[\\/]/).pop()}）`}
          style={{
            padding: "1px 8px",
            fontSize: 11,
            borderRadius: 8,
            cursor: "pointer",
            border: isActive(name) ? "1px solid var(--accent)" : "1px solid var(--border)",
            background: isActive(name) ? "var(--accent-soft)" : "transparent",
            color: isActive(name) ? "var(--accent)" : "var(--text-secondary)",
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
