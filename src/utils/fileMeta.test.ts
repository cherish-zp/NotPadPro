import { describe, expect, it } from "vitest";
import { fileTypeMeta, shortParent } from "./fileMeta";

describe("fileTypeMeta（文件类型识别色）", () => {
  it("按扩展名给出低饱和识别色", () => {
    expect(fileTypeMeta("api-test.http").color).toBe("#6D28D9");
    expect(fileTypeMeta("README.md").color).toBe("#059669");
    expect(fileTypeMeta("comm_测试管局.env").color).toBe("#D97706");
    expect(fileTypeMeta("package.json").color).toBe("#0E7490");
    expect(fileTypeMeta("main.ts")).toEqual(fileTypeMeta("app.py")); // 代码类同色
    expect(fileTypeMeta("笔记.txt").color).toBe("#98A2B3");
  });

  it("无扩展名 / 大小写不敏感 / 多级扩展名安全", () => {
    expect(fileTypeMeta("无扩展名").color).toBe("#98A2B3");
    expect(fileTypeMeta("大写.HTTP").color).toBe("#6D28D9");
    expect(fileTypeMeta("backup.tar.md").color).toBe("#059669"); // 取最后一段
  });

  it("kind 供图标映射：http / markdown / env / json / code / text", () => {
    expect(fileTypeMeta("a.http").kind).toBe("http");
    expect(fileTypeMeta("b.md").kind).toBe("markdown");
    expect(fileTypeMeta("c.env").kind).toBe("env");
    expect(fileTypeMeta("d.json").kind).toBe("json");
    expect(fileTypeMeta("e.rs").kind).toBe("code");
    expect(fileTypeMeta("f.txt").kind).toBe("text");
  });
});

describe("shortParent（列表第二行的简短父目录）", () => {
  it("取倒数第二段目录名（省略冗长前缀）", () => {
    expect(shortParent("/Users/zhangpeng/Downloads/临时/http/a.txt")).toBe("http"); // 父目录=倒数第二段
    expect(shortParent("/Users/me/notes/需求梳理.md")).toBe("notes");
  });

  it("根目录文件（无父目录）→ 空串（渲染端跳过，改显时间）", () => {
    expect(shortParent("/a.txt")).toBe("");
    expect(shortParent("a.txt")).toBe("");
  });

  it("空串 / 非法输入安全", () => {
    expect(shortParent("")).toBe("");
  });
});
