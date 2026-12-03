import type { EditorView } from "@codemirror/view";
import { parseHttpFile, blockAtLine } from "./parser";
import { applyVariables, parseInlineVars, type VarContext } from "./variables";
import { useHttpStore } from "@/store/httpStore";
import { useTabStore } from "@/store/tabStore";

/**
 * 发送编辑器里光标所在（或指定行所在）的 HTTP 请求块（⌘⏎ / gutter ▶ 共用）。
 * 返回 false 表示当前文件没有可发送的请求块（keymap 放行给其它处理）。
 *
 * IDEA 语法：body 区 `< ./file`——文件内容作 body 并做变量替换；
 * `< @./file`——作 body 但不替换变量。路径相对当前 .http 文件所在目录。
 */
function baseDirOf(): string {
  const tabState = useTabStore.getState();
  const activeTab = tabState.tabs.find((t) => t.id === tabState.activeTabId);
  return activeTab?.filePath
    ? activeTab.filePath.split(/[\\/]/).slice(0, -1).join("/")
    : "";
}

export function sendFromEditor(view: EditorView, atLine?: number): boolean {
  const text = view.state.doc.toString();
  const blocks = parseHttpFile(text);
  if (blocks.length === 0) return false;
  const anchorLine = atLine ?? view.state.doc.lineAt(view.state.selection.main.head).number;
  const block = blockAtLine(blocks, anchorLine);
  if (!block) return false;

  const store = useHttpStore.getState();
  const ctx: VarContext = { env: store.getActiveVars(), file: parseInlineVars(text) };
  const apply = (t: string) => applyVariables(t, ctx);

  // IDEA body 文件引用：相对当前 .http 文件目录读文件内容作 body（异步链，立即返回 true）
  const fileDir = baseDirOf();
  if (block.bodyFileRef) {
    const noSub = block.bodyFileNoSub === true;
    void (async () => {
      // 发送前确保环境变量可用（重启后自动补载），SSL 配置也随之就绪
      await store.ensureVarsAvailable(fileDir);
      const verifySsl = !useHttpStore.getState().getActiveEnvOptions().noVerify;
      let body: string | null = null;
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const refPath = block.bodyFileRef!.replace(/^\.\//, "");
        const absPath = fileDir ? `${fileDir}/${refPath}` : refPath;
        const result = await invoke<{ content: string }>("read_file", {
          path: absPath,
          encoding: "UTF-8",
        });
        body = result.content;
      } catch (err) {
        console.error("读取 body 引用文件失败:", block.bodyFileRef, err);
        useHttpStore.setState({
          lastError: `读取 body 引用文件失败: ${block.bodyFileRef}`,
          lastResponse: null,
        });
        return;
      }
      void store.send(
        {
          name: block.name,
          method: block.method,
          url: block.url,
          headers: block.headers,
          body,
          bodyNoSub: noSub, // `< @file`：文件内容不替换变量
          verifySsl,
        },
        apply
      );
    })();
    return true;
  }

  // 发送前确保环境变量可用：重启后 envsByDir 缓存为空、或 HTTP 面板从未打开过时，
  // 自动从磁盘补载（优先已选环境，其次当前 .http 文件所在目录的环境）
  void (async () => {
    await store.ensureVarsAvailable(fileDir);
    // 补载后重新取环境与 SSL 配置（env/选项可能刚从磁盘填上）
    const fresh = useHttpStore.getState();
    const freshCtx: VarContext = {
      env: fresh.getActiveVars(),
      file: parseInlineVars(text),
    };
    const verifySsl = !fresh.getActiveEnvOptions().noVerify;
    await fresh.send(
      {
        name: block.name,
        method: block.method,
        url: block.url,
        headers: block.headers,
        body: block.body,
        verifySsl,
      },
      (t) => applyVariables(t, freshCtx)
    );
  })();
  return true;
}
