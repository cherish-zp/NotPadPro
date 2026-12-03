// .http/.rest 文件的 CodeMirror 6 StreamLanguage 语法高亮。
// 四态状态机：comment（分隔/注释）→ request（请求行）→ headers（请求头）→ body（请求体）。
// 颜色统一走 tags（keyword / variableName / special(variableName) / propertyName /
// string / number / atom / comment / meta），由 CodeEditor.tsx 的 novaHighlight 映射到 --hl-* 变量。
import { StreamLanguage } from "@codemirror/language";
import type { StringStream } from "@codemirror/streamparser";

const HTTP_METHODS = new Set([
  "GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS", "TRACE", "CONNECT",
]);

interface HttpState {
  mode: "comment" | "request" | "headers" | "body";
  // 请求行内是否已经消费完 METHOD（METHOD 之后的内容按 URL / 尾巴处理）
  urlSeen: boolean;
  // header 行内的消费阶段（用于区分名称 / 冒号 / 值，避免把 URL 里的 : 误判成 header 冒号）
  headerPhase: "name" | "colon" | "value";
  // body 首行决定 json / text（form 等纯文本整体默认色）
  bodyKind: "json" | "text" | null;
}

function startHttpState(): HttpState {
  return { mode: "comment", urlSeen: false, headerPhase: "name", bodyKind: null };
}

function finishRequestLine(state: HttpState) {
  state.mode = "headers";
  state.urlSeen = false;
  state.headerPhase = "name";
}

/** 从当前位置消费一个 `{{var}}`（含闭合 }}；未闭合则吃到行尾），消费到返回 true */
function eatTemplateVar(stream: StringStream): boolean {
  if (!stream.match("{{")) return false;
  const rest = stream.string.slice(stream.pos);
  const end = rest.indexOf("}}");
  if (end >= 0) stream.pos += end + 2;
  else stream.skipToEnd();
  return true;
}

/** 查找下一个 {{ 的相对位置；返回 -1 表示没有 */
function nextTemplatePos(rest: string): number {
  return rest.indexOf("{{");
}

// ---- 分隔/注释态：### → meta（分隔符强调），其余 # 注释 → comment ----
function tokenComment(stream: StringStream): string {
  if (stream.peek() === "#") {
    let hashes = 0;
    while (stream.peek() === "#") {
      stream.next();
      hashes++;
    }
    if (hashes >= 3) return "meta";
    stream.skipToEnd();
    return "comment";
  }
  stream.skipToEnd();
  return "comment";
}

// ---- 请求行态：METHOD → keyword，URL → variableName，{{var}} → special(variableName) ----
function tokenRequest(stream: StringStream, state: HttpState): string {
  const rest = stream.string.slice(stream.pos);
  if (!state.urlSeen) {
    const m = rest.match(/^[A-Za-z]+/);
    if (m && HTTP_METHODS.has(m[0].toUpperCase()) && /[\s]/.test(rest.charAt(m[0].length))) {
      stream.pos += m[0].length;
      state.urlSeen = true;
      if (stream.eol()) finishRequestLine(state);
      return "keyword";
    }
    // 行首不是「方法 + 空白」，整行按 URL 处理
    state.urlSeen = true;
  }
  if (eatTemplateVar(stream)) {
    if (stream.eol()) finishRequestLine(state);
    // 注意：StreamLanguage 的 tag 名用点分形式，variableName.special === tags.special(tags.variableName)
    return "variableName.special";
  }
  const varPos = nextTemplatePos(rest);
  if (varPos > 0) {
    stream.pos += varPos;
    return "variableName";
  }
  // URL 段吃到空白处为止，其后（如 HTTP/1.1 版本尾巴）走 headers 态的默认色
  const spacePos = rest.search(/[\s]/);
  if (spacePos > 0) {
    stream.pos += spacePos;
    finishRequestLine(state);
    return "variableName";
  }
  stream.skipToEnd();
  finishRequestLine(state);
  return "variableName";
}

