// .http/.rest 语法高亮的 StreamLanguage 状态机测试。
// 断言路径：httpLanguage.parser.parse(doc) 得到 lezer tree，
// 再用 @lezer/highlight 的 highlightTree + classHighlighter 收集每个片段的 class。
import { describe, it, expect } from "vitest";
import { highlightTree, classHighlighter } from "@lezer/highlight";
import { httpLanguage } from "./httpLang";

interface Piece {
  text: string;
  classes: string;
}

function highlightDoc(doc: string): Piece[] {
  const tree = httpLanguage.parser.parse(doc);
  const pieces: Piece[] = [];
  highlightTree(tree, [classHighlighter], (from, to, classes) => {
    pieces.push({ text: doc.slice(from, to), classes });
  });
  return pieces;
}

/** 找到文本恰好等于 text 的第一个高亮片段的 class（找不到则 undefined = 默认色） */
function classesOf(doc: string, text: string): string | undefined {
  return highlightDoc(doc).find((p) => p.text === text)?.classes;
}

describe("httpLang 分隔/注释态", () => {
  it("### 分隔符给 meta，尾随文字给 comment", () => {
    expect(classesOf("### 注释行", "###")).toBe("tok-meta");
    expect(classesOf("### 注释行", "注释行")).toBe("tok-comment");
  });

  it("行首单个 # 是 comment", () => {
    expect(classesOf("# 说明", "# 说明")).toBe("tok-comment");
  });

  it("单独一行 ### 是 meta", () => {
    expect(classesOf("###", "###")).toBe("tok-meta");
  });
});

describe("httpLang 请求行态", () => {
  it("METHOD 给 keyword，URL 给 variableName", () => {
    const doc = "GET https://example.com/api/list HTTP/1.1";
    expect(classesOf(doc, "GET")).toBe("tok-keyword");
    expect(classesOf(doc, "https://example.com/api/list")).toBe("tok-variableName");
  });

  it("方法不区分大小写", () => {
    expect(classesOf("post https://x", "post")).toBe("tok-keyword");
  });

  it("URL 中的 {{var}} 给 special(variableName)（tok-variableName2）", () => {
    const doc = "POST {{baseUrl}}/api/x HTTP/1.1";
    expect(classesOf(doc, "POST")).toBe("tok-keyword");
    const varClasses = classesOf(doc, "{{baseUrl}}");
    expect(varClasses).toBeTruthy();
    expect(varClasses).toMatch(/variableName/);
  });

  it("支持各常见方法", () => {
    for (const method of ["PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"]) {
      const doc = `${method} https://x`;
      expect(classesOf(doc, method), method).toBe("tok-keyword");
    }
  });
});

describe("httpLang header 态", () => {
  it("Name 给 propertyName，值给 string", () => {
    const doc = "GET https://x\nContent-Type: application/json";
    expect(classesOf(doc, "Content-Type")).toBe("tok-propertyName");
    expect(classesOf(doc, "application/json")).toBe("tok-string");
  });

  it("header 值中的 {{var}} 给 special(variableName)", () => {
    const doc = "GET https://x\nAuthorization: Bearer {{token}}";
    expect(classesOf(doc, "Bearer")).toBe("tok-string");
    const varClasses = classesOf(doc, "{{token}}");
    expect(varClasses).toMatch(/variableName/);
  });

  it("无冒号的非法行保持默认色", () => {
    const doc = "GET https://x\njust some words";
    expect(classesOf(doc, "just some words")).toBeUndefined();
  });

  it("请求行尾的 HTTP/1.1 版本不影响 URL 断段", () => {
    const doc = "GET https://example.com/api/list HTTP/1.1";
    expect(classesOf(doc, "https://example.com/api/list")).toBe("tok-variableName");
    expect(classesOf(doc, "HTTP/1.1")).toBeUndefined();
  });
});

describe("httpLang body 态", () => {
  const jsonDoc = [
    "POST https://x/api",
    "Content-Type: application/json",
    "",
    '{"province_id": "CMCC", "count": 400, "ok": true}',
  ].join("\n");

  it("JSON key 给 propertyName", () => {
    expect(classesOf(jsonDoc, '"province_id"')).toBe("tok-propertyName");
  });

  it("JSON 字符串值给 string", () => {
    expect(classesOf(jsonDoc, '"CMCC"')).toBe("tok-string");
  });

  it("JSON 数字给 number", () => {
    expect(classesOf(jsonDoc, "400")).toBe("tok-number");
  });

  it("true/false/null 给 atom", () => {
    expect(classesOf(jsonDoc, "true")).toBe("tok-atom");
  });

  it("form body（首行非 {/[）整体默认色", () => {
    const doc = [
      "POST https://x/form",
      "Content-Type: application/x-www-form-urlencoded",
      "",
      "name=abc&age=20",
    ].join("\n");
    expect(classesOf(doc, "name=abc&age=20")).toBeUndefined();
    expect(classesOf(doc, "20")).toBeUndefined();
  });
});

describe("httpLang 多请求块", () => {
  const doc = [
    "### 获取省份",
    "GET {{baseUrl}}/api/province",
    "",
    "###",
    "POST {{baseUrl}}/api/order",
    "Content-Type: application/json",
    "",
    '{"id": 1}',
  ].join("\n");

  it("第二个块的 METHOD 仍是 keyword", () => {
    expect(classesOf(doc, "POST")).toBe("tok-keyword");
    expect(classesOf(doc, "GET")).toBe("tok-keyword");
  });

  it("分隔符 ### 与注释正确着色", () => {
    expect(classesOf(doc, "###")).toBe("tok-meta");
    expect(classesOf(doc, "获取省份")).toBe("tok-comment");
  });

  it("第二个块 body 的 JSON 正确着色", () => {
    expect(classesOf(doc, '"id"')).toBe("tok-propertyName");
    expect(classesOf(doc, "1")).toBe("tok-number");
  });

  it("空行把 header 态切到 body 态", () => {
    // 第一个块没有 body；### 后 POST 块有空行再 JSON
    expect(classesOf(doc, '"id"')).toBe("tok-propertyName");
  });
});
