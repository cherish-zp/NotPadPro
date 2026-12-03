/**
 * HTTP 工具共享类型（解析器 / store / UI / Rust DTO 镜像共用）。
 */

/** .http 文件中的一个请求块（### 分隔） */
export interface HttpRequestBlock {
  /** 请求名：### 后首行（去 ### 前缀 trim）；为空则用「请求 N」 */
  name: string;
  /** HTTP 方法（大写，如 GET/POST） */
  method: string;
  /** 原始 URL（保留 {{变量}}，不做替换） */
  url: string;
  /** 请求头 [名称, 值]，保持文件顺序 */
  headers: [string, string][];
  /** 请求体原文（trim 过的首尾空行）；无体为 null */
  body: string | null;
  /** IDEA 语法 body 文件引用：`< ./file.json`（发送时读文件作 body）或 `< @./file.json`（引用不替换变量） */
  bodyFileRef?: string;
  /** `< @file` 形式：文件内容不做变量替换 */
  bodyFileNoSub?: boolean;
  /** 由 Content-Type 推断的体类型 */
  bodyType: "json" | "form" | "xml" | "text" | "graphql" | "unknown";
  /** 块起始行（1-based，### 分隔行或首个请求行） */
  startLine: number;
  /** METHOD 请求行（1-based） */
  requestLine: number;
  /** 块结束行（1-based，含 body 最后一行） */
  endLine: number;
}

/** 环境文件（http-client.env.json）中的一个环境 */
export interface HttpEnvironment {
  name: string;
  variables: Record<string, string>;
}

/** Rust http_request 命令的响应 DTO（镜像） */
export interface HttpResponseData {
  status: number;
  statusText: string;
  headers: [string, string][];
  /** 响应体文本（二进制按 utf-8 lossy） */
  body: string;
  /** 重定向后的最终 URL */
  finalUrl: string;
  /** 耗时毫秒 */
  elapsedMs: number;
  /** 响应体字节数 */
  sizeBytes: number;
}
