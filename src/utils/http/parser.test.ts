import { describe, expect, it } from "vitest";
import { blockAtLine, parseHttpFile } from "./parser";

describe("parseHttpFile", () => {
  it("解析用户样例风格的多块文件（### 注释 + 请求行 + headers + JSON body）", () => {
    const text = [
      "### 登录获取token",
      "POST {{baseUrl}}/api/login",
      "Content-Type: application/json",
      "",
      "{",
      '  "username": "admin",',
      '  "password": "secret"',
      "}",
      "",
      "### 用户列表",
      "GET {{baseUrl}}/api/users",
      "Authorization: Bearer {{token}}",
      "Accept: application/json",
      "",
      "### 创建用户",
      "PUT {{baseUrl}}/api/users/42",
      "Content-Type: application/json",
      "X-Request-Id: abc:def",
      "",
      '{"name": "张三"}',
      "",
      "### 删除用户",
      "DELETE {{baseUrl}}/api/users/42",
    ].join("\n");

    const blocks = parseHttpFile(text);
    expect(blocks).toHaveLength(4);

    expect(blocks[0]).toEqual({
      name: "登录获取token",
      method: "POST",
      url: "{{baseUrl}}/api/login",
      headers: [["Content-Type", "application/json"]],
      body: '{\n  "username": "admin",\n  "password": "secret"\n}',
      bodyType: "json",
      startLine: 1,
      requestLine: 2,
      endLine: 8,
    });

    expect(blocks[1]).toEqual({
      name: "用户列表",
      method: "GET",
      url: "{{baseUrl}}/api/users",
      headers: [
        ["Authorization", "Bearer {{token}}"],
        ["Accept", "application/json"],
      ],
      body: null,
      bodyType: "text",
      startLine: 10,
      requestLine: 11,
      endLine: 13,
    });

    // header 值可含冒号
    expect(blocks[2]).toEqual({
      name: "创建用户",
      method: "PUT",
      url: "{{baseUrl}}/api/users/42",
      headers: [
        ["Content-Type", "application/json"],
        ["X-Request-Id", "abc:def"],
      ],
      body: '{"name": "张三"}',
      bodyType: "json",
      startLine: 15,
      requestLine: 16,
      endLine: 20,
    });

    expect(blocks[3]).toEqual({
      name: "删除用户",
      method: "DELETE",
      url: "{{baseUrl}}/api/users/42",
      headers: [],
      body: null,
      bodyType: "text",
      startLine: 22,
      requestLine: 23,
      endLine: 23,
    });
  });

  it("无 ### 开头的单块文件：startLine === requestLine === 1", () => {
    const text = ["GET http://localhost:3000/api/health", "Accept: application/json"].join("\n");
    const blocks = parseHttpFile(text);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].startLine).toBe(1);
    expect(blocks[0].requestLine).toBe(1);
    expect(blocks[0].endLine).toBe(2);
    expect(blocks[0].body).toBeNull();
  });

  it("form 体按 Content-Type 推断为 form", () => {
    const text = [
      "### 表单提交",
      "POST http://x/api/form",
      "Content-Type: application/x-www-form-urlencoded",
      "",
      "a=1&b=2",
    ].join("\n");
    const blocks = parseHttpFile(text);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].bodyType).toBe("form");
    expect(blocks[0].body).toBe("a=1&b=2");
  });

  it("无 body 的 GET：body 为 null，endLine 为最后 header 行", () => {
    const text = [
      "### 健康检查",
      "GET http://localhost:3000/health",
      "Accept: application/json",
      "X-Trace: abc",
    ].join("\n");
    const blocks = parseHttpFile(text);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].body).toBeNull();
    expect(blocks[0].headers).toEqual([
      ["Accept", "application/json"],
      ["X-Trace", "abc"],
    ]);
    expect(blocks[0].endLine).toBe(4);
    expect(blocks[0].bodyType).toBe("text");
  });

  it("尾部孤立 ### 不产出块", () => {
    const withName = ["### a", "GET http://x", "", "### 尾部孤立"].join("\n");
    expect(parseHttpFile(withName)).toHaveLength(1);

    const atEof = "GET http://x\n\n###";
    expect(parseHttpFile(atEof)).toHaveLength(1);
  });

  it("CRLF 与 LF 解析结果一致", () => {
    const lf = ["### 名称", "get http://x", "Foo: bar", "", "body-line"].join("\n");
    const crlf = lf.replace(/\n/g, "\r\n");
    expect(parseHttpFile(crlf)).toEqual(parseHttpFile(lf));
    expect(parseHttpFile(crlf)[0]).toEqual({
      name: "名称",
      method: "GET",
      url: "http://x",
      headers: [["Foo", "bar"]],
      body: "body-line",
      bodyType: "text",
      startLine: 1,
      requestLine: 2,
      endLine: 5,
    });
  });

  it("空文件与全注释文件返回 []", () => {
    expect(parseHttpFile("")).toEqual([]);
    expect(parseHttpFile("\n\n")).toEqual([]);
    expect(parseHttpFile("# 只有注释\n# 还是注释")).toEqual([]);
    expect(parseHttpFile("###\n### 空分隔符")).toEqual([]);
  });

  it("方法名不分大小写并转为大写", () => {
    const text = ["get http://a", "###", "PoSt http://b"].join("\n");
    const blocks = parseHttpFile(text);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].method).toBe("GET");
    expect(blocks[1].method).toBe("POST");
    expect(blocks[1].startLine).toBe(2);
    expect(blocks[1].requestLine).toBe(3);
    expect(blocks[1].endLine).toBe(3);
  });

  it("块前/块间的注释归属下一块的前置说明并作为 name", () => {
    const text = [
      "# 前置说明",
      "###",
      "GET http://a",
      "# 块内注释（请求行之后，剔除且不参与命名）",
      "### 分隔符名",
      "POST http://b",
    ].join("\n");
    const blocks = parseHttpFile(text);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].name).toBe("前置说明");
    expect(blocks[1].name).toBe("分隔符名");
  });

  it("无注释时命名为「请求 N」（按产出顺序编号）", () => {
    const text = ["GET http://a", "", "###", "###", "POST http://b"].join("\n");
    const blocks = parseHttpFile(text);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].name).toBe("请求 1");
    expect(blocks[1].name).toBe("请求 2");
    expect(blocks[1].startLine).toBe(4);
    expect(blocks[1].requestLine).toBe(5);
  });

  it("body 保留内部空行、去首尾空行；body 内 # 行视为注释剔除", () => {
    const text = ["### 多行体", "POST http://x", "", "line1", "", "line2"].join("\n");
    expect(parseHttpFile(text)[0].body).toBe("line1\n\nline2");

    const withComment = [
      "### 带注释",
      "POST http://x",
      "Content-Type: text/plain",
      "",
      "第一段",
      "# 注释行",
      "第二段",
    ].join("\n");
    const blocks = parseHttpFile(withComment);
    expect(blocks[0].body).toBe("第一段\n第二段");
    expect(blocks[0].bodyType).toBe("text");
    // 注释行虽被剔除，但仍算非空行、计入块范围
    expect(blocks[0].endLine).toBe(7);
  });

  it("无 Content-Type 时按 body 首个非空白字符推断 json/text", () => {
    const jsonBody = ["### 推断json", "POST http://x", "", "  {\"a\": 1}"].join("\n");
    expect(parseHttpFile(jsonBody)[0].bodyType).toBe("json");

    const arrayBody = ["### 推断数组", "POST http://x", "", "[1, 2]"].join("\n");
    expect(parseHttpFile(arrayBody)[0].bodyType).toBe("json");

    const textBody = ["### 纯文本", "POST http://x", "", "普通文本内容"].join("\n");
    expect(parseHttpFile(textBody)[0].bodyType).toBe("text");

    const explicitText = [
      "### 显式text",
      "POST http://x",
      "Content-Type: text/plain",
      "",
      '{"像json但声明为text"}',
    ].join("\n");
    expect(parseHttpFile(explicitText)[0].bodyType).toBe("text");
  });
});

