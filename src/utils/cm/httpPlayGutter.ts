import { gutter, GutterMarker } from "@codemirror/view";
import { RangeSet, type Extension } from "@codemirror/state";
import { parseHttpFile, blockAtLine } from "@/utils/http/parser";
import { sendFromEditor } from "@/utils/http/send";

/**
 * IDEA 同款的 gutter 运行按钮：每个请求块的请求行左侧显示绿色 ▶，
 * 点击发送该块（与 ⌘⏎ 等价）。仅挂载于 .http 语言的编辑器。
 * markers 随文档/视口变化重算（.http 文件体量小，全量解析成本可忽略）。
 */

class PlayMarker extends GutterMarker {
  toDOM() {
    const span = document.createElement("span");
    span.textContent = "▶";
    span.className = "cm-http-play";
    span.title = "发送此请求（⌘⏎）";
    return span;
  }
}

const playMarker = new PlayMarker();

export const httpPlayGutter: Extension = gutter({
  class: "cm-http-play-gutter",
  markers(view) {
    const doc = view.state.doc;
    const blocks = parseHttpFile(doc.toString());
    if (blocks.length === 0) return RangeSet.empty;
    const ranges = blocks.map((b) => {
      const pos = doc.line(b.requestLine).from;
      return { from: pos, to: pos, value: playMarker };
    });
    return RangeSet.of(ranges, true);
  },
  domEventHandlers: {
    mousedown(view, line) {
      // happy-dom 等无布局环境无法从事件坐标反查行，点击链路以 triggerPlayAt 单测锁定
      if (!line) return false;
      return triggerPlayAt(view, view.state.doc.lineAt(line.from).number);
    },
  },
});

/** gutter ▶ 的发送动作（可单测）：指定行号所在请求块 → sendFromEditor */
export function triggerPlayAt(
  view: Parameters<typeof sendFromEditor>[0],
  lineNumber: number
): boolean {
  const block = blockAtLine(parseHttpFile(view.state.doc.toString()), lineNumber);
  if (!block) return false;
  return sendFromEditor(view, lineNumber);
}
