/**
 * JetBrains HTTP Client（.http）格式解析器。
 *
 * 格式规则：
 * - 行首 `###`（可尾随文字）开启一个新请求块；块内 `#` 开头行为注释（`###` 除外）
 * - 块结构：请求行 `METHOD url` → 到空行为 header 区（`Name: value`，值可含冒号）→
 *   空行后为 body 区（直到下一 `###` 或文件尾），body 保留内部换行、去首尾空行
 * - name：块的第一条注释（块前携带的注释 > ### 尾随文字 > ### 后请求行前的注释），
 *   均无则「请求 N」（N 为产出顺序，1 起）
 * - 行号全部 1-based；CRLF 兼容；无请求行的块不产出（含尾部孤立 ###）
 */
import type { HttpRequestBlock } from "./types";

/** 按 \r\n 或 \n 拆分，内容不含 \r */
function splitLines(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").split("\n");
}

function isSeparatorLine(raw: string): boolean {
  return raw.startsWith("###");
}

function isCommentLine(raw: string): boolean {
  return raw.startsWith("#") && !raw.startsWith("###");
}

/** 去掉行首连续 #（及其后空白）并 trim，得到注释文字 */
function stripHashPrefix(raw: string): string {
  return raw.replace(/^#+\s*/, "").trim();
}

type Phase = "awaiting-request" | "headers" | "body";

interface BlockDraft {
  /** ### 行号；文件开头无 ### 直接请求行时为 null */
  separatorLine: number | null;
  /** ### 后的尾随文字（作为备选 name） */
  separatorName: string;
  /** 前面区域（无请求行）携带过来的注释，归属本块的前置说明 */
  carriedComments: string[];
  /** ### 之后、请求行之前的注释（参与命名） */
  inBlockComments: string[];
  phase: Phase;
  requestLineNo: number | null;
  method: string;
  url: string;
  headers: [string, string][];
  bodyLines: string[];
  /** IDEA 语法 body 文件引用（body 区首行 `< ./file` / `< @./file`） */
  bodyFileRef: string | null;
  /** `< @file` 形式：文件内容不做变量替换 */
  bodyFileNoSub: boolean;
  /** 区域内最后一个非空行号（含被剔除的注释行） */
  lastNonBlankLine: number;
  /** 首个内容行不是合法请求行时，整个区域不再产出 */
  dead: boolean;
}

function newDraft(
  separatorLine: number | null,
  separatorName: string,
  carriedComments: string[],
): BlockDraft {
  return {
    separatorLine,
    separatorName,
    carriedComments,
    inBlockComments: [],
    phase: "awaiting-request",
    requestLineNo: null,
    method: "",
    url: "",
    headers: [],
    bodyLines: [],
    bodyFileRef: null,
    bodyFileNoSub: false,
    lastNonBlankLine: separatorLine ?? 0,
    dead: false,
  };
}

/** 由 Content-Type 推断 bodyType；显式 Content-Type 不命中关键字时按 text */
function inferBodyType(
  headers: [string, string][],
  body: string | null,
): HttpRequestBlock["bodyType"] {
  if (body === null) return "text";
  const ct = headers.find(([name]) => name.toLowerCase() === "content-type");
  if (ct) {
    const v = ct[1].toLowerCase();
    if (v.includes("json")) return "json";
    if (v.includes("x-www-form-urlencoded")) return "form";
    if (v.includes("xml")) return "xml";
    if (v.includes("graphql")) return "graphql";
    return "text";
  }
  const first = body.trim().charAt(0);
  return first === "{" || first === "[" ? "json" : "text";
}

/** 收束一个块：无请求行（或非法）不产出，其注释携带给下一块 */
function finalizeDraft(draft: BlockDraft | null, blocks: HttpRequestBlock[], carried: string[]): void {
  if (!draft) return;
  if (draft.requestLineNo === null || draft.dead) {
    carried.push(...draft.carriedComments, ...draft.inBlockComments);
    return;
  }

  let body: string | null = null;
  if (draft.phase === "body") {
    const lines = [...draft.bodyLines];
    while (lines.length > 0 && lines[0].trim() === "") lines.shift();
    while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();
    if (lines.length > 0) body = lines.join("\n");
  }

  // name 候选按出现位置排序：块前携带注释 < ### 尾随文字 < ### 后请求行前的注释
  const nameCandidates = [
    ...draft.carriedComments.map(stripHashPrefix),
    draft.separatorName,
    ...draft.inBlockComments.map(stripHashPrefix),
  ].filter((s) => s !== "");
  const name = nameCandidates.length > 0 ? nameCandidates[0] : `请求 ${blocks.length + 1}`;

  blocks.push({
    name,
    method: draft.method,
    url: draft.url,
    headers: draft.headers,
    body,
    // bodyFileRef 时 body 为 null，但类型仍按显式 Content-Type 推断
    bodyType: inferBodyType(draft.headers, draft.bodyFileRef ? "" : body),
    ...(draft.bodyFileRef ? { bodyFileRef: draft.bodyFileRef, bodyFileNoSub: draft.bodyFileNoSub } : {}),
    startLine: draft.separatorLine ?? draft.requestLineNo,
    requestLine: draft.requestLineNo,
    endLine: Math.max(draft.lastNonBlankLine, draft.requestLineNo),
  });
}

export function parseHttpFile(text: string): HttpRequestBlock[] {
  const lines = splitLines(text);
  const blocks: HttpRequestBlock[] = [];
  /** 尚未归属任何块的注释（无请求行区域里的），归属下一个块 */
  let carried: string[] = [];
  let current: BlockDraft | null = null;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i];

    if (isSeparatorLine(raw)) {
      finalizeDraft(current, blocks, carried);
      const pending = carried;
      carried = [];
      current = newDraft(lineNo, raw.slice(3).trim(), pending);
      continue;
    }

    if (isCommentLine(raw)) {
      if (current === null) {
        carried.push(raw);
      } else if (current.phase === "awaiting-request") {
        current.inBlockComments.push(raw);
        current.lastNonBlankLine = lineNo;
      } else {
        // 请求行之后的注释：从 header/body 区剔除，但计入块范围（非空行）
        current.lastNonBlankLine = lineNo;
      }
      continue;
    }

    if (raw.trim() === "") {
      if (current !== null) {
        if (current.phase === "headers") {
          current.phase = "body";
        } else if (current.phase === "body") {
          current.bodyLines.push("");
        }
      }
      continue;
    }

    // 非空非注释内容行
    if (current === null) {
      current = newDraft(null, "", carried);
      carried = [];
    }
    if (current.dead) continue;
    current.lastNonBlankLine = lineNo;

    if (current.phase === "awaiting-request") {
      if (raw.startsWith("@")) {
        // 文件级变量行 @name = value：不作为请求行候选，跳过
        continue;
      }
      const tokens = raw.trim().split(/\s+/);
      const method = tokens[0] ?? "";
      const url = tokens[1] ?? "";
      if (/^[A-Za-z]+$/.test(method) && url !== "") {
        current.phase = "headers";
        current.requestLineNo = lineNo;
        current.method = method.toUpperCase();
        current.url = url;
      } else {
        current.dead = true;
      }
    } else if (current.phase === "headers") {
      const idx = raw.indexOf(":");
      if (idx > 0) {
        const headerName = raw.slice(0, idx).trim();
        const headerValue = raw.slice(idx + 1).trim();
        if (headerName !== "") current.headers.push([headerName, headerValue]);
      }
    } else if (current.bodyLines.length === 0 && /^<\s+/.test(raw.trim())) {
      // IDEA 语法：`< ./file`（对文件内容做变量替换）或 `< @./file`（不替换）
      const refSpec = raw.trim().slice(1).trim();
      current.bodyFileRef = refSpec.replace(/^@\s*/, "");
      current.bodyFileNoSub = /^@/.test(refSpec.trim());
      current.lastNonBlankLine = lineNo;
    } else {
      current.bodyLines.push(raw);
    }
  }

  finalizeDraft(current, blocks, carried);
  return blocks;
}

/** 返回覆盖该行（startLine ≤ line ≤ endLine）的块，否则 null */
export function blockAtLine(blocks: HttpRequestBlock[], line: number): HttpRequestBlock | null {
  return blocks.find((b) => line >= b.startLine && line <= b.endLine) ?? null;
}
