import { describe, expect, it } from "vitest";
import {
  applyVariables,
  listUndefinedVariables,
  parseEnvFile,
  parseInlineVars,
  type VarContext,
} from "./variables";

describe("applyVariables", () => {
  it("env 优先于 file（同名变量取 env）", () => {
    const ctx: VarContext = { env: { host: "ENV" }, file: { host: "FILE" } };
    expect(applyVariables("http://{{host}}/api", ctx)).toBe("http://ENV/api");
  });

  it("分别从 env 与 file 取值，未定义的原样保留", () => {
    const ctx: VarContext = { env: { only: "E" }, file: { other: "F" } };
    expect(applyVariables("{{only}}-{{other}}-{{undef}}", ctx)).toBe("E-F-{{undef}}");
  });

  it("替换结果不二次展开（防注入循环）", () => {
    const ctx: VarContext = { env: { a: "{{b}}" }, file: { b: "B" } };
    expect(applyVariables("{{a}}", ctx)).toBe("{{b}}");
  });

  it("变量名允许字母数字下划线连字符点", () => {
    const ctx: VarContext = { env: {}, file: { "a-b_9.c": "v" } };
    expect(applyVariables("{{a-b_9.c}}", ctx)).toBe("v");
  });
});

describe("listUndefinedVariables", () => {
  it("去重保序，且不含已定义变量", () => {
    const text = "{{a}} {{b}} {{a}} {{ok}} {{b}}";
    const ctx: VarContext = { env: { ok: "1" }, file: {} };
    expect(listUndefinedVariables(text, ctx)).toEqual(["a", "b"]);
  });

  it("env 与 file 中任一有定义即算已定义", () => {
    const ctx: VarContext = { env: { x: "" }, file: { y: "1" } };
    expect(listUndefinedVariables("{{x}} {{y}} {{z}}", ctx)).toEqual(["z"]);
  });
});

describe("parseEnvFile", () => {
  it("解析正常的环境文件，非字符串值忽略", () => {
    const json = JSON.stringify({
      dev: { baseUrl: "http://localhost:3000", token: "dev-token" },
      prod: { baseUrl: "https://api.example.com", timeout: 30, nested: { a: 1 } },
    });
    expect(parseEnvFile(json)).toEqual({
      dev: { baseUrl: "http://localhost:3000", token: "dev-token" },
      prod: { baseUrl: "https://api.example.com" },
    });
  });

  it("损坏 JSON 返回 {}", () => {
    expect(parseEnvFile("{oops")).toEqual({});
    expect(parseEnvFile("")).toEqual({});
  });

  it("顶层或环境值非对象时忽略", () => {
    expect(parseEnvFile("[1,2]")).toEqual({});
    expect(parseEnvFile('"str"')).toEqual({});
    expect(parseEnvFile('{"dev": "oops", "prod": {"a": "b"}}')).toEqual({ prod: { a: "b" } });
  });
});

describe("parseInlineVars", () => {
  it("解析第一个请求块之前的 @name = value 行", () => {
    const text = [
      "@baseUrl = http://localhost:3000",
      "@token=abc123",
      "# 顶部注释",
      "GET {{baseUrl}}/x",
      "@x = 1",
    ].join("\n");
    expect(parseInlineVars(text)).toEqual({
      baseUrl: "http://localhost:3000",
      token: "abc123",
    });
  });

  it("无 ### 时文件头部注释区中的 @ 行也解析", () => {
    const text = ["###", "# 孤儿说明", "@orphan = 1", "###", "GET http://a"].join("\n");
    expect(parseInlineVars(text)).toEqual({ orphan: "1" });
  });

  it("第一个请求块之后的 @ 行一律忽略（含请求块内部）", () => {
    const inside = ["GET http://a", "", "@x = 1"].join("\n");
    expect(parseInlineVars(inside)).toEqual({});

    const afterOrphanRegion = ["GET http://a", "", "", "###", "# 只有注释没有请求", "@tail = 1"].join(
      "\n",
    );
    expect(parseInlineVars(afterOrphanRegion)).toEqual({});
  });
});
