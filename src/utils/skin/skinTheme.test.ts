import { describe, expect, it } from "vitest";
import { FORCED_DARK_SKINS, isDarkSkin } from "./skinTheme";

describe("isDarkSkin（自带给定明暗的皮肤）", () => {
  it("星夜流心是深色皮肤：无论主题选 light/system 都按深色渲染", () => {
    expect(isDarkSkin("starryFlow")).toBe(true);
  });

  it("默认 / 少女粉皮肤跟随主题", () => {
    expect(isDarkSkin("default")).toBe(false);
    expect(isDarkSkin("pink")).toBe(false);
  });

  it("未知/空值按普通皮肤处理", () => {
    expect(isDarkSkin("")).toBe(false);
    expect(isDarkSkin(undefined as unknown as string)).toBe(false);
  });

  it("FORCED_DARK_SKINS 白名单只含星夜流心", () => {
    expect([...FORCED_DARK_SKINS]).toEqual(["starryFlow"]);
  });
});