// ---- header 态：Name → propertyName，冒号默认色，值 → string，{{var}} → special ----
function tokenHeaders(stream: StringStream, state: HttpState): string | null {
  if (state.headerPhase === "name") {
    const rest = stream.string.slice(stream.pos);
    const name = rest.match(/^[^\s:]+/);
    if (name && /^\s*:/.test(rest.slice(name[0].length))) {
      stream.pos += name[0].length;
      state.headerPhase = "colon";
      return "propertyName";
    }
    // 非法行（无冒号）：保持默认色
    stream.skipToEnd();
    return null;
  }
  if (state.headerPhase === "colon") {
    if (stream.peek() === ":") {
      stream.next();
      state.headerPhase = "value";
    } else {
      stream.skipToEnd();
    }
    return null;
  }
  // value：先让路给 {{var}}
  const rest = stream.string.slice(stream.pos);
  const varPos = nextTemplatePos(rest);
  if (varPos > 0) {
    // 值文本段修剪掉紧邻 {{ 的尾随空格，保持「值」片段干净
    const trimmedLen = rest.slice(0, varPos).replace(/\s+$/, "").length;
    stream.pos += trimmedLen;
    return "string";
  }
  if (eatTemplateVar(stream)) return "variableName.special";
  stream.skipToEnd();
  return "string";
}

// ---- body 态：轻量 JSON；text（首行非 {/[）整体默认色 ----
function tokenBody(stream: StringStream, state: HttpState): string | null {
  if (state.bodyKind === "text") {
    stream.skipToEnd();
    return null;
  }
  if (stream.peek() === '"') {
    // 找到闭引号（跳过 \" 转义）
    let i = stream.pos + 1;
    while (i < stream.string.length) {
      const ch = stream.string.charAt(i);
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === '"') break;
      i++;
    }
    const end = Math.min(i + 1, stream.string.length);
    const after = stream.string.slice(end);
    const isKey = /^\s*:/.test(after);
    stream.pos = end;
    return isKey ? "propertyName" : "string";
  }
  const num = stream.match(/^-?\d+(\.\d+)?([eE][+-]?\d+)?/);
  if (num) return "number";
  if (stream.match(/^(true|false|null)/)) return "atom";
  stream.next();
  return null;
}

export const httpLanguage = StreamLanguage.define<HttpState>({
  startState: startHttpState,
  copyState(state: HttpState): HttpState {
    return {
      mode: state.mode,
      urlSeen: state.urlSeen,
      headerPhase: state.headerPhase,
      bodyKind: state.bodyKind,
    };
  },
  blankLine(state: HttpState) {
    // 请求行 / header 区后的空行进入 body
    if (state.mode === "request" || state.mode === "headers") {
      state.mode = "body";
      state.urlSeen = false;
    }
  },
  token(stream, state) {
    if (stream.sol()) {
      const trimmed = stream.string.trim();
      if (state.mode === "headers") state.headerPhase = "name";
      if (trimmed.startsWith("#")) {
        // 任何态下行首 # 都回到分隔/注释态
        state.mode = "comment";
      } else if (state.mode === "comment" && trimmed) {
        // 注释块后只有「METHOD + 空白」的行才开新请求；其余内容保持默认色
        const method = trimmed.match(/^[A-Za-z]+/);
        if (method && HTTP_METHODS.has(method[0].toUpperCase()) && /\s/.test(trimmed.charAt(method[0].length))) {
          state.mode = "request";
          state.urlSeen = false;
          state.bodyKind = null;
        } else {
          stream.skipToEnd();
          return null;
        }
      }
      if (state.mode === "body" && trimmed && state.bodyKind === null) {
        state.bodyKind =
          trimmed.startsWith("{") || trimmed.startsWith("[") ? "json" : "text";
      }
    }
    if (stream.eatSpace()) return null;
    switch (state.mode) {
      case "comment":
        return tokenComment(stream);
      case "request":
        return tokenRequest(stream, state);
      case "headers":
        return tokenHeaders(stream, state);
      case "body":
        return tokenBody(stream, state);
    }
  },
});
