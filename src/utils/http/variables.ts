/**
 * .http 文件变量：文件级 `@name = value` 行、http-client.env.json 环境文件、
 * `{{name}}` 占位符替换（env 优先于 file，单次扫描防注入循环）。
 */
import { parseHttpFile } from "./parser";

export interface VarContext {
  /** 环境变量（http-client.env.json 中选中的环境），优先于 file */
  env: Record<string, string>;
  /** 文件级变量（@name = value 行） */
  file: Record<string, string>;
}

/** {{name}}：名字允许字母数字下划线连字符点 */
const VAR_PATTERN = /\{\{([A-Za-z0-9_.-]+)\}\}/g;

const INLINE_VAR_PATTERN = /^@([A-Za-z0-9_.-]+)\s*=\s*(.*)$/;

/**
 * 解析文件级变量行 `@name = value`。
 * 仅取第一个请求块 startLine 之前的行（按 1-based 行号判断）；
 * 其后（含请求块内部、块与块之间）的 @ 行一律忽略。
 */
export function parseInlineVars(text: string): Record<string, string> {
  const vars: Record<string, string> = {};
  const blocks = parseHttpFile(text);
  const cutoff = blocks.length > 0 ? blocks[0].startLine : Number.POSITIVE_INFINITY;
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const limit = Math.min(lines.length, cutoff - 1);
  for (let i = 0; i < limit; i++) {
    const m = INLINE_VAR_PATTERN.exec(lines[i]);
    if (m) vars[m[1]] = m[2].trim();
  }
  return vars;
}

/**
 * 解析 http-client.env.json：`{"dev": {...}, "prod": {...}}` → 环境名→变量表。
 * JSON 损坏 → {}；顶层值或变量值非字符串对象的条目忽略。
 */
export function parseEnvFile(json: string): Record<string, Record<string, string>> {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return {};
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return {};

  const result: Record<string, Record<string, string>> = {};
  for (const [envName, envValue] of Object.entries(data as Record<string, unknown>)) {
    if (typeof envValue !== "object" || envValue === null || Array.isArray(envValue)) continue;
    const vars: Record<string, string> = {};
    for (const [key, value] of Object.entries(envValue as Record<string, unknown>)) {
      if (typeof value === "string") vars[key] = value;
    }
    result[envName] = vars;
  }
  return result;
}

/** 替换 `{{name}}`（env 优先于 file）；未定义原样保留；单次扫描，替换结果不再二次替换 */
export function applyVariables(text: string, ctx: VarContext): string {
  return text.replace(VAR_PATTERN, (match: string, name: string) => {
    const value = ctx.env[name] ?? ctx.file[name];
    return value === undefined ? match : value;
  });
}

/** 列出未定义的 `{{name}}`（env / file 均无），去重保序，供 UI 提示 */
export function listUndefinedVariables(text: string, ctx: VarContext): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(VAR_PATTERN)) {
    const name = match[1];
    if (ctx.env[name] !== undefined || ctx.file[name] !== undefined) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    result.push(name);
  }
  return result;
}
