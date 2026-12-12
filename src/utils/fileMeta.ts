/**
 * 文件列表的元信息工具（「高级白」列表项精修）：
 * - fileTypeMeta：按扩展名给出低饱和识别色与图标类别（第一行的小图标）；
 * - shortParent：从完整路径提取倒数第二段目录名（第二行的简短父目录，
 *   省略 /Users/xxx/... 冗长前缀；完整路径仍在 Tooltip 中）。
 */

export type FileKind = "http" | "markdown" | "env" | "json" | "code" | "text";

export interface FileTypeInfo {
  kind: FileKind;
  /** 低饱和识别色（莫兰迪基调，克制点缀） */
  color: string;
}

const KIND_BY_EXT: Record<string, FileKind> = {
  http: "http",
  rest: "http",
  md: "markdown",
  markdown: "markdown",
  env: "env",
  json: "json",
};

const CODE_EXTS = new Set([
  "ts", "tsx", "js", "jsx", "py", "rs", "go", "java", "cpp", "c", "h",
  "css", "scss", "html", "xml", "sql", "sh", "yaml", "yml", "toml", "ini",
]);

/** 文件名 → 类型元信息；扩展名取最后一段且大小写不敏感 */
export function fileTypeMeta(name: string): FileTypeInfo {
  const ext = name.includes(".") ? (name.split(".").pop() ?? "").toLowerCase() : "";
  if (ext in KIND_BY_EXT) {
    const kind = KIND_BY_EXT[ext];
    return { kind, color: KIND_COLORS[kind] };
  }
  if (CODE_EXTS.has(ext)) {
    return { kind: "code", color: KIND_COLORS.code };
  }
  return { kind: "text", color: KIND_COLORS.text };
}

/** 低饱和识别色（与「高级白」强调色同族，克制不刺眼） */
const KIND_COLORS: Record<FileKind, string> = {
  http: "#6D28D9",
  markdown: "#059669",
  env: "#D97706",
  json: "#0E7490",
  code: "#2563EB",
  text: "#98A2B3",
};

/**
 * 完整路径 → 倒数第二段目录名（简短父目录）。
 * "/Users/me/notes/需求梳理.md" → "notes"；根目录文件 → ""（渲染端改显时间）。
 */
export function shortParent(filePath: string): string {
  const trimmed = filePath.replace(/[\\/]+$/, "");
  if (!trimmed) return "";
  const segments = trimmed.split(/[\\/]/);
  // segments = ["" , "Users", "me", "notes", "a.txt"]：文件名前一段就是父目录
  return segments.length >= 3 ? segments[segments.length - 2] : "";
}
