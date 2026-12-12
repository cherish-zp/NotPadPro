import { describe, expect, it } from "vitest";
import { toCurl } from "./curl";
import type { HttpSendBlock } from "@/store/httpStore";

const base: HttpSendBlock = {
  name: "登录",
  method: "POST",
  url: "https://api.example.com/login",
  headers: [
    ["Content-Type", "application/json"],
    ["Authorization", "Bearer abc"],
  ],
  body: '{"user":"a"}',
};

describe("toCurl（cURL 命令生成）", () => {
  it("GET 无头无体 → 单行 curl + URL", () => {
    expect(toCurl({ ...base, method: "GET", headers: [], body: null })).toBe(
      "curl https://api.example.com/login"
    );
  });

  it("POST + 头 + 体 → -X、-H、--data 齐全（多参数单行，便于复制即用）", () => {
    expect(toCurl(base)).toBe(
      "curl -X POST https://api.example.com/login -H 'Content-Type: application/json' -H 'Authorization: Bearer abc' --data '{\"user\":\"a\"}'"
    );
  });

  it("URL 与参数值里的单引号按 shell 规则转义（' → '\\''）", () => {
    expect(
      toCurl({ ...base, headers: [["X", "it's"]], body: null })
    ).toBe("curl -X POST https://api.example.com/login -H 'X: it'\\''s'");
  });

  it("DELETE / PUT 等 method 照常携带", () => {
    expect(toCurl({ ...base, method: "DELETE", headers: [], body: null })).toBe(
      "curl -X DELETE https://api.example.com/login"
    );
  });

  it("多行体（JSON 报文含换行）原样进入 --data 单引号串", () => {
    expect(toCurl({ ...base, body: '{\n  "a": 1\n}' })).toBe(
      "curl -X POST https://api.example.com/login -H 'Content-Type: application/json' -H 'Authorization: Bearer abc' --data '{\n  \"a\": 1\n}'"
    );
  });

  it("空 headers / null body 不产生空参数", () => {
    const cmd = toCurl({ ...base, method: "PUT", headers: [], body: null });
    expect(cmd).not.toContain("-H");
    expect(cmd).not.toContain("--data");
  });
});