describe("blockAtLine", () => {
  const blocks = parseHttpFile(
    [
      "### 块A",
      "GET http://a",
      "",
      "### 块B",
      "POST http://b",
      "Content-Type: application/json",
      "",
      '{"x":1}',
    ].join("\n"),
  );

  it("命中返回覆盖该行的块", () => {
    expect(blockAtLine(blocks, 1)?.name).toBe("块A");
    expect(blockAtLine(blocks, 2)?.name).toBe("块A");
    expect(blockAtLine(blocks, 4)?.name).toBe("块B");
    expect(blockAtLine(blocks, 8)?.name).toBe("块B");
  });

  it("未命中返回 null", () => {
    expect(blockAtLine(blocks, 0)).toBeNull();
    // 块 A 无 body，endLine = 最后 header 行（2），其后空行不在块范围内
    expect(blockAtLine(blocks, 3)).toBeNull();
    expect(blockAtLine(blocks, 9)).toBeNull();
    expect(blockAtLine([], 1)).toBeNull();
  });
});

describe("IDEA 语法补齐", () => {
  it("请求行尾 HTTP/1.1 被忽略，url 取第二个 token", () => {
    const blocks = parseHttpFile("POST {{baseUrl}}/api/x HTTP/1.1\nAccept: application/json\n");
    expect(blocks).toHaveLength(1);
    expect(blocks[0].method).toBe("POST");
    expect(blocks[0].url).toBe("{{baseUrl}}/api/x");
  });

  it("< @file body 引用：bodyFileRef 记录路径（@ 前缀去除），body 为 null", () => {
    const blocks = parseHttpFile(
      "### 上传用例\nPOST {{baseUrl}}/api/import\nContent-Type: application/json\n\n< @./payload.json\n"
    );
    expect(blocks).toHaveLength(1);
    expect(blocks[0].body).toBeNull();
    expect(blocks[0].bodyFileRef).toBe("./payload.json");
    expect(blocks[0].bodyFileNoSub).toBe(true);
    expect(blocks[0].bodyType).toBe("json");
  });

  it("< file（无 @ 前缀）同样记录 bodyFileRef", () => {
    const blocks = parseHttpFile("POST /x\n\n< ./request.json\n");
    expect(blocks[0].bodyFileRef).toBe("./request.json");
    expect(blocks[0].bodyFileNoSub).toBe(false);
    expect(blocks[0].body).toBeNull();
  });

  it("bodyFileRef 类型标记为文件引用（bodyType 按显式 Content-Type）", () => {
    const blocks = parseHttpFile("POST /x\n\n< @./data.txt\n");
    expect(blocks[0].bodyFileRef).toBe("./data.txt");
  });
});
