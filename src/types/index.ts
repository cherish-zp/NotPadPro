export interface Tab {
  id: string;
  name: string;
  /** file=便签/普通文件（进便签列表）；http=.http 请求文件（独立于便签列表） */
  kind?: "file" | "http";
  filePath?: string;
  content: string;
  language: string;
  encoding: string;
  lineEnding: "LF" | "CRLF";
  indentSize: number;
  indentType: "spaces" | "tab";
  dirty: boolean;
  /** 内容超过持久化上限（1MB）：localStorage 里省略正文，仅保留元数据；filePath 存在时重开自动从磁盘回读 */
  contentOmitted?: boolean;
  color?: string;
  /** 置顶：钉在列表置顶区（数组前段），pinnedAt 用于区内排序（最近置顶在最上） */
  pinned?: boolean;
  pinnedAt?: number;
  createdAt: number;
}

export type TabColor =
  | "#f38ba8"
  | "#fab387"
  | "#f9e2af"
  | "#a6e3a1"
  | "#89dceb"
  | "#89b4fa"
  | "#cba6f7"
  | "#f5c2e7";

export const TAB_COLORS: TabColor[] = [
  "#f38ba8",
  "#fab387",
  "#f9e2af",
  "#a6e3a1",
  "#89dceb",
  "#89b4fa",
  "#cba6f7",
  "#f5c2e7",
];

export interface FileTreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children?: FileTreeNode[];
  expanded?: boolean;
  gitStatus?: string;
}

export interface SearchMatch {
  line: number;
  col: number;
  text: string;
  length: number;
}

export interface FileSearchResult {
  filePath: string;
  fileName: string;
  matches: SearchMatch[];
}

export interface EncodingInfo {
  name: string;
  label: string;
  description: string;
}

export interface Plugin {
  id: string;
  name: string;
  description: string;
  author: string;
  version: string;
  enabled: boolean;
  installed: boolean;
  icon?: string;
}

export interface Command {
  id: string;
  label: string;
  shortcut?: string;
  action: () => void;
  category: string;
  icon?: string;
}

export type SkinId = "default" | "pink" | "starryFlow";

/** 流光背景（圣手捕影同款）皮肤选择：inherit=跟随捕影（背景统一），random=每次随机，none=关闭 */
export type BackdropSkin = "inherit" | "random" | "none" | import("@/utils/skin/types").SkinThemeID;

export interface AppSettings {
  theme: "dark" | "light" | "system";
  skin: SkinId;
  backgroundImage: string;
  backgroundDim: number;
  backgroundBlur: number;
  fontSize: number;
  fontFamily: string;
  lineHeight: number;
  tabSize: number;
  wordWrap: boolean;
  autoSave: boolean;
  autoSaveInterval: number;
  showLineNumbers: boolean;
  /** 编辑器行尾显示换行符字样（CRLF / LF），默认开启 */
  showLineEndings: boolean;
  /** 流光背景皮肤（圣手捕影 9 款同款），默认 inherit 继承捕影当前选择 */
  backdropSkin: BackdropSkin;
  accentColor: string;
  windowOpacity: number;
  /** HTTP 工作区根目录（HTTP 面板文件树/请求文件根），空=未设置 */
  httpRootDir: string;
}
