import React, { useRef, useEffect } from "react";
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightSpecialChars, highlightActiveLine } from "@codemirror/view";
import { EditorState, type Extension, Compartment } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap, indentLess } from "@codemirror/commands";
import { syntaxHighlighting, indentOnInput, bracketMatching, foldGutter, foldKeymap, HighlightStyle } from "@codemirror/language";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { lintKeymap } from "@codemirror/lint";
import { tags } from "@lezer/highlight";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { json } from "@codemirror/lang-json";
import { sql } from "@codemirror/lang-sql";
import { markdown } from "@codemirror/lang-markdown";
import { xml } from "@codemirror/lang-xml";
import { java } from "@codemirror/lang-java";
import { cpp } from "@codemirror/lang-cpp";
import { go } from "@codemirror/lang-go";
import { httpLanguage } from "@/utils/cm/httpLang";
import { httpPlayGutter } from "@/utils/cm/httpPlayGutter";
import { useTabStore } from "@/store/tabStore";
import { useSettingsStore } from "@/store/settingsStore";
import { useEditorStore } from "@/store/editorStore";
import { middleButtonRectSelection } from "@/utils/cm/rectSelection";
import { searchHighlightExtension } from "@/utils/cm/searchHighlight";
import { smartTab } from "@/utils/cm/tabIndent";
import { sendFromEditor } from "@/utils/http/send";
import { shouldApplyExternalContent } from "@/utils/cm/externalContentSync";
import { lineEndingMarks } from "@/utils/cm/lineEndingMarks";
import { inlineImages } from "@/utils/cm/imageWidgets";
import { insertImageBytes } from "@/utils/imagePasteFlow";
import { baseDirOfFilePath, isPasteSupported } from "@/utils/imagePaste";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import {
  EDITOR_SURFACE_BACKGROUND,
  ON_ACCENT_TEXT_COLOR,
  readEffectiveDark,
  selectionDrawExtension,
  themeExtension,
  useEffectiveDark,
} from "./editorTheme";
import { porcelainEditorTheme } from "@/editor/porcelainTheme";
import { useSettingsStore as useSettingsStoreRaw } from "@/store/settingsStore";

interface CodeEditorProps {
  tabId: string;
}

function getLanguageExtension(lang: string): Extension | null {
  switch (lang) {
    case "javascript": case "typescript": return javascript({ jsx: true, typescript: lang === "typescript" });
    case "python": return python();
    case "rust": return rust();
    case "html": return html();
    case "css": return css();
    case "json": return json();
    case "sql": return sql();
    case "markdown": return markdown();
    case "xml": return xml();
    case "java": return java();
    case "cpp": return cpp();
    case "go": return go();
    case "http": return [httpLanguage, httpPlayGutter];
    default: return null;
  }
}

// 语法高亮颜色全部走 index.css 末尾的 --hl-* token（:root 浅色 / .dark 深色两套），
// 替换原先 26 个硬编码浅色 hex（暗色模式下对比度不达标）
const novaHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--hl-keyword)" },
  { tag: tags.operator, color: "var(--hl-operator)" },
  { tag: tags.special(tags.variableName), color: "var(--hl-special)" },
  { tag: tags.typeName, color: "var(--hl-type)" },
  { tag: tags.atom, color: "var(--hl-atom)" },
  { tag: tags.number, color: "var(--hl-number)" },
  { tag: tags.bool, color: "var(--hl-bool)" },
  { tag: tags.definition(tags.variableName), color: "var(--hl-definition)" },
  { tag: tags.string, color: "var(--hl-string)" },
  { tag: tags.special(tags.string), color: "var(--hl-string)" },
  { tag: tags.comment, color: "var(--hl-comment)", fontStyle: "italic" },
  { tag: tags.variableName, color: "var(--hl-variable)" },
  { tag: tags.tagName, color: "var(--hl-tag)" },
  { tag: tags.bracket, color: "var(--hl-bracket)" },
  { tag: tags.meta, color: "var(--hl-meta)" },
  { tag: tags.link, color: "var(--hl-link)", textDecoration: "underline" },
  { tag: tags.heading, color: "var(--hl-heading)", fontWeight: "bold" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "bold" },
  { tag: tags.className, color: "var(--hl-class)" },
  { tag: tags.propertyName, color: "var(--hl-property)" },
  { tag: tags.function(tags.variableName), color: "var(--hl-function)" },
  { tag: tags.regexp, color: "var(--hl-regexp)" },
]);

