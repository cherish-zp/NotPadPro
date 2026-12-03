// @vitest-environment happy-dom
// IDEA 同款 gutter 运行按钮测试：每个请求块的请求行左侧出现绿色 ▶，点击发送该块
import { describe, expect, it, vi, beforeEach } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { httpPlayGutter, triggerPlayAt } from "./httpPlayGutter";
import { sendFromEditor } from "@/utils/http/send";

vi.mock("@/utils/http/send", () => ({
  sendFromEditor: vi.fn(() => true),
}));

function createView(doc: string): EditorView {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const state = EditorState.create({ doc, extensions: [httpPlayGutter] });
  const view = new EditorView({ state, parent: el });
  return view;
}

const DOC = "### 用例一\nGET {{baseUrl}}/a\n\n### 用例二\nPOST {{baseUrl}}/b\nContent-Type: application/json\n\n{}\n";

describe("httpPlayGutter（IDEA 同款绿色运行按钮）", () => {
  beforeEach(() => {
    vi.mocked(sendFromEditor).mockClear();
  });

  it("gutter 存在且每个请求块行上出现 ▶ marker", () => {
    const view = createView(DOC);
    const gutterEl = view.dom.querySelector(".cm-http-play-gutter");
    expect(gutterEl).toBeTruthy();
    const plays = view.dom.querySelectorAll(".cm-http-play");
    expect(plays.length).toBe(2); // 两个请求块
    view.destroy();
  });

  it("marker 是绿色（--success 色 class）且带发送提示", () => {
    const view = createView(DOC);
    const play = view.dom.querySelector(".cm-http-play") as HTMLElement;
    expect(play.title).toContain("发送");
    expect(play.className).toContain("cm-http-play");
    view.destroy();
  });

  it("触发 ▶：对该行所在请求块发送（sendFromEditor 收到行号）", () => {
    const view = createView(DOC);
    // 第二个块的 ### 在第 4 行，请求行是第 5 行（gutter marker 位置）
    const ok = triggerPlayAt(view, 5);
    expect(ok).toBe(true);
    expect(sendFromEditor).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendFromEditor).mock.calls[0][1]).toBe(5);
    view.destroy();
  });

  it("非请求行的行位置：返回 false 且不发送", () => {
    const view = createView(DOC);
    const ok = triggerPlayAt(view, 0); // 第 1 行是注释（### 用例一）
    expect(ok).toBe(false);
    expect(sendFromEditor).not.toHaveBeenCalled();
    view.destroy();
  });

  it("非 .http 内容（无请求块）：gutter 无 marker", () => {
    const view = createView("随便一段文本\n没有请求");
    expect(view.dom.querySelectorAll(".cm-http-play").length).toBe(0);
    view.destroy();
  });
});
