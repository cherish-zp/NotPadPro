import type { HttpSendBlock } from "@/store/httpStore";

/**
 * 生成可复制即用的 cURL 命令（单行）。
 * shell 单引号规则：串内单引号写成 '\''（闭合 + 转义引号 + 重开）。
 * 请求体含换行时原样进入 --data 的单引号串（cURL 支持）。
 */
function shellSingleQuoted(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function toCurl(block: HttpSendBlock): string {
  const parts: string[] = ["curl"];
  // GET 省略 -X（cURL 默认 GET）；其余 method 显式携带
  if (block.method.toUpperCase() !== "GET") {
    parts.push("-X", block.method.toUpperCase());
  }
  parts.push(block.url);
  for (const [name, value] of block.headers) {
    parts.push("-H", shellSingleQuoted(`${name}: ${value}`));
  }
  if (block.body !== null && block.body !== "") {
    parts.push("--data", shellSingleQuoted(block.body));
  }
  return parts.join(" ");
}