// Compartments for dynamic reconfiguration
const themeCompartment = new Compartment();
const languageCompartment = new Compartment();
const wordWrapCompartment = new Compartment();
const lineEndingCompartment = new Compartment();
// 选区 / 光标绘制（星夜流心常亮，其它皮肤默认闪烁）随皮肤在运行中 reconfigure，单独一个 compartment；
// 「项目主题 + CodeMirror 基础主题明暗」由 themeCompartment 通过 themeExtension 承载
const drawSelectionCompartment = new Compartment();

function makeTheme() {
  // 使用 inherit，让字体大小等从父容器 CSS 继承。
  // 当前行 / 括号匹配 / 行号颜色 / 选区 / 光标的外观只由 index.css（与星夜皮肤的覆盖）声明——
  // 这里不再重复声明（此前两处取值不同，靠样式表插入顺序决定胜负，容易漂移）。
  return EditorView.theme({
    "&": {
      fontSize: "inherit",
      fontFamily: "inherit",
      lineHeight: "inherit",
      height: "100%",
    },
    ".cm-scroller": {
      fontFamily: "inherit",
      fontSize: "inherit",
      lineHeight: "inherit",
    },
    ".cm-content": {
      caretColor: "var(--accent)",
      padding: "8px 0",
      fontSize: "inherit",
      fontFamily: "inherit",
    },
    ".cm-cursor, .cm-dropCursor": {
      borderLeftColor: "var(--accent)",
      borderLeftWidth: "2px",
    },
    ".cm-gutters": {
      background: "var(--gutter-bg)",
      borderRight: "1px solid var(--border)",
      fontSize: "inherit",
    },
    ".cm-selectionBackground": {
      background: "var(--selection) !important",
    },
    "&.cm-focused .cm-selectionBackground": {
      background: "var(--selection) !important",
    },
    ".cm-foldGutter .cm-gutterElement": {
      color: "var(--text-secondary)",
      cursor: "pointer",
    },
    ".cm-tooltip": {
      background: "var(--bg-surface)",
      border: "1px solid var(--border)",
      borderRadius: "8px",
      boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
    },
    ".cm-tooltip-autocomplete > ul > li": {
      padding: "4px 8px",
    },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
      background: "var(--accent)",
      color: ON_ACCENT_TEXT_COLOR,
    },
    ".cm-searchMatch": {
      background: "var(--hl-search-match)",
      borderRadius: "2px",
    },
    ".cm-searchMatch.cm-searchMatch-selected": {
      background: "var(--hl-search-match-selected)",
    },
  });
}

// 与 tab 无关的静态扩展：模块级组装一次（语言包均为静态 import），
// 编辑器重建时直接复用同一组实例，避免重复构建。
// 选区绘制 / 基础主题明暗 / 项目主题会随皮肤与主题动态切换，放各自 compartment（见下方组件内），
// 不进这份静态列表。
const staticBaseExtensions: Extension[] = [
  foldGutter(),
  highlightSpecialChars(),
  history(),
  EditorState.allowMultipleSelections.of(true),
  indentOnInput(),
  syntaxHighlighting(novaHighlight),
  bracketMatching(),
  closeBrackets(),
  autocompletion(),
  highlightActiveLine(),
  highlightActiveLineGutter(),
  highlightSelectionMatches(),
  searchHighlightExtension,
  middleButtonRectSelection(),
  keymap.of([
    // ⌘⏎ 发送光标所在 HTTP 请求块（非 .http 文件无请求块，返回 false 放行）
    { key: "Mod-Enter", run: sendFromEditor },
    ...closeBracketsKeymap,
    ...defaultKeymap,
    ...searchKeymap,
    ...historyKeymap,
    ...foldKeymap,
    ...completionKeymap,
    ...lintKeymap,
    // Tab：无选区在光标处插入缩进空格（不再整行右移），有选区缩进所选行
    { key: "Tab", run: smartTab, shift: indentLess },
  ]),
];

export default function CodeEditor({ tabId }: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const isComposingRef = useRef(false);
  // 上次写入 store 的光标位置：用于跳过重复值，避免每事务触发订阅者重渲染
  const lastCursorRef = useRef<{ line: number; column: number } | null>(null);
  // 内容防抖同步：pending 保存最近一次事务的全文，定时器 200ms 后写入 store
  const pendingContentRef = useRef<string | null>(null);
  const pendingLineCountRef = useRef<number | null>(null);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 编辑器最近一次写进 store 的内容引用：外部同步时用 === 引用短路，
  // 区分「自己防抖回写」与「外部变更」（回读/编码切换），击键热路径 O(1)
  const lastSyncedContentRef = useRef<string | null>(null);
  const tab = useTabStore((s) => s.tabs.find((t) => t.id === tabId));
  const updateContent = useTabStore((s) => s.updateContent);
  const { fontSize, fontFamily, lineHeight, wordWrap, showLineNumbers, showLineEndings } = useSettingsStore();
  const updateCursor = useEditorStore((s) => s.updateCursor);
  const setEditorView = useEditorStore((s) => s.setEditorView);
  // 星夜流心：光标常亮（呼吸交给样式表）；基础主题跟随有效深色（html.dark，星夜流心强制深色）
  const starry = useStarrySkin();
  const effectiveDark = useEffectiveDark();
  const starryRef = useRef(starry);
  starryRef.current = starry;
  const darkRef = useRef(effectiveDark);
  darkRef.current = effectiveDark;

  // 创建编辑器 - 只在 tabId 或语言变化时重建
  useEffect(() => {
    if (!containerRef.current || !tab) return;

    if (viewRef.current) {
      viewRef.current.destroy();
    }
    lastCursorRef.current = null;

    // 把防抖中的待写内容写入 store；卸载 / 失焦 / 组合结束前必须调用，防止丢字
    const flushContentSync = () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (pendingContentRef.current !== null) {
        const content = pendingContentRef.current;
        const lineCount = pendingLineCountRef.current;
        pendingContentRef.current = null;
        pendingLineCountRef.current = null;
        // 行数由 CodeMirror O(1) 直传：大文件（74MB+）每击键不再全文 split
        updateContent(tabId, content, lineCount ?? undefined);
        lastSyncedContentRef.current = content;
      }
    };

    const extensions: Extension[] = [
      ...staticBaseExtensions,
      // 按挂载时的皮肤 / 主题取初值，之后的切换由下面的 effect reconfigure
      drawSelectionCompartment.of(selectionDrawExtension(starryRef.current)),
      themeCompartment.of(themeExtension(makeTheme(), darkRef.current)),
      ...(showLineNumbers ? [lineNumbers()] : []),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          // 全量内容同步改为 200ms 防抖；IME 组合期间只暂存不排程，
          // 由 compositionend / blur / destroy 统一 flush。
          // 行数随全文一起暂存（doc.lines O(1)），flush 时直传 store
          pendingContentRef.current = update.state.doc.toString();
          pendingLineCountRef.current = update.state.doc.lines;
          if (!isComposingRef.current) {
            if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
            syncTimerRef.current = setTimeout(flushContentSync, 200);
          }
        }
        // 光标位置：仅在选择或文档变化的事务里计算，且行列真正变化才写
        // store——避免每个事务都新建对象导致 StatusBar 等订阅者重渲染
        if (update.selectionSet || update.docChanged) {
          const pos = update.state.selection.main.head;
          const line = update.state.doc.lineAt(pos);
          const next = { line: line.number, column: pos - line.from + 1 };
          const last = lastCursorRef.current;
          if (!last || last.line !== next.line || last.column !== next.column) {
            lastCursorRef.current = next;
            updateCursor(tabId, next);
          }
        }
      }),
      // 监听 IME 组合事件
      EditorView.domEventHandlers({
        compositionstart: () => {
          isComposingRef.current = true;
        },
        compositionend: () => {
          isComposingRef.current = false;
          // 组合结束后立即同步一次完整内容（flush 防抖中的待写内容）
          if (viewRef.current) {
            pendingContentRef.current = viewRef.current.state.doc.toString();
          }
          flushContentSync();
        },
        blur: () => {
          // 失焦前落库，防止 200ms 窗口内的编辑丢失
          flushContentSync();
        },
        // 剪贴板贴图：仅当剪贴板里有图片且没有可用文本时接管，否则放行默认粘贴
        paste: (event, view) => {
          const dt = (event as ClipboardEvent).clipboardData;
          if (!dt) return false;
          let imageFile: File | null = null;
          let imageMime = "";
          for (const item of Array.from(dt.items)) {
            if (item.kind === "file" && item.type.startsWith("image/")) {
              const f = item.getAsFile();
              if (f) {
                imageFile = f;
                imageMime = item.type;
                break;
              }
            }
          }
          if (!imageFile) return false;
          if (dt.getData("text/plain").trim() !== "") return false;
          const tabState = useTabStore.getState().tabs.find((t) => t.id === tabId);
          if (!tabState) return false;
          event.preventDefault();
          void (async () => {
            const bytes = new Uint8Array(await imageFile!.arrayBuffer());
            await insertImageBytes(view, bytes, imageMime, {
              tabId: tabState.id,
              language: tabState.language,
              filePath: tabState.filePath,
            });
          })();
          return true;
        },
      }),
      languageCompartment.of(getLanguageExtension(tab.language) || []),
      wordWrapCompartment.of(wordWrap ? EditorView.lineWrapping : []),
      lineEndingCompartment.of(
        showLineEndings
          ? lineEndingMarks(() => {
              const t = useTabStore.getState().tabs.find((x) => x.id === tabId);
              return t?.lineEnding ?? "LF";
            })
          : []
      ),
      // Markdown/纯文本便签：把 ![](...) 渲染成内联图片
      ...(isPasteSupported(tab.language)
        ? [
            inlineImages(() => {
              const current = useTabStore.getState().tabs.find((t) => t.id === tabId);
              return baseDirOfFilePath(current?.filePath);
            }),
          ]
        : []),
    ];

    const state = EditorState.create({
      doc: tab.content,
      extensions,
    });

    // 文档以当前 store 内容为基线：此后 store.content 只有外部变更才需要回灌
    lastSyncedContentRef.current = tab.content;

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });

    viewRef.current = view;
    setEditorView(view);

    return () => {
      // 卸载/重建前 flush 防抖中的待写内容，防止丢字
      flushContentSync();
      view.destroy();
      viewRef.current = null;
      setEditorView(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId, tab?.language, showLineNumbers, showLineEndings, tab?.lineEnding]);

  // 自动换行变化时
  useEffect(() => {
    if (!viewRef.current) return;
    viewRef.current.dispatch({
      effects: wordWrapCompartment.reconfigure(wordWrap ? EditorView.lineWrapping : []),
    });
  }, [wordWrap]);

  // 显示换行符标记开关变化时
  useEffect(() => {
    if (!viewRef.current) return;
    viewRef.current.dispatch({
      effects: lineEndingCompartment.reconfigure(
        showLineEndings
          ? lineEndingMarks(() => {
              const t = useTabStore.getState().tabs.find((x) => x.id === tabId);
              return t?.lineEnding ?? "LF";
            })
          : []
      ),
    });
  }, [showLineEndings]);

  // 皮肤 / 有效深色变化：只换「选区绘制的闪烁率」与「CodeMirror 基础主题（含 Porcelain 面层）」，
  // 文档、选区、其它扩展一概不碰（selectionDrawExtension 的测试锁定了这一契约）
  const skin = useSettingsStoreRaw((st) => st.skin);
  const porcelainOn = !effectiveDark && !starry && skin !== "pink";
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        drawSelectionCompartment.reconfigure(selectionDrawExtension(starry)),
        themeCompartment.reconfigure(
          themeExtension(porcelainOn ? [makeTheme(), porcelainEditorTheme] : makeTheme(), effectiveDark)
        ),
      ],
    });
  }, [starry, effectiveDark, porcelainOn]);

  // 切换标签时更新内容；store.content 的外部变更（大文件启动回读、编码切换重读）
  // 也要写进文档，否则恢复的 tab 编辑器永远空白。用引用比较区分「自己防抖回写」
  // 与「外部变更」：回写内容是同一引用直接短路，不做 O(N) toString
  useEffect(() => {
    if (!viewRef.current || !tab) return;
    // IME 组合期间不外部回写，避免破坏正在进行的拼写会话
    if (isComposingRef.current) return;
    // O(1) 引用短路：store 内容就是编辑器自己回写的 → 什么也不用做
    if (
      lastSyncedContentRef.current !== null &&
      tab.content === lastSyncedContentRef.current
    ) {
      return;
    }
    const currentContent = viewRef.current.state.doc.toString();
    if (shouldApplyExternalContent(currentContent, tab.content, lastSyncedContentRef.current)) {
      viewRef.current.dispatch({
        changes: {
          from: 0,
          to: currentContent.length,
          insert: tab.content,
        },
      });
      lastSyncedContentRef.current = tab.content;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId, tab?.content]);

  if (!tab) return null;

  // 关键：通过外层 div 的 inline style 设置字体大小，CodeMirror 用 inherit 继承。
  // 底色用 --sf-veil（星夜流心的编辑区薄纱：文字区压暗保证可读，右侧留白透出星空），
  // 其它皮肤回落到不透明的 --bg-primary（EDITOR_SURFACE_BACKGROUND 的 fallback）
  return (
    <div
      ref={containerRef}
      style={{
        flex: 1,
        overflow: "hidden",
        background: EDITOR_SURFACE_BACKGROUND,
        fontSize: `${fontSize}px`,
        fontFamily: fontFamily,
        lineHeight: lineHeight,
      }}
    />
  );
}
